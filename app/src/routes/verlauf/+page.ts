import type { PageLoad } from './$types';
import { browser } from '$app/env';
import { holen, klap, verlauf_laden, type Verlauf } from '#lib/klap.svelte';

/** Beim ersten Mal warten, danach gleich zeigen, was da ist, und im Hintergrund nachladen. */
export const load: PageLoad = async ({ fetch }) => {
	if (browser && klap.verlauf) {
		void verlauf_laden();
		return { verlauf: null };
	}
	return { verlauf: await holen<Verlauf>('/api/verlauf', fetch) };
};
