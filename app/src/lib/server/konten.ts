/**
 * Benutzer und Sitzungen. Der OpenID-Connect-Anbieter ist die führende
 * Benutzerverwaltung; Klap hält nur eine Kopie von Name, Benutzername und
 * Bild, damit Verlauf und Schnelltexte jemandem gehören.
 *
 * Der Schlüssel eines Benutzers ist `sub` aus dem ID-Token. Bei Authentik
 * ist das (Standard „hashed_user_id“) derselbe Wert, den ein Proxy-Outpost
 * als `X-authentik-uid` liefert.
 */
import { randomBytes } from 'node:crypto';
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

const benutzer_fach = fach<Record<string, Benutzer>>('benutzer.json', () => ({}));
const sitzungs_fach = fach<Record<string, Sitzung>>('sitzungen.json', () => ({}));

const FARBEN: Record<string, string> = Object.fromEntries(
	PROFIL_FARBEN.split(',')
		.map((paar) => paar.split('=').map((s) => s.trim()))
		.filter(([name, hex]) => name && /^#[0-9a-f]{6}$/i.test(hex ?? ''))
		.map(([name, hex]) => [name.toLowerCase(), hex])
);

export const farbe_von = (benutzername: string) => FARBEN[benutzername.toLowerCase()] ?? null;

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
	return (await benutzer_fach.lesen())[sub] ?? null;
}

export async function sitzung_anlegen(sub: string, refresh_token: string | null) {
	const id = randomBytes(32).toString('base64url');
	const laeuft_ab = Date.now() + SITZUNGSDAUER_MS;
	await sitzungs_fach.aendern((alle) => {
		// Bei der Gelegenheit Abgelaufenes wegräumen.
		for (const [k, s] of Object.entries(alle)) if (s.laeuft_ab < Date.now()) delete alle[k];
		alle[id] = { sub, laeuft_ab, refresh_token };
	});
	return { id, laeuft_ab };
}

/**
 * Prüft die Sitzung und verlängert sie, wenn weniger als die Hälfte der
 * Laufzeit übrig ist. So läuft eine täglich benutzte App nie ab.
 */
export async function sitzung_pruefen(id: string): Promise<{ benutzer: Benutzer; verlaengert: boolean } | null> {
	const s = (await sitzungs_fach.lesen())[id];
	if (!s) return null;
	if (s.laeuft_ab < Date.now()) {
		await sitzungs_fach.aendern((alle) => void delete alle[id]);
		return null;
	}
	const b = await benutzer_holen(s.sub);
	if (!b) return null;
	if (s.laeuft_ab < Date.now() + SITZUNGSDAUER_MS / 2) {
		await sitzungs_fach.aendern((alle) => {
			if (alle[id]) alle[id].laeuft_ab = Date.now() + SITZUNGSDAUER_MS;
		});
		return { benutzer: b, verlaengert: true };
	}
	return { benutzer: b, verlaengert: false };
}

/** Löscht die Sitzung und gibt ihr Refresh-Token zurück, zum Widerrufen. */
export async function sitzung_loeschen(id: string): Promise<string | null> {
	return sitzungs_fach.aendern((alle) => {
		const t = alle[id]?.refresh_token ?? null;
		delete alle[id];
		return t;
	});
}
