import type { RequestHandler } from './$types';
import { json } from '@sveltejs/kit';
import { lesen } from '#lib/server/verlauf';

/** Die letzten 200 Einträge; mehr braucht am Handy niemand. */
export const GET: RequestHandler = async () => {
	const alle = await lesen();
	return json({ eintraege: alle.slice(0, 200), gesamt: alle.length });
};
