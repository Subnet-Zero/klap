import type { PageServerLoad } from './$types';
import { zustand_lesen } from '#lib/server/tafel';
import { lesen } from '#lib/server/verlauf';

/** Zustand der Anbindung, damit man sieht, woran es liegt, wenn nichts geht. */
export const load: PageServerLoad = async () => {
	const z = await zustand_lesen().catch(() => null);
	return {
		tafel: z ? !!z.zeilen : false,
		ha: z ? z.ha_ok : false,
		ruhe: z?.ruhe ?? null,
		verlauf: (await lesen()).length,
		fassung: __FASSUNG__
	};
};
