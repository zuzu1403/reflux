import type { TransitionConfig } from 'svelte/transition';

export interface LiquidMorphParams {
	x?: number;
	y?: number;
	startScale?: number;
	duration?: number;
	delay?: number;
	easing?: (t: number) => number;
}

/** Match `--ease-fluid` (`cubic-bezier(0.22, 1, 0.36, 1)`): brisk takeoff with an unhurried settle. */
function easeFluid(t: number): number {
	return 1 - Math.pow(1 - t, 3.2);
}

/**
 * Pure GPU-composited entrance/exit transition (`opacity` + `translate3d` + `scale`).
 * Never animates width/height or blurs so transitions hold 60/120fps in WebView2.
 */
export function liquidMorph(
	node: Element,
	{
		x = 0,
		y = 0,
		startScale = 0.96,
		duration = 400,
		delay = 0,
		easing = easeFluid
	}: LiquidMorphParams = {}
): TransitionConfig {
	const reduceMotion =
		typeof document !== 'undefined' && document.documentElement.dataset.reduceMotion === 'true';
	if (reduceMotion) {
		return { duration: 0 };
	}

	const style = getComputedStyle(node);
	const targetOpacity = +style.opacity;
	const existingTransform = style.transform === 'none' ? '' : `${style.transform} `;
	const sd = 1 - startScale;

	return {
		delay,
		duration,
		easing,
		css: (t, u) =>
			`transform: ${existingTransform}translate3d(${(u * x).toFixed(2)}px, ${(u * y).toFixed(2)}px, 0) scale(${(1 - sd * u).toFixed(4)}); opacity: ${(t * targetOpacity).toFixed(4)};`
	};
}
