<script lang="ts">
    import { page } from "$app/state";
    import { goto } from "$app/navigation";
    import { HugeiconsIcon } from "@hugeicons/svelte";
    import {
        PlayIcon,
        MoreVerticalIcon,
        ShuffleIcon,
        PlayListAddIcon,
        Radio02Icon,
        ArrowUpNarrowWideIcon,
        ArrowDownWideNarrowIcon,
        DashboardSquare02Icon,
        Share08Icon,
        BookmarkAdd02Icon,
        BookmarkCheck02Icon,
    } from "@hugeicons/core-free-icons";
    import TrackRow from "$lib/components/TrackRow.svelte";
    import TrackColumns, { chosen } from "$lib/components/TrackColumns.svelte";
    import { availableColumns, fitColumns } from "$lib/trackcolumns";
    import TrackSelectionBar from "$lib/components/TrackSelectionBar.svelte";
    import TrackSelectButton from "$lib/components/TrackSelectButton.svelte";
    import { trackSelection } from "$lib/selection.svelte";
    import TrackFilter, {
        filterTracks,
    } from "$lib/components/TrackFilter.svelte";
    import LimusicLoader from "$lib/components/LimusicLoader.svelte";
    import Shelf from "$lib/components/Shelf.svelte";
    import ErrorState from "$lib/components/ErrorState.svelte";
    import ArtistLine from "$lib/components/ArtistLine.svelte";
    import ExplicitIcon from "$lib/components/ExplicitIcon.svelte";
    import * as api from "$lib/api";
    import type { AlbumPage, BrowseItem } from "$lib/api";
    import {
        addPick,
        openShare,
        auth,
        enqueue,
        isSaved,
        playback,
        openAddManyToPlaylist,
        playFrom,
        startRadio,
        toast,
        noteLibrary,
        toggleSaved,
    } from "$lib/player.svelte";
    import { getCached, putCached } from "$lib/pagecache";
    import { thumb } from "$lib/thumb";
    import { anchorMenu, fitMenu, NO_ANCHOR, toBody } from "$lib/menu";
    import { t } from "$lib/i18n.svelte";

    let album = $state<AlbumPage | null>(null);
    let loading = $state(true);
    let error = $state<string | null>(null);
    let expanded = $state(false);
    // ⋯ options menu, `fixed` and anchored under the button so the header can't clip it.
    let menuOpen = $state(false);
    let anchor = $state(NO_ANCHOR);

    function openMenu(e: MouseEvent) {
        anchor = anchorMenu(e);
        menuOpen = true;
    }
    // Header filter box: matches title / artist / album.
    let query = $state("");

    const id = $derived(page.params.id ?? "");
    // The rows actually on screen. Identical to `album.items` with no query typed.
    const shown = $derived(filterTracks(album?.items ?? [], query));
    const selection = trackSelection(() => album?.items ?? [], () => shown, () => `${auth.epoch}:${id}`);
    // The optional columns (`TrackColumns`). Album is never one here: every row would repeat the title.
    const availCols = $derived(availableColumns(album?.items ?? [], true));
    let listPx = $state(0);
    const cols = $derived(fitColumns(availCols.filter((c) => chosen.list.includes(c)), listPx));
    // A local album has no YouTube playlist behind it: nothing to save or add to a playlist.
    // Playing, shuffling and Shortcuts all work exactly the same.
    const isLocal = $derived(api.isLocalId(id));
    const nowId = $derived(playback.now?.videoId);

    async function load(aid: string) {
        const key = `album:${aid}`;
        const hit = getCached<AlbumPage>(key);
        if (hit) {
            album = hit;
            loading = false;
        } else {
            loading = true;
            album = null;
        }
        error = null;
        expanded = false;
        query = "";
        try {
            const fresh = await api.getAlbum(aid);
            if (aid !== id) return; // superseded by navigation — drop the stale response
            album = fresh;
            putCached(key, fresh);
        } catch (e) {
            if (aid !== id) return;
            if (!hit) error = String(e);
        } finally {
            if (aid === id) loading = false;
        }
    }

    $effect(() => {
        if (id) load(id);
    });

    // A local track deleted off disk vanishes from the open page too, header count included: the
    // page is rebuilt from SQLite (already pruned) rather than patched, so nothing can go stale.
    // An album whose last file is gone has no page left to show — step back to the library.
    $effect(() => {
        const un = api.onLocalChanged(async (removed) => {
            const a = album;
            if (!isLocal || !a) return;
            const gone = new Set(removed);
            const items = a.items.filter((i) => !gone.has(i.video_id));
            if (items.length === a.items.length) return; // not this album
            a.items = items; // the row goes now; the refetch below repairs the header counts
            await load(id);
            if (!album?.items.length) goto("/library?tab=local");
        });
        return () => un.then((f) => f());
    });

    // This album as a card, for the sidebar's last-played sort and the Shortcuts grid.
    const asItem = (): BrowseItem => ({
        // A local artist opens this route too — it stays an artist on the Shortcuts grid, so the
        // tile keeps its circle (see browse.ts `hrefFor`).
        kind: id.startsWith(api.LOCAL_ARTIST_PREFIX) ? "artist" : "album",
        id,
        title: album?.title ?? "Album",
        subtitle: album?.artist,
        thumbnail: album?.thumbnail,
        // Recently played keeps this object as the card it draws, so without the flag an album
        // played from its own page would lose the mark it has everywhere else.
        explicit: album?.explicit,
    });

    // `start` indexes the rows on screen, which a filter narrows. The queue is always the whole
    // album: the search box finds a track, it doesn't decide what plays after it, so playing a
    // match has to leave the same queue behind as scrolling to that row would.
    function playAll(start: number | null) {
        if (!album) return;
        const at = start === null ? null : album.items.indexOf(shown[start]);
        playFrom(asItem(), album.items, at === -1 ? null : at, album.playlistId);
    }
    function radio() {
        if (!album?.playlistId) return;
        menuOpen = false;
        startRadio("playlist", album.playlistId, album.title);
    }
    function shuffle() {
        if (!album?.items.length) return;
        menuOpen = false;
        // Real order + shuffle flag — the backend shuffles (fresh each time, restorable).
        playFrom(asItem(), album.items, null, album.playlistId, true);
    }
    // Saved on YouTube (signed in) or on this machine (signed out, and anything saved before the
    // user ever signed in). The button reads both, so a local save can't show as "Save to library"
    // while its tile sits in the library.
    const savedHere = $derived(isSaved(id));
    const inLibrary = $derived((album?.inLibrary ?? false) || savedHere);
    let saveLabelEl = $state<HTMLSpanElement | null>(null);
    let savedLabelEl = $state<HTMLSpanElement | null>(null);
    let saveLabelW = $state(0);
    let savedLabelW = $state(0);
    let saveWidthReady = $state(false);
    const activeSaveLabelW = $derived(inLibrary ? savedLabelW : saveLabelW);

    $effect(() => {
        const sEl = saveLabelEl;
        const inEl = savedLabelEl;
        if (!sEl || !inEl) {
            saveWidthReady = false;
            return;
        }
        const measure = () => {
            const sw = Math.ceil(sEl.getBoundingClientRect().width);
            const iw = Math.ceil(inEl.getBoundingClientRect().width);
            if (sw > 0) saveLabelW = sw + 1;
            if (iw > 0) savedLabelW = iw + 1;
            if (!saveWidthReady && sw > 0 && iw > 0) {
                requestAnimationFrame(() => {
                    saveWidthReady = true;
                });
            }
        };
        measure();
        const ro = new ResizeObserver(measure);
        ro.observe(sEl);
        ro.observe(inEl);
        return () => ro.disconnect();
    });

    // Signed in, saving an album is a "like" on its audio playlist: optimistic, the button flips now
    // and reverts if YouTube rejects it (mutating `album` updates the page cache, which holds this
    // same object). Signed out there is nobody to tell, so it goes in the local library instead.
    let savingLibrary = $state(false);
    async function toggleLibrary() {
        const a = album;
        if (!a || savingLibrary) return;
        const next = !inLibrary;
        if (!auth.account?.signedIn || !a.playlistId) {
            toggleSaved(asItem());
            toast.success(next ? t('library.saved_to_library') : t('toasts.removed_from_library'));
            return;
        }
        // Signed in: YouTube owns it from here. The local row is kept in step rather than dropped,
        // so a card's ⋯ menu elsewhere shows the album as being in the library (and it still renders
        // offline); `noteLibrary` flags it synced, so nothing offers a local-only removal.
        if (a.inLibrary === next) {
            noteLibrary(asItem(), next);
            toast.success(next ? t('library.saved_to_library') : t('toasts.removed_from_library'));
            return; // YouTube already agrees; only the local row had to move
        }
        a.inLibrary = next;
        savingLibrary = true;
        try {
            await api.setAlbumSaved(a.playlistId, next);
            noteLibrary(asItem(), next);
            toast.success(next ? t('library.saved_to_library') : t('toasts.removed_from_library'));
        } catch (e) {
            a.inLibrary = !next;
            toast.error(String(e));
        } finally {
            savingLibrary = false;
        }
    }

    function queue(next: boolean) {
        if (!album?.items.length) return;
        menuOpen = false;
        enqueue(album.items, next, album.title, album.continuation);
    }

    function saveToPlaylist() {
        if (!album?.items.length) return;
        menuOpen = false;
        openAddManyToPlaylist(album.items);
    }

    // A shelf's "See all" opens the same grid route the artist page uses.
    function showMore(s: { title: string; moreBrowseId?: string; moreParams?: string }) {
        const q = new URLSearchParams({ id: s.moreBrowseId!, title: s.title });
        if (s.moreParams) q.set("params", s.moreParams);
        goto(`/list?${q.toString()}`);
    }
