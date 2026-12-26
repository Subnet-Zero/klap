import type { Handle, HandleServerError, ServerInit } from '@sveltejs/kit/hooks';
import { json, redirect } from '@sveltejs/kit';
import { dev } from '$app/env';
import { SCHEIN_BENUTZER } from '$app/env/private';
import { SITZUNGS_COOKIE } from '#lib/server/auth';
import { wiederfinden } from '#lib/server/aktionen';
import { alle_schliessen } from '#lib/server/live';
import { SITZUNGSDAUER_MS, benutzer_holen, benutzer_uebernehmen, sitzung_pruefen, sitzungen_umstellen } from '#lib/server/konten';
import { metriken_starten } from '#lib/server/metriken';

export const init: ServerInit = async () => {
	metriken_starten();
	// Ohne das wartet der Server beim Beenden auf jede offene App. Beim Entwickeln beendet Strg-C ihn ohnehin.
	if (!dev) for (const s of ['SIGTERM', 'SIGINT']) process.once(s, alle_schliessen);
	for (const tun of [wiederfinden, sitzungen_umstellen]) await tun().catch((e) => console.error('[start]', (e as Error).message));
};

/** Was niemand erwartet hat, kommt ins Log, und in der App steht ein Satz, den man lesen kann. */
export const handleError: HandleServerError = ({ kind, error, event }) => {
	if (kind !== 'unknown') return;
	console.error(`[fehler] ${event.request.method} ${event.url.pathname}`, error);
	return { message: 'Klap kommt gerade nicht an seine Daten. Gleich noch einmal versuchen.' };
};

/** Niemand rahmt Klap ein, um einen Tipp auf „Senden“ zu stehlen. */
const SCHUTZ = { 'content-security-policy': "frame-ancestors 'none'", 'x-frame-options': 'DENY', 'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin' };
/** An jeder Antwort: Daran erkennt der Service Worker, dass Klap selbst antwortet und nicht der Proxy davor. */
const ZEICHEN = { 'x-klap': '1' };

/** Wege, die ohne Anmeldung erreichbar sein müssen. */
const offen = ['/anmelden', '/abmelden', '/abgemeldet', '/gesundheit', '/metrics', '/manifest.webmanifest', '/service-worker.js'];

export const handle: Handle = async (anfrage) => {
	const antwort = await einlassen(anfrage);
	for (const [k, w] of Object.entries({ ...SCHUTZ, ...ZEICHEN })) if (!antwort.headers.has(k)) antwort.headers.set(k, w);
	return antwort;
};

const einlassen: Handle = async ({ event, resolve }) => {
	const sitzungs_id = event.cookies.get(SITZUNGS_COOKIE);

	if (dev && SCHEIN_BENUTZER) {
		// Lokal am Mac (npm run dev): angemeldet ohne Anmeldedienst. Im gebauten
		// Server ist `dev` falsch, dort greift das nie.
		const sub = `schein:${SCHEIN_BENUTZER}`;
		event.locals.benutzer =
			(await benutzer_holen(sub)) ??
			(await benutzer_uebernehmen({
				sub,
				benutzername: SCHEIN_BENUTZER,
				anzeigename: SCHEIN_BENUTZER.charAt(0).toUpperCase() + SCHEIN_BENUTZER.slice(1),
				bild_url: null
			}));
	} else if (sitzungs_id) {
		const ergebnis = await sitzung_pruefen(sitzungs_id);
		if (ergebnis) {
			event.locals.benutzer = ergebnis.benutzer;
			// Rollierende Verlängerung: wer die App benutzt, bleibt drin.
			if (ergebnis.verlaengert) {
				event.cookies.set(SITZUNGS_COOKIE, sitzungs_id, {
					path: '/',
					httpOnly: true,
					secure: true,
					sameSite: 'lax',
					maxAge: SITZUNGSDAUER_MS / 1000
				});
			}
		} else {
			event.cookies.delete(SITZUNGS_COOKIE, { path: '/' });
		}
	}

	const pfad = event.url.pathname;
	const ist_offen = offen.some((o) => pfad === o || pfad.startsWith(o + '/'));
	if (!event.locals.benutzer && !ist_offen) {
		// Aufrufe aus Code bekommen 401 statt einer Umleitung zum Anmeldedienst.
		if (pfad.startsWith('/api/') || pfad === '/live' || event.request.headers.get('x-sveltekit-action')) {
			return json({ message: 'Nicht angemeldet.' }, { status: 401 });
		}
		redirect(303, `/anmelden?weiter=${encodeURIComponent(pfad + event.url.search)}`);
	}

	return resolve(event);
};
