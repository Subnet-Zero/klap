/**
 * Anmeldung per OpenID Connect (getestet mit Authentik), Muster aus Styr,
 * ohne Datenbank.
 *
 * Klap spricht OIDC selbst statt hinter einem Proxy: Die App auf dem
 * Home-Bildschirm braucht lange Sitzungen, und es ist ein Container weniger.
 */
import * as oidc from 'openid-client';
import { OIDC_CLIENT_ID, OIDC_CLIENT_SECRET, OIDC_ISSUER } from '$app/env/private';

export const SITZUNGS_COOKIE = 'klap_sitzung';

let konfiguration: oidc.Configuration | undefined;

/** So lange darf der Anmeldedienst für eine Antwort brauchen. Ohne Angabe wären es 30 Sekunden vor einer leeren Seite. */
const FRIST_S = 8;

export async function hole_konfiguration(): Promise<oidc.Configuration> {
	konfiguration ??= await oidc.discovery(new URL(OIDC_ISSUER), OIDC_CLIENT_ID, OIDC_CLIENT_SECRET, undefined, { timeout: FRIST_S });
	return konfiguration;
}

/** Wohin nach dem Anmelden: nur auf eigene Seiten. Der Browser liest auch `/\\fremd.de` und `/<Tab>/fremd.de` als fremde Adresse. */
export function sicheres_ziel(weiter: string | null | undefined): string {
	if (!weiter?.startsWith('/')) return '/';
	try {
		const u = new URL(weiter, 'http://klap.invalid');
		return u.origin === 'http://klap.invalid' ? u.pathname + u.search + u.hash : '/';
	} catch {
		return '/';
	}
}

/** Schritt 1: Wohin schicken wir den Browser? */
export async function anmeldung_beginnen(rueckruf_url: string) {
	const konfig = await hole_konfiguration();
	const code_verifier = oidc.randomPKCECodeVerifier();
	const code_challenge = await oidc.calculatePKCECodeChallenge(code_verifier);
	const state = oidc.randomState();
	const ziel = oidc.buildAuthorizationUrl(konfig, {
		redirect_uri: rueckruf_url,
		// offline_access: Refresh-Token, damit Abmelden es beim Anbieter widerrufen kann.
		scope: 'openid profile email offline_access',
		code_challenge,
		code_challenge_method: 'S256',
		state
	});
	return { ziel: ziel.href, code_verifier, state };
}

/** Schritt 2: Authentik schickt zurück, wir holen die Ansprüche ab. */
export async function anmeldung_abschliessen(aktuelle_url: URL, code_verifier: string, erwarteter_state: string) {
	const konfig = await hole_konfiguration();
	const tokens = await oidc.authorizationCodeGrant(konfig, aktuelle_url, {
		pkceCodeVerifier: code_verifier,
		expectedState: erwarteter_state
	});
	const a = tokens.claims() as Record<string, unknown> | undefined;
	if (!a?.sub) throw new Error('Der Anbieter hat kein sub geliefert.');
	return {
		sub: String(a.sub),
		benutzername: String(a.preferred_username ?? a.sub),
		anzeigename: String(a.name ?? a.preferred_username ?? 'Unbekannt'),
		bild_url: bild_aus_anspruch(a.picture),
		refresh_token: tokens.refresh_token ?? null
	};
}

/** Nur http(s), damit nichts anderes in ein `src` gerät. */
function bild_aus_anspruch(wert: unknown): string | null {
	if (typeof wert !== 'string' || wert.trim() === '') return null;
	try {
		const url = new URL(wert);
		return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
	} catch {
		return null;
	}
}

/** Refresh-Token beim Anbieter widerrufen. Ein Versuch: Ist Authentik weg, ist die Sitzung trotzdem weg. */
export async function token_widerrufen(refresh_token: string) {
	try {
		const konfig = await hole_konfiguration();
		await Promise.race([
			oidc.tokenRevocation(konfig, refresh_token, { token_type_hint: 'refresh_token' }),
			new Promise((_, nein) => setTimeout(() => nein(new Error('keine Antwort nach 3 s')), 3000))
		]);
	} catch (ursache) {
		console.error('[abmelden] Refresh-Token nicht widerrufen:', (ursache as Error).message);
	}
}
