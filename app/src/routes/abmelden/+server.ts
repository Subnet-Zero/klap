import type { RequestHandler } from './$types';
import { redirect } from '@sveltejs/kit';
import { SITZUNGS_COOKIE, token_widerrufen } from '#lib/server/auth';
import { sitzung_loeschen } from '#lib/server/konten';

/** Sitzung weg, Refresh-Token beim Anbieter widerrufen, dann die Seite „Abgemeldet“. */
export const POST: RequestHandler = async ({ cookies }) => {
	const id = cookies.get(SITZUNGS_COOKIE);
	if (id) {
		const token = await sitzung_loeschen(id);
		if (token) await token_widerrufen(token);
	}
	cookies.delete(SITZUNGS_COOKIE, { path: '/' });
	redirect(303, '/abgemeldet');
};
