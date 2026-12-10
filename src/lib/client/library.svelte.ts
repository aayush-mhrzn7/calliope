import { browser } from '$app/environment';
import { decodeRows, type LibraryRow } from '$lib/library-columns';
import { live } from './live.svelte';
import type { PlayerTrack } from './player.svelte';

/** Client-side copy of the library index, shared by Explorer, Studio and Duplicates. */
class LibraryStore {
	rows = $state<LibraryRow[]>([]);
	loaded = $state(false);
	loading = $state(false);
	private pending: Promise<void> | null = null;

	load(force = false) {
		if (this.pending) return this.pending;
		if (this.loaded && !force) return Promise.resolve();
		this.loading = true;
		this.pending = fetch('/api/library')
			.then((r) => r.json())
			.then((data: { rows: unknown[][] }) => {
				this.rows = decodeRows(data.rows);
				this.loaded = true;
			})
			.finally(() => {
				this.loading = false;
				this.pending = null;
			});
		return this.pending;
	}

	/** Forget a file that was just deleted, without waiting for a reload. */
	remove(id: string) {
		this.rows = this.rows.filter((r) => r.id !== id);
	}

	byId(id: string) {
		return this.rows.find((r) => r.id === id);
	}
}

export const library = new LibraryStore();

// Finished downloads are already indexed when the pipeline reports them: reload shortly after,
// batching a burst of finishes (an album) into one fetch.
if (browser) {
	let timer: ReturnType<typeof setTimeout> | undefined;
	live.subscribe((event, data) => {
		if (event !== 'track' || (data as { status?: string }).status !== 'done') return;
		if (!library.loaded) return;
		clearTimeout(timer);
		timer = setTimeout(() => void library.load(true), 1500);
	});
}

export const toPlayerTrack = (r: LibraryRow): PlayerTrack => ({
	id: r.id,
	title: r.title,
	artist: r.artist,
	album: r.album,
	durationMs: r.durationMs,
	hasArtwork: r.hasArtwork
});

export const artUrl = (r: Pick<LibraryRow, 'id' | 'hasArtwork'>) =>
	r.hasArtwork ? `/api/library/${r.id}/art` : null;

/** Fisher–Yates copy; the player has no shuffle mode, so we shuffle the list we hand it. */
export function shuffled<T>(list: T[]): T[] {
	const a = [...list];
	for (let i = a.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		[a[i], a[j]] = [a[j], a[i]];
	}
	return a;
}
