/**
 * Silky-smooth exponential-inertia wheel & programmatic scroll action for WebView2 / Windows.
 *
 * Key guarantees:
 * - Frame-rate independent exponential damping (`1 - exp(-DAMPING * dt)`), so 60Hz, 120Hz,
 *   144Hz, and 240Hz monitors share the exact same lush, weightless glide.
 * - Immune to Chromium's asynchronous `scroll` event dispatch (compares against `expectedTop`
 *   and listens explicitly to pointer/keyboard scrollbar interventions instead of aborting
 *   after frame 1).
 * - Exposes `smoothScrollTo(node, top)` so controls like Scroll-to-Top share the exact same
 *   damped rAF loop instead of snapping or jittering under WebView2 native smooth scroll.
 * - Yields cleanly to nested vertical scroll containers, horizontal rails, pinch-zoom, and
 *   cancels all animation frames on destroy().
 */
const controllers = new WeakMap<HTMLElement, (top: number) => void>();
const fallbackCancels = new WeakMap<HTMLElement, () => void>();

export function smoothScrollTo(node: HTMLElement | null | undefined, top: number) {
	if (!node || typeof window === 'undefined') return;
	const direct = controllers.get(node);
	if (direct) {
		direct(top);
		return;
	}

	fallbackCancels.get(node)?.();

	const DAMPING = 7.8;
	const maxScroll = Math.max(0, node.scrollHeight - node.clientHeight);
	const clampedTarget = Math.max(0, Math.min(maxScroll, top));
	let current = node.scrollTop;
	let expectedTop = current;
	let lastProgrammaticAt = 0;
	let lastTime = performance.now();
	let raf = 0;

	const cleanup = () => {
		if (raf) {
			cancelAnimationFrame(raf);
			raf = 0;
		}
		node.removeEventListener('wheel', interrupt);
		node.removeEventListener('pointerdown', interrupt);
		node.removeEventListener('keydown', interrupt);
		node.removeEventListener('scroll', onScroll);
		if (fallbackCancels.get(node) === cleanup) fallbackCancels.delete(node);
	};

	const interrupt = () => cleanup();

	const onScroll = () => {
		const recentlyWritten = performance.now() - lastProgrammaticAt < 90;
		const matchesExpected = Math.abs(node.scrollTop - expectedTop) <= 4;
		if (recentlyWritten && matchesExpected) return;
		cleanup();
	};

	const tick = (now: number) => {
		raf = 0;
		const dt = Math.min((now - lastTime) / 1000, 0.05);
		lastTime = now;

		const diff = clampedTarget - current;
		if (Math.abs(diff) < 0.25) {
			lastProgrammaticAt = performance.now();
			node.scrollTop = clampedTarget;
			expectedTop = node.scrollTop;
			cleanup();
			return;
		}

		const factor = 1 - Math.exp(-DAMPING * dt);
		current += diff * factor;
		lastProgrammaticAt = performance.now();
		node.scrollTop = current;
		expectedTop = node.scrollTop;
		raf = requestAnimationFrame(tick);
	};

	fallbackCancels.set(node, cleanup);
	node.addEventListener('wheel', interrupt, { passive: true });
	node.addEventListener('pointerdown', interrupt, { passive: true });
	node.addEventListener('keydown', interrupt, { passive: true });
	node.addEventListener('scroll', onScroll, { passive: true });
	raf = requestAnimationFrame(tick);
}

