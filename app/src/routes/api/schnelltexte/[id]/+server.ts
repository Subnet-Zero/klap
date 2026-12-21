import type { RequestHandler } from './$types';
import { json } from '@sveltejs/kit';
import { loeschen } from '#lib/server/schnelltexte';

/** Löschen; die Antwort trägt den gelöschten und seine Stelle für Rückgängig. */
export const DELETE: RequestHandler = async ({ params, locals }) => {
	const r = await loeschen(locals.benutzer!.sub, params.id);
	return json({ schnelltexte: r.liste, weg: r.weg, stelle: r.stelle });
};
