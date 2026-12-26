import type { RequestHandler } from './$types';
import { json } from '@sveltejs/kit';
import { liste } from '#lib/server/schnelltexte';
import { zustand_lesen } from '#lib/server/tafel';
import { lesen } from '#lib/server/verlauf';

/** Hängt die Tafel, öffnet Klap trotzdem gleich. Den Zustand bringt dann die Leitung nach. */
const WARTEN_MS = 1500;

/** Was Tafel und Einstellungen zeigen: das Bild, die eigenen Schnelltexte, der Zustand der Anbindung. */
export const GET: RequestHandler = async ({ locals }) => {
	const zustand_bald = Promise.race([zustand_lesen().catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), WARTEN_MS))]);
	const zustand = await zustand_bald;
	// Danach, damit nichts fehlt, was inzwischen gesichert wurde.
	const [schnelltexte, verlauf] = await Promise.all([liste(locals.benutzer!.sub), lesen()]);
	return json({ schnelltexte, zustand, verlauf: verlauf.length, fassung: __FASSUNG__ });
};
