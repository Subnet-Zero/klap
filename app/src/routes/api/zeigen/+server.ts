import type { RequestHandler } from './$types';
import { json } from '@sveltejs/kit';
import { bezeichnung_pruefen, entwurf_pruefen, koerper, sekunden_pruefen, zeigen, zeilen_pruefen } from '#lib/server/aktionen';

/** Ein Bild zeigen: Text, Zeichnung, Schnelltext oder „Noch einmal“ aus dem Verlauf. */
export const POST: RequestHandler = async ({ request, locals }) => {
	const k = await koerper(request);
	const art = k.art === 'text' || k.art === 'schnelltext' ? k.art : 'zeichnung';
	const r = await zeigen(
		locals.benutzer!,
		art,
		zeilen_pruefen(k.zeilen),
		sekunden_pruefen(k.sekunden),
		bezeichnung_pruefen(k.bezeichnung, 'Zeichnung'),
		entwurf_pruefen(k.entwurf),
		k.nr
	);
	return json(r, { status: r.status });
};
