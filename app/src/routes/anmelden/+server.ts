import type { RequestHandler } from './$types';
import { error, redirect } from '@sveltejs/kit';
import { OIDC_ISSUER, OIDC_NAME } from '$app/env/private';
import { anmeldung_beginnen, sicheres_ziel } from '#lib/server/auth';

/**
 * SvelteKit 3 verbietet Weiterleitungen auf fremde Adressen, solange
 * sie nicht ausdruecklich erlaubt sind. Statt `external: true` steht
 * hier eine Liste mit genau einem Eintrag, abgeleitet aus dem Issuer:
 * Klap kann dadurch nur zu Authentik umleiten und nirgendwo sonst.
 */
const erlaubt = [new URL(OIDC_ISSUER).origin];

export const GET: RequestHandler = async ({ url, cookies, locals }) => {
	if (locals.benutzer) redirect(303, '/');

	const rueckruf = new URL('/anmelden/rueckruf', url.origin).href;
	const { ziel, code_verifier, state } = await anmeldung_beginnen(rueckruf).catch((ursache) => {
		console.error('[anmeldung] Anbieter nicht erreichbar:', (ursache as Error).message);
		error(503, `${OIDC_NAME} antwortet gerade nicht. Ohne geht das Anmelden nicht. Gleich noch einmal versuchen.`);
	});

	const optionen = {
		path: '/',
		httpOnly: true,
		secure: true,
		sameSite: 'lax' as const,
		maxAge: 600
	};
	cookies.set('klap_pkce', code_verifier, optionen);
	cookies.set('klap_state', state, optionen);
	cookies.set('klap_weiter', sicheres_ziel(url.searchParams.get('weiter')), optionen);

	redirect(303, ziel, { external: erlaubt });
};
