<script lang="ts">
	import { goto } from '$app/navigation';
	import {
		ArrowLeft,
		Disc3,
		Library,
		ListPlus,
		Play,
		Shuffle,
		Sparkles,
		WandSparkles
	} from '@lucide/svelte';
	import { onMount } from 'svelte';
	import { duration, plural } from '$lib/client/format';
	import { artUrl, library, shuffled, toPlayerTrack } from '$lib/client/library.svelte';
	import { player } from '$lib/client/player.svelte';
	import type { LibraryRow } from '$lib/library-columns';
	import Artwork from '$lib/components/Artwork.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import AutoTagDialog from '$lib/components/library/AutoTagDialog.svelte';

	type Album = {
		key: string;
		album: string;
		artist: string;
		year: number | null;
		tracks: LibraryRow[];
		cover: LibraryRow | null;
	};

	let artist = $state<string | null>(null);
	let albumKey = $state<string | null>(null);
	let artistQuery = $state('');
	let selected = $state(new Set<string>());
	let lastClicked = -1;
	let autoTagIds = $state<string[] | null>(null);

	onMount(() => library.load());

	const artistOf = (r: LibraryRow) => r.albumArtist ?? r.artist ?? 'Unknown';

	const albums = $derived.by(() => {
		const map = new Map<string, Album>();
		for (const r of library.rows) {
			const a = artistOf(r);
			const album = r.album ?? '(no album)';
			const key = `${a}\u0000${album}`;
			let x = map.get(key);
			if (!x) map.set(key, (x = { key, album, artist: a, year: r.year, tracks: [], cover: null }));
			x.tracks.push(r);
			if (!x.cover && r.hasArtwork) x.cover = r;
		}
		for (const x of map.values())
			x.tracks.sort(
				(a, b) =>
					(a.discNumber ?? 1) - (b.discNumber ?? 1) ||
					(a.trackNumber ?? 0) - (b.trackNumber ?? 0) ||
					(a.title ?? '').localeCompare(b.title ?? '')
			);
		return [...map.values()].sort((a, b) =>
			a.album.localeCompare(b.album, undefined, { sensitivity: 'base' })
		);
	});

	const artists = $derived.by(() => {
		const counts = new Map<string, number>();
		for (const a of albums) counts.set(a.artist, (counts.get(a.artist) ?? 0) + 1);
		const q = artistQuery.toLowerCase();
		return [...counts.entries()]
			.filter(([a]) => !q || a.toLowerCase().includes(q))
			.sort((a, b) => a[0].localeCompare(b[0], undefined, { sensitivity: 'base' }));
	});

	const shown = $derived(artist ? albums.filter((a) => a.artist === artist) : albums);
	const open = $derived(albumKey ? (albums.find((a) => a.key === albumKey) ?? null) : null);

	const pickArtist = (name: string | null) => (
		(artist = name),
		(albumKey = null),
		(selected = new Set())
	);
	const playAlbum = (a: Album, i = 0) => player.playList(a.tracks.map(toPlayerTrack), i);

	// Same gestures as the Library Explorer: plain click plays, Shift/⌘-click selects.
	function clickTrack(e: MouseEvent, a: Album, r: LibraryRow, i: number) {
		if (e.shiftKey && lastClicked >= 0) {
			const [lo, hi] = [Math.min(lastClicked, i), Math.max(lastClicked, i)];
			selected = new Set([...selected, ...a.tracks.slice(lo, hi + 1).map((x) => x.id)]);
		} else if (e.metaKey || e.ctrlKey) {
			const next = new Set(selected);
			if (!next.delete(r.id)) next.add(r.id);
			selected = next;
		} else {
			if (selected.size) selected = new Set();
			if (player.current?.id === r.id) player.toggle();
			else playAlbum(a, i);
		}
		lastClicked = i;
	}
	const selectedRows = () => open?.tracks.filter((r) => selected.has(r.id)) ?? [];
	function openInStudio(ids: string[]) {
		sessionStorage.setItem('calliope:studio-ids', JSON.stringify(ids));
		goto('/studio');
	}
</script>

<svelte:head><title>Albums · Calliope</title></svelte:head>