export function smoothScroll(node: HTMLElement) {
	if (typeof window === 'undefined') return { destroy() {} };

	const DAMPING = 7.8; // Smooth, gentle liquid deceleration (Lenis-style feel)
	const WHEEL_MULTIPLIER = 1.08;

	let target = node.scrollTop;
	let current = node.scrollTop;
	let expectedTop = node.scrollTop;
	let lastProgrammaticAt = 0;
	let lastTime = 0;
	let raf = 0;
	let animating = false;

	function hasNestedScroll(start: EventTarget | null, deltaY: number): boolean {
		let el = start instanceof HTMLElement ? start : null;
		while (el && el !== node) {
			const style = getComputedStyle(el);
			const oy = style.overflowY;
			if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight + 1) {
				if (deltaY > 0 && el.scrollTop + el.clientHeight < el.scrollHeight - 1) return true;
				if (deltaY < 0 && el.scrollTop > 1) return true;
			}
			el = el.parentElement;
		}
		return false;
	}

	function stop() {
		if (raf) {
			cancelAnimationFrame(raf);
			raf = 0;
		}
		animating = false;
	}

	function syncToNative() {
		stop();
		current = node.scrollTop;
		target = node.scrollTop;
		expectedTop = node.scrollTop;
	}

	function tick(now: number) {
		raf = 0;
		const dt = lastTime ? Math.min((now - lastTime) / 1000, 0.05) : 1 / 60;
		lastTime = now;

		const maxScroll = Math.max(0, node.scrollHeight - node.clientHeight);
		target = Math.max(0, Math.min(maxScroll, target));
		const diff = target - current;

		if (Math.abs(diff) < 0.25) {
			current = target;
			lastProgrammaticAt = performance.now();
			node.scrollTop = target;
			expectedTop = node.scrollTop;
			animating = false;
			return;
		}

		// Exponential frame-rate independent easing
		const factor = 1 - Math.exp(-DAMPING * dt);
		current += diff * factor;

		lastProgrammaticAt = performance.now();
		node.scrollTop = current;
		expectedTop = node.scrollTop;

		raf = requestAnimationFrame(tick);
	}

	function scrollToTarget(nextTop: number) {
		const maxScroll = Math.max(0, node.scrollHeight - node.clientHeight);
		const clamped = Math.max(0, Math.min(maxScroll, nextTop));
		if (!animating) {
			current = node.scrollTop;
			expectedTop = node.scrollTop;
			lastTime = performance.now();
		}
		target = clamped;
		if (!animating) {
			animating = true;
			raf = requestAnimationFrame(tick);
		}
	}

	function onWheel(e: WheelEvent) {
		if (e.ctrlKey || e.metaKey || e.shiftKey) return;
		if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
		if (e.deltaY === 0) return;

		const maxScroll = node.scrollHeight - node.clientHeight;
		if (maxScroll <= 0) return;
		if (hasNestedScroll(e.target, e.deltaY)) return;

		e.preventDefault();

		// Normalize line/page wheel units to pixels
		let delta = e.deltaY;
		if (e.deltaMode === 1) delta *= 34;
		else if (e.deltaMode === 2) delta *= node.clientHeight * 0.85;

		// Touchpads emit small frequent pixel deltas; mouse wheels emit ~100px notches
		const isMouseNotch = e.deltaMode !== 0 || Math.abs(delta) >= 48;
		const scaledDelta = delta * (isMouseNotch ? WHEEL_MULTIPLIER : 1.0);

		if (!animating) {
			current = node.scrollTop;
			target = node.scrollTop;
			expectedTop = node.scrollTop;
			lastTime = performance.now();
		}

		target = Math.max(0, Math.min(maxScroll, target + scaledDelta));

		if (!animating) {
			animating = true;
			raf = requestAnimationFrame(tick);
		}
	}

	function onNativeScroll() {
		if (!animating) {
			current = node.scrollTop;
			target = node.scrollTop;
			expectedTop = node.scrollTop;
			return;
		}
		// Ignore Chromium's asynchronous scroll event triggered by our own rAF writes
		const recentlyWritten = performance.now() - lastProgrammaticAt < 90;
		const matchesExpected = Math.abs(node.scrollTop - expectedTop) <= 4;
		if (recentlyWritten && matchesExpected) return;

		// Genuine external scroll (scrollbar thumb drag, programmatic scrollTo, keyboard)
		syncToNative();
	}

	function onPointerDown(e: PointerEvent) {
		// Clicking on the native scrollbar area yields immediately to native drag
		if (e.target === node && e.offsetX > node.clientWidth) {
			syncToNative();
		}
	}

	function onKeyDown(e: KeyboardEvent) {
		if (
			e.key === 'PageDown' ||
			e.key === 'PageUp' ||
			e.key === 'Home' ||
			e.key === 'End' ||
			e.key === 'ArrowDown' ||
			e.key === 'ArrowUp' ||
			e.key === ' '
		) {
			syncToNative();
		}
	}

	controllers.set(node, scrollToTarget);
	node.addEventListener('wheel', onWheel, { passive: false });
	node.addEventListener('scroll', onNativeScroll, { passive: true });
	node.addEventListener('pointerdown', onPointerDown, { passive: true });
	node.addEventListener('keydown', onKeyDown, { passive: true });

	return {
		destroy() {
			controllers.delete(node);
			stop();
			node.removeEventListener('wheel', onWheel);
			node.removeEventListener('scroll', onNativeScroll);
			node.removeEventListener('pointerdown', onPointerDown);
			node.removeEventListener('keydown', onKeyDown);
		}
	};
}
