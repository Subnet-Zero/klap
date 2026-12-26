import type { RequestHandler } from './$types';
import { error, json } from '@sveltejs/kit';
import { hat_punkte, aus_zeilen } from '#lib/tafel/raster';
import { bezeichnung_pruefen, entwurf_pruefen, koerper, zeilen_pruefen } from '#lib/server/aktionen';
import { SchnelltextFehler, anlegen, liste } from '#lib/server/schnelltexte';

export const GET: RequestHandler = async ({ locals }) => json({ schnelltexte: await liste(locals.benutzer!.sub) });

/** Anlegen; mit `id` und `stelle` stellt es einen gelöschten wieder her (Rückgängig). */
export const POST: RequestHandler = async ({ request, locals }) => {
	const k = await koerper(request);
	const zeilen = zeilen_pruefen(k.zeilen);
	if (!hat_punkte(aus_zeilen(zeilen))) error(400, 'Noch nichts zu sichern. Erst Text eingeben oder zeichnen.');
	const id = typeof k.id === 'string' && /^[0-9a-f-]{36}$/.test(k.id) ? k.id : undefined;
	try {
		const neu = await anlegen(
			locals.benutzer!.sub,
			locals.benutzer!.anzeigename,
			{ id, bezeichnung: bezeichnung_pruefen(k.bezeichnung, 'Zeichnung'), zeilen, entwurf: entwurf_pruefen(k.entwurf) },
			Number.isInteger(k.stelle) ? (k.stelle as number) : undefined
		);
		return json({ schnelltexte: neu });
	} catch (f) {
		if (f instanceof SchnelltextFehler) error(409, f.message);
		throw f;
	}
};
