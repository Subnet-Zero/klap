import type { RequestHandler } from './$types';
import { json, redirect } from '@sveltejs/kit';
import { SITZUNGS_COOKIE, token_widerrufen } from '#lib/server/auth';
import { sitzung_loeschen } from '#lib/server/konten';

/** Sitzung weg, Refresh-Token beim Anbieter widerrufen. Darauf wartet niemand: Hängt der Anbieter, ist man hier trotzdem abgemeldet. Die App ruft das aus Code auf und wechselt dann selbst, ein Formular landet auf „Abgemeldet“. */
export const POST: RequestHandler = async ({ cookies, request }) => {
	const id = cookies.get(SITZUNGS_COOKIE);
	if (id) {
		const token = await sitzung_loeschen(id);
		if (token) void token_widerrufen(token);
	}
	cookies.delete(SITZUNGS_COOKIE, { path: '/' });
	if (request.headers.get('accept') === 'application/json') return json({ ok: true });
	redirect(303, '/abgemeldet');
};
