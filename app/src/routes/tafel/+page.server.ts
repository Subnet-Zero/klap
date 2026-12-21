import type { PageServerLoad } from './$types';
import { liste } from '#lib/server/schnelltexte';
import { zustand_lesen } from '#lib/server/tafel';

/** Erstes Bild gleich mitliefern, danach kommt es live (/live). */
export const load: PageServerLoad = async ({ locals }) => {
	const [schnelltexte, zustand] = await Promise.all([liste(locals.benutzer!.sub), zustand_lesen().catch(() => null)]);
	return { schnelltexte, zustand };
};