<header class="pt-6 pb-4">
	<h1 class="text-2xl font-semibold tracking-tight text-ink-50">Albums</h1>
	<p class="mt-1 text-sm text-ink-400">
		{#if library.loaded}{plural(albums.length, 'album')} · {plural(artists.length, 'artist')}
		{:else}Loading index…{/if}
	</p>
</header>

<div class="grid gap-4 xl:grid-cols-[220px_minmax(0,1fr)]">
	<aside
		class="glass hidden h-[calc(100dvh-170px)] flex-col overflow-hidden xl:sticky xl:top-3 xl:flex"
	>
		<div class="border-b border-white/5 p-2">
			<input class="input !h-8 !text-xs" placeholder="Artists" bind:value={artistQuery} />
		</div>
		<div class="flex-1 overflow-y-auto p-1 text-[12.5px]">
			<button
				class="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left transition {!artist
					? 'bg-white/[0.07] text-ink-50'
					: 'text-ink-300 hover:bg-white/[0.04]'}"
				onclick={() => pickArtist(null)}
			>
				All artists <span class="font-mono text-[10px] text-ink-500">{albums.length}</span>
			</button>
			{#each artists as [name, count] (name)}
				<button
					class="flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left transition {artist ===
					name
						? 'bg-amber/10 text-amber-glow'
						: 'text-ink-300 hover:bg-white/[0.04] hover:text-ink-100'}"
					onclick={() => pickArtist(artist === name ? null : name)}
				>
					<span class="truncate">{name}</span><span class="font-mono text-[10px] text-ink-500"
						>{count}</span
					>
				</button>
			{/each}
		</div>
	</aside>

	<div class="min-w-0">
		{#if !library.loaded}
			<div class="glass space-y-2 p-4">
				{#each Array(8) as _, i (i)}<div class="skeleton h-8"></div>{/each}
			</div>
		{:else if !albums.length}
			<div class="glass">
				<EmptyState icon={Library} title="Library is empty">
					Nothing indexed yet. Run a scan from the Explorer.
				</EmptyState>
			</div>
		{:else if open}
			<div class="glass overflow-hidden">
				<div class="flex items-center gap-4 border-b border-white/5 p-4">
					<button
						class="btn btn-ghost btn-icon btn-sm"
						onclick={() => ((albumKey = null), (selected = new Set()))}
						title="Back"><ArrowLeft class="h-4 w-4" /></button
					>
					<Artwork
						src={open.cover ? artUrl(open.cover) : null}
						title={open.album}
						size={64}
						rounded="rounded-md"
					/>
					<div class="min-w-0 flex-1">
						<div class="truncate text-lg font-semibold text-ink-50">{open.album}</div>
						<div class="truncate text-xs text-ink-400">
							{open.artist}{open.year ? ` · ${open.year}` : ''} · {plural(
								open.tracks.length,
								'track'
							)}
						</div>
					</div>
					<button class="btn btn-sm btn-primary" onclick={() => playAlbum(open)}
						><Play class="h-3 w-3" fill="currentColor" /> Play</button
					>
					<button
						class="btn btn-sm"
						onclick={() => player.playList(shuffled(open.tracks).map(toPlayerTrack))}
						><Shuffle class="h-3 w-3" /> Shuffle</button
					>
				</div>
				{#each open.tracks as r, i (r.id)}
					{@const playing = player.current?.id === r.id}
					<button
						class="flex h-11 w-full items-center gap-3 border-b border-white/[0.03] px-4 text-left text-[13px] transition-colors select-none {selected.has(
							r.id
						)
							? 'bg-amber/[0.07]'
							: 'hover:bg-white/[0.025]'}"
						onclick={(e) => clickTrack(e, open, r, i)}
					>
						<span
							class="w-6 text-right font-mono text-[11px] {playing ? 'text-amber' : 'text-ink-500'}"
							>{r.trackNumber ?? i + 1}</span
						>
						<span class="min-w-0 flex-1 truncate {playing ? 'text-amber-glow' : 'text-ink-100'}"
							>{r.title ?? '—'}</span
						>
						<span class="font-mono text-[11px] text-ink-400">{duration(r.durationMs)}</span>
					</button>
				{/each}
			</div>
		{:else}
			<div class="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-4 pb-6">
				{#each shown as a (a.key)}
					<div class="group [contain-intrinsic-size:220px] [content-visibility:auto]">
						<button
							class="relative block w-full"
							onclick={() => ((albumKey = a.key), (selected = new Set()), (lastClicked = -1))}
						>
							<div
								class="aspect-square overflow-hidden rounded-md border border-ink-700 bg-ink-800 transition-colors group-hover:border-ink-500"
							>
								{#if a.cover}
									<img
										src={artUrl(a.cover)}
										alt=""
										loading="lazy"
										class="h-full w-full object-cover"
									/>
								{:else}
									<div class="flex h-full w-full items-center justify-center bg-ink-850">
										<Disc3 class="h-10 w-10 text-ink-500" />
									</div>
								{/if}
							</div>
						</button>
						<div class="mt-2 truncate text-[13px] font-medium text-ink-100">{a.album}</div>
						<div class="truncate text-xs text-ink-400">
							{a.artist}{a.year ? ` · ${a.year}` : ''} · {a.tracks.length}
						</div>
					</div>
				{/each}
			</div>
		{/if}
	</div>
</div>

{#if selected.size > 1}
	<div class="fixed right-0 bottom-24 left-0 z-40 flex justify-center px-4 lg:left-64">
		<div class="glass flex animate-rise items-center gap-2 !bg-ink-850/95 py-2 pr-2 pl-4 text-xs">
			<span class="mr-1 text-amber-glow">{selected.size} selected</span>
			<button
				class="btn btn-sm btn-primary"
				onclick={() => player.playList(selectedRows().map(toPlayerTrack))}
				><Play class="h-3 w-3" /> Play</button
			>
			<button class="btn btn-sm" onclick={() => player.enqueue(selectedRows().map(toPlayerTrack))}
				><ListPlus class="h-3 w-3" /> Add to queue</button
			>
			<button class="btn btn-sm btn-violet" onclick={() => openInStudio([...selected])}
				><WandSparkles class="h-3 w-3" /> Edit tags</button
			>
			<button class="btn btn-sm btn-violet" onclick={() => (autoTagIds = [...selected])}
				><Sparkles class="h-3 w-3" /> Auto-tag</button
			>
			<button class="btn btn-sm btn-ghost" onclick={() => (selected = new Set())}>Clear</button>
		</div>
	</div>
{/if}

{#if autoTagIds}
	<AutoTagDialog ids={autoTagIds} onclose={() => (autoTagIds = null)} />
{/if}
