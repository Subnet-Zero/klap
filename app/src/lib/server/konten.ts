/**
 * Benutzer und Sitzungen. Der OpenID-Connect-Anbieter ist die führende
 * Benutzerverwaltung; Klap hält nur eine Kopie von Name, Benutzername und
 * Bild, damit Verlauf und Schnelltexte jemandem gehören.
 *
 * Der Schlüssel eines Benutzers ist `sub` aus dem ID-Token. Bei Authentik
 * ist das (Standard „hashed_user_id“) derselbe Wert, den ein Proxy-Outpost
 * als `X-authentik-uid` liefert.
 */
import { createHash, randomBytes } from 'node:crypto';
import { PROFIL_FARBEN } from '$app/env/private';
import { fach } from './ablage';

export type Benutzer = {
	sub: string;
	benutzername: string;
	anzeigename: string;
	bild_url: string | null;
	gesehen_am: string;
};

type Sitzung = { sub: string; laeuft_ab: number; refresh_token: string | null };

/** 90 Tage, wie die Authentik-Sitzung. Wer die App benutzt, bleibt drin. */
export const SITZUNGSDAUER_MS = 90 * 24 * 60 * 60 * 1000;

/** In der Datei steht nur der Hash. Wer sie oder eine Sicherung davon liest, ist damit noch nicht angemeldet. */
const hash = (id: string) => createHash('sha256').update(id).digest('hex');
const IST_HASH = /^[0-9a-f]{64}$/;

function verzeichnis<T>(roh: unknown): Record<string, T> {
	if (!roh || typeof roh !== 'object' || Array.isArray(roh)) throw new Error('kein Verzeichnis');
	return roh as Record<string, T>;
}

const benutzer_fach = fach<Record<string, Benutzer>>('benutzer.json', () => ({}), verzeichnis<Benutzer>);
let noch_klartext = false;
// Bis 1.0.0 stand die Kennung selbst in der Datei. Wer angemeldet ist, bleibt es.
const sitzungs_fach = fach<Record<string, Sitzung>>(
	'sitzungen.json',
	() => ({}),
	(roh) => {
		const alle = Object.entries(verzeichnis<Sitzung>(roh));
		noch_klartext = alle.some(([k]) => !IST_HASH.test(k));
		return Object.fromEntries(alle.map(([k, s]) => [IST_HASH.test(k) ? k : hash(k), s]));
	}
);

/** Beim Start: Stehen dort noch Kennungen im Klartext, gleich umschreiben, nicht erst bei der nächsten Anmeldung. */
export async function sitzungen_umstellen() {
	await sitzungs_fach.lesen();
	if (noch_klartext) await sitzungs_fach.aendern(() => undefined);
	noch_klartext = false;
}

const aus = <T>(alle: Record<string, T>, schluessel: string): T | null => (Object.hasOwn(alle, schluessel) ? alle[schluessel] : null);

const FARBEN: Record<string, string> = Object.fromEntries(
	PROFIL_FARBEN.split(',')
		.map((paar) => paar.split('=').map((s) => s.trim()))
		.filter(([name, hex]) => name && /^#[0-9a-f]{6}$/i.test(hex ?? ''))
		.map(([name, hex]) => [name.toLowerCase(), hex])
);

export const farbe_von = (benutzername: string) => aus(FARBEN, benutzername.toLowerCase());

export async function benutzer_uebernehmen(a: Omit<Benutzer, 'gesehen_am'>): Promise<Benutzer> {
	return benutzer_fach.aendern((alle) => {
		const vorher = alle[a.sub];
		alle[a.sub] = {
			...a,
			// Die Schein-Anmeldung kennt kein Bild und soll keins löschen.
			bild_url: a.bild_url ?? vorher?.bild_url ?? null,
			gesehen_am: new Date().toISOString()
		};
		return alle[a.sub];
	});
}

export async function benutzer_holen(sub: string): Promise<Benutzer | null> {
	return aus(await benutzer_fach.lesen(), sub);
}

export async function sitzung_anlegen(sub: string, refresh_token: string | null) {
	const id = randomBytes(32).toString('base64url');
	const laeuft_ab = Date.now() + SITZUNGSDAUER_MS;
	await sitzungs_fach.aendern((alle) => {
		// Bei der Gelegenheit Abgelaufenes wegräumen.
		for (const [k, s] of Object.entries(alle)) if (s.laeuft_ab < Date.now()) delete alle[k];
		alle[hash(id)] = { sub, laeuft_ab, refresh_token };
	});
	return { id, laeuft_ab };
}

/**
 * Prüft die Sitzung und verlängert sie, wenn weniger als die Hälfte der
 * Laufzeit übrig ist. So läuft eine täglich benutzte App nie ab.
 */
export async function sitzung_pruefen(id: string): Promise<{ benutzer: Benutzer; verlaengert: boolean } | null> {
	const k = hash(id);
	const s = aus(await sitzungs_fach.lesen(), k);
	// Abgelaufenes räumt die nächste Anmeldung weg.
	if (!s || s.laeuft_ab < Date.now()) return null;
	const b = await benutzer_holen(s.sub);
	if (!b) return null;
	if (s.laeuft_ab < Date.now() + SITZUNGSDAUER_MS / 2) {
		try {
			await sitzungs_fach.aendern((alle) => {
				if (alle[k]) alle[k].laeuft_ab = Date.now() + SITZUNGSDAUER_MS;
			});
			return { benutzer: b, verlaengert: true };
		} catch (e) {
			// Sie gilt noch wochenlang. Beim nächsten Mal wieder versuchen, statt die Seite zu verweigern.
			console.error('[sitzung] nicht verlängert:', (e as Error).message);
		}
	}
	return { benutzer: b, verlaengert: false };
}

/** Löscht die Sitzung und gibt ihr Refresh-Token zurück, zum Widerrufen. */
export async function sitzung_loeschen(id: string): Promise<string | null> {
	return sitzungs_fach.aendern((alle) => {
		const k = hash(id);
		const t = aus(alle, k)?.refresh_token ?? null;
		delete alle[k];
		return t;
	});
}
