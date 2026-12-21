import type { RequestHandler } from './$types';
import { error, redirect } from '@sveltejs/kit';
import { OIDC_NAME } from '$app/env/private';
import { SITZUNGS_COOKIE, anmeldung_abschliessen } from '#lib/server/auth';
import { SITZUNGSDAUER_MS, benutzer_uebernehmen, sitzung_anlegen } from '#lib/server/konten';

export const GET: RequestHandler = async ({ url, cookies }) => {
	// Der Anbieter meldet Abbrüche über Parameter, nicht über den Status.
	const oidc_fehler = url.searchParams.get('error');
	if (oidc_fehler) {
		const text = url.searchParams.get('error_description') ?? oidc_fehler;
		console.error('[anmeldung] Anbieter hat abgelehnt:', oidc_fehler, text);
		error(403, `Die Anmeldung wurde abgelehnt: ${text}`);
	}

	const code_verifier = cookies.get('klap_pkce');
	const state = cookies.get('klap_state');
	const weiter = cookies.get('klap_weiter') ?? '/';
	if (!code_verifier || !state) {
		console.error('[anmeldung] PKCE- oder State-Cookie fehlt.');
		error(400, 'Die Anmeldung ist abgelaufen. Bitte noch einmal von vorn versuchen.');
	}

	let a;
	try {
		a = await anmeldung_abschliessen(url, code_verifier, state);
	} catch (ursache) {
		console.error('[anmeldung] Token-Tausch gescheitert:', ursache);
		const inneres = (ursache as { cause?: unknown })?.cause;
		for (const k of [ursache, inneres]) {
			if (k instanceof Response) {
				const t = await k.text().catch(() => '(nicht lesbar)');
				console.error(`[anmeldung] Antwort des Anbieters: HTTP ${k.status} – ${t.slice(0, 600)}`);
			}
		}
		error(502, `${OIDC_NAME} hat die Anmeldung nicht abgeschlossen. Einzelheiten stehen im Log von Klap.`);
	}

	const person = await benutzer_uebernehmen({ sub: a.sub, benutzername: a.benutzername, anzeigename: a.anzeigename, bild_url: a.bild_url });
	const { id } = await sitzung_anlegen(person.sub, a.refresh_token);

	for (const c of ['klap_pkce', 'klap_state', 'klap_weiter']) cookies.delete(c, { path: '/' });
	cookies.set(SITZUNGS_COOKIE, id, { path: '/', httpOnly: true, secure: true, sameSite: 'lax', maxAge: SITZUNGSDAUER_MS / 1000 });

	console.log(`[anmeldung] ${person.benutzername} angemeldet (sub ${person.sub.slice(0, 8)}…, Bild ${person.bild_url ? 'ja' : 'nein'}).`);
	redirect(303, weiter.startsWith('/') && !weiter.startsWith('//') ? weiter : '/');
};