</script>

{#if loading}
    <div class="flex min-h-[65vh] w-full items-center justify-center"><LimusicLoader class="size-11" /></div>
{:else if error}
    <div class="p-6"><ErrorState message={error} onRetry={() => load(id)} /></div>
{:else if album}
    <div class="content-in p-6">
        <!-- Standalone Rounded-3xl Glassmorphism Album Hero Card (zero outer bleed, zero cut lines) -->
        <div class="rounded-3xl shadow-xl">
            <section
                class="album-hero-card relative isolate overflow-hidden rounded-3xl border border-white/20 bg-white/68 p-6 sm:p-8 dark:border-white/10 dark:bg-[#141720]/75"
            >
                {#if album.thumbnail}
                    <div aria-hidden="true" class="pointer-events-none absolute inset-0 z-0 overflow-hidden">
                        <img
                            src={thumb(album.thumbnail, 96)}
                            alt=""
                            class="absolute -inset-8 h-[calc(100%+4rem)] w-[calc(100%+4rem)] max-w-none object-cover opacity-65 blur-2xl dark:opacity-50"
                        />
                        <div class="absolute inset-0 bg-white/72 backdrop-blur-2xl dark:bg-[#0d1018]/72"></div>
                        <div class="absolute inset-0 bg-gradient-to-br from-white/45 via-white/20 to-transparent dark:from-white/[0.04] dark:via-transparent dark:to-black/25"></div>
                    </div>
                {/if}

                <div class="relative z-10 flex flex-col gap-5">
                    <div class="flex flex-wrap items-start justify-between gap-4">
                        <div class="flex min-w-0 flex-1 flex-col items-start gap-5 sm:flex-row sm:items-end">
                            <!-- Inline width/height so the size holds even against a stale dev-server CSS that -->
                            <!-- hasn't regenerated a newly-used spacing utility (would fall back to intrinsic size). -->
                            {#if album.thumbnail}
                                <img
                                    src={thumb(album.thumbnail, 400)}
                                    alt=""
                                    style="width:7.5rem;height:7.5rem"
                                    class="shrink-0 rounded-2xl object-cover shadow-2xl ring-1 ring-white/50 dark:ring-white/15"
                                />
                            {:else}
                                <div
                                    style="width:7.5rem;height:7.5rem"
                                    class="shrink-0 rounded-2xl bg-muted ring-1 ring-white/40 dark:ring-white/10"
                                ></div>
                            {/if}
                            <div class="min-w-0 flex-1">
                                <div
                                    class="text-xs font-semibold uppercase tracking-wide text-foreground/75"
                                >
                                    {album.subtitle ?? "Album"}
                                </div>
                                <h1
                                    class="mt-1 py-0.5 font-heading text-3xl leading-[1.18] font-bold tracking-tight text-foreground sm:text-4xl"
                                >
                                    {album.title ?? "Album"}
                                </h1>
                                <div
                                    class="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-foreground/75"
                                >
                                    {#if album.explicit}
                                        <ExplicitIcon class="h-4 w-4 shrink-0" />
                                    {/if}
                                    {#if album.artist}
                                        <span
                                            class="flex items-center gap-1.5 font-medium text-foreground"
                                        >
                                            {#if album.artistThumbnail}
                                                <img
                                                    src={album.artistThumbnail}
                                                    alt=""
                                                    class="h-5 w-5 rounded-full object-cover"
                                                />
                                            {/if}
                                            <ArtistLine
                                                runs={album.artistRuns}
                                                text={album.artist}
                                            />
                                        </span>
                                    {/if}
                                    {#if album.secondSubtitle}
                                        <span class="text-foreground/45">•</span>
                                        <span>{album.secondSubtitle}</span>
                                    {/if}
                                </div>
                            </div>
                        </div>

                        <div class="shrink-0">
                            <TrackFilter bind:value={query} placeholder={t("common.search_this_album")} />
                        </div>
                    </div>

                    {#if album.description}
                        <div class="max-w-2xl">
                            <p
                                class="text-sm text-foreground/85 {expanded
                                    ? ''
                                    : 'line-clamp-2'}"
                            >
                                {album.description}
                            </p>
                            <button
                                class="mt-1 cursor-pointer text-xs font-semibold uppercase text-foreground/75 hover:text-foreground"
                                onclick={() => (expanded = !expanded)}
                            >
                                {expanded ? t("common.less") : t("common.more")}
                            </button>
                        </div>
                    {/if}

                    <!-- Controls -->
                    <div class="relative flex flex-wrap items-center gap-3">
                        <button
                            class="flex cursor-pointer items-center gap-2 rounded-full bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground shadow-[0_8px_24px_color-mix(in_oklab,var(--primary)_34%,transparent)] transition-[transform,background-color,border-color,color,opacity] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:opacity-90 active:scale-[0.97] disabled:opacity-50"
                            onclick={() => playAll(null)}
                            disabled={!album.items.length}
                        >
                            <HugeiconsIcon icon={PlayIcon} class="h-4 w-4" /> {t("player.play")}
                        </button>
                        <button
                            class="flex cursor-pointer items-center gap-2 rounded-full border border-white/70 bg-white/68 px-5 py-2.5 text-sm font-semibold text-foreground shadow-[0_6px_18px_rgba(15,15,24,0.06)] backdrop-blur-xl transition-[transform,background-color,border-color,color,opacity] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-white/90 active:scale-[0.97] disabled:opacity-50 dark:border-white/16 dark:bg-white/[0.09] dark:text-white dark:hover:bg-white/[0.16]"
                            onclick={shuffle}
                            disabled={!album.items.length}
                        >
                            <HugeiconsIcon icon={ShuffleIcon} class="h-4 w-4" /> {t("common.shuffle")}
                        </button>
                        {#if !isLocal}
                            <button
                                class="flex cursor-pointer items-center gap-2 rounded-full border px-5 py-2.5 text-sm font-semibold backdrop-blur-xl transition-[transform,background-color,border-color,color,opacity] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.97] disabled:opacity-50 {inLibrary
                                    ? 'border-primary/55 bg-primary/14 text-primary shadow-xs hover:bg-primary/20'
                                    : 'border-white/70 bg-white/68 text-foreground shadow-[0_6px_18px_rgba(15,15,24,0.06)] hover:bg-white/90 dark:border-white/16 dark:bg-white/[0.09] dark:text-white dark:hover:bg-white/[0.16]'}"
                                onclick={toggleLibrary}
                                disabled={savingLibrary}
                            >
                                <HugeiconsIcon
                                    icon={BookmarkAdd02Icon}
                                    altIcon={BookmarkCheck02Icon}
                                    showAlt={inLibrary}
                                    class="h-4 w-4 shrink-0"
                                />
                                <span
                                    class="relative inline-flex h-5 items-center overflow-hidden {saveWidthReady
                                        ? 'transition-[width] duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)]'
                                        : ''}"
                                    style={activeSaveLabelW > 0 ? `width: ${activeSaveLabelW}px;` : undefined}
                                >
                                    {#if activeSaveLabelW === 0}
                                        <span class="invisible whitespace-nowrap" aria-hidden="true">
                                            {inLibrary ? t("library.in_library") : t("library.save_to_library")}
                                        </span>
                                    {/if}
                                    <span
                                        bind:this={saveLabelEl}
                                        aria-hidden={inLibrary}
                                        class="absolute inset-y-0 left-0 inline-flex items-center whitespace-nowrap transition-[opacity,transform] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] {!inLibrary
                                            ? 'translate-y-0 opacity-100'
                                            : 'pointer-events-none -translate-y-2 opacity-0'}"
                                    >
                                        {t("library.save_to_library")}
                                    </span>
                                    <span
                                        bind:this={savedLabelEl}
                                        aria-hidden={!inLibrary}
                                        class="absolute inset-y-0 left-0 inline-flex items-center whitespace-nowrap transition-[opacity,transform] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] {inLibrary
                                            ? 'translate-y-0 opacity-100'
                                            : 'pointer-events-none translate-y-2 opacity-0'}"
                                    >
                                        {t("library.in_library")}
                                    </span>
                                </span>
                            </button>
                        {/if}
                        <TrackSelectButton
                            {selection}
                            class="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-white/70 bg-white/68 text-foreground/85 shadow-xs backdrop-blur-xl transition-[transform,color,background-color] duration-[200ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-white/90 hover:text-foreground active:scale-[0.95] dark:border-white/16 dark:bg-white/[0.09] dark:text-white/85 dark:hover:bg-white/[0.16] dark:hover:text-white"
                        />
                        <button
                            class="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-white/70 bg-white/68 text-foreground/85 shadow-xs backdrop-blur-xl transition-[transform,background-color,border-color,color,opacity] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-white/90 hover:text-foreground active:scale-[0.97] dark:border-white/16 dark:bg-white/[0.09] dark:text-white/85 dark:hover:bg-white/[0.16] dark:hover:text-white"
                            onclick={openMenu}
                            aria-label={t("a11y.more_options")}
                        >
                            <HugeiconsIcon icon={MoreVerticalIcon} class="h-5 w-5" />
                        </button>

                        {#if menuOpen}
                            <button
                                data-menu
                                class="pointer-events-auto fixed inset-0 z-[70] cursor-default"
                                onclick={() => (menuOpen = false)}
                                oncontextmenu={(e) => {
                                    e.preventDefault();
                                    menuOpen = false;
                                }}
                                aria-label={t("a11y.close_menu")}
                                {@attach toBody}
                            ></button>
                            <div
                                data-menu
                                class="pointer-events-auto fixed z-[80] min-w-48 animate-in rounded-2xl border border-white/75 bg-white/94 p-1.5 text-popover-foreground shadow-2xl backdrop-blur-2xl duration-150 fade-in-0 zoom-in-95 dark:border-white/14 dark:bg-[#141720]/95"
                                style={anchor.style}
                                {@attach toBody}
                                {@attach fitMenu(anchor)}
                            >
                        <button
                            class="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent/10"
                            onclick={() => queue(true)}
                        >
                            <HugeiconsIcon
                                icon={ArrowUpNarrowWideIcon}
                                class="h-4 w-4"
                            /> {t("player.play_next")}
                        </button>
                        <button
                            class="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent/10"
                            onclick={() => queue(false)}
                        >
                            <HugeiconsIcon
                                icon={ArrowDownWideNarrowIcon}
                                class="h-4 w-4"
                            /> {t("player.add_to_queue")}
                        </button>
                        <!-- The album's audio playlist is what a radio seeds from; an album page
                             without one (rare) has nothing to ask YouTube for. -->
                        {#if !isLocal && album.playlistId}
                            <button
                                class="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent/10"
                                onclick={radio}
                            >
                                <HugeiconsIcon
                                    icon={Radio02Icon}
                                    class="h-4 w-4"
                                /> {t("player.start_radio")}
                            </button>
                        {/if}
                        <!-- A local album too: files can go in a playlist on this machine. -->
                        <button
                            class="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent/10"
                            onclick={saveToPlaylist}
                        >
                            <HugeiconsIcon
                                icon={PlayListAddIcon}
                                class="h-4 w-4"
                            /> {t("player.save_to_playlist")}
                        </button>
                        <button
                            class="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent/10"
                            onclick={() => {
                                menuOpen = false;
                                addPick(asItem());
                            }}
                        >
                            <HugeiconsIcon
                                icon={DashboardSquare02Icon}
                                class="h-4 w-4"
                            /> {t("home.add_shortcut")}
                        </button>
                        {#if !isLocal}
                            <button
                                class="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent/10"
                                onclick={() => {
                                    menuOpen = false;
                                    openShare(asItem());
                                }}
                            >
                                <HugeiconsIcon
                                    icon={Share08Icon}
                                    class="h-4 w-4"
                                /> {t("player.share")}
                            </button>
                        {/if}
                    </div>
                {/if}
                    </div>
                </div>
            </section>
        </div>

        <!-- Numbered track list cleanly separated below Hero Card -->
        <div class="mt-8">
            <TrackSelectionBar {selection} from={album.title} />
            {#if shown.length}
                <!-- Its width decides which columns fit (`fitColumns`). -->
                <div bind:clientWidth={listPx}>
                    <TrackColumns available={availCols} columns={cols} selecting={selection.active} />
                    {#each shown as item, i (JSON.stringify([item.video_id, i]))}
                        <TrackRow
                            song={item}
                            {selection}
                            selectionKey={selection.visibleKeys[i]}
                            index={i}
                            hideThumb
                            columns={cols}
                            active={item.video_id === nowId}
                            onplay={() => playAll(i)}
                            onAdd={() => openAddManyToPlaylist([item])}
                        />
                    {/each}
                </div>
            {:else}
                <p class="p-4 text-sm text-muted-foreground">
                    {query.trim()
                        ? t("library.no_matching_tracks", { query: query.trim() })
                        : t("library.empty_album")}
                </p>
            {/if}
        </div>

        {#if album.sections?.length}
            <div class="mt-10 flex flex-col gap-8 pb-4">
                {#each album.sections as section, i (i + ":" + section.title)}
                    <Shelf
                        title={section.title}
                        items={section.items}
                        onMore={section.moreBrowseId
                            ? () => showMore(section)
                            : undefined}
                    />
                {/each}
            </div>
        {/if}
    </div>
{/if}

<style>
    .album-hero-card {
        border-radius: 1.5rem;
        overflow: hidden;
        isolation: isolate;
        transform: translateZ(0);
        -webkit-clip-path: inset(0 round 1.5rem);
        clip-path: inset(0 round 1.5rem);
    }
</style>
