import type { PageServerLoad } from './$types';
import { lesen } from '#lib/server/verlauf';

/** Die letzten 200 Einträge; mehr braucht am Handy niemand. */
export const load: PageServerLoad = async ({ depends }) => {
	depends('app:verlauf');
	const alle = await lesen();
	return { eintraege: alle.slice(0, 200), gesamt: alle.length };
};
