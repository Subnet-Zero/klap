/**
 * Was die App auf der Tafel tut, an einer Stelle: zeigen, Datum, leeren,
 * beenden. Jede Aktion landet im Verlauf (auch wenn die Ruhezeit sie
 * verhindert hat), wird gezählt und stößt das Live-Bild an.
 */
import { error } from '@sveltejs/kit';
import { hat_punkte, aus_zeilen, leere_zeilen, sind_zeilen, type Entwurf } from '#lib/tafel/raster';
import * as tafel from './tafel';
import { TafelFehler } from './tafel';
import * as verlauf from './verlauf';
import type { Art } from './verlauf';
import { anstossen } from './live';
import { zaehlen } from './metriken';
import type { Benutzer } from './konten';

/** 1 Minute bis 1 Stunde. Die App bietet 5, 15 und 60 Minuten an, Rückgängig die Restzeit. */
export function sekunden_pruefen(wert: unknown): number {
	const s = Number(wert);
	if (!Number.isInteger(s) || s < 60 || s > 3600) error(400, 'Unbekannte Anzeigedauer.');
	return s;
}

export function bezeichnung_pruefen(wert: unknown, sonst: string) {
	if (typeof wert !== 'string') return sonst;
	return wert.replace(/\s+/g, ' ').trim().slice(0, 80) || sonst;
}

export function entwurf_pruefen(e: unknown): Entwurf | null {
	if (e === undefined || e === null) return null;
	const d = e as Record<string, unknown>;
	const ok =
		typeof d === 'object' &&
		typeof d.zeile1 === 'string' &&
		typeof d.zeile2 === 'string' &&
		d.zeile1.length <= 60 &&
		d.zeile2.length <= 60 &&
		['links', 'mitte', 'rechts'].includes(String(d.ausrichtung)) &&
		(d.symbol === null || (typeof d.symbol === 'string' && /^[a-z_]{1,20}$/.test(d.symbol)));
	if (!ok) error(400, 'Der Entwurf ist beschädigt.');
	return { zeile1: d.zeile1 as string, zeile2: d.zeile2 as string, ausrichtung: d.ausrichtung as Entwurf['ausrichtung'], symbol: (d.symbol as string | null) ?? null };
}

export function zeilen_pruefen(z: unknown): string[] {
	if (!sind_zeilen(z)) error(400, 'Das Bild passt nicht zur Tafel.');
	return z;
}

export type Antwort = { ok: true; eintrag: string } | { ok: false; fehler: string; ergebnis: tafel.Ergebnis };

async function ausfuehren(
	b: Benutzer,
	art: Art,
	bezeichnung: string,
	zeilen: string[] | null,
	sekunden: number,
	entwurf: Entwurf | null,
	tun: () => Promise<unknown>
): Promise<Antwort & { status: number }> {
	try {
		await tun();
		zaehlen(art, 'gezeigt');
		const e = await verlauf.eintragen({ sub: b.sub, von: b.anzeigename, art, bezeichnung, zeilen, sekunden, ergebnis: 'gezeigt', entwurf });
		anstossen();
		return { ok: true, eintrag: e.id, status: 200 };
	} catch (f) {
		if (!(f instanceof TafelFehler)) throw f;
		zaehlen(art, f.ergebnis);
		// Was nie bei HA ankam (HA weg), gehört nicht in den Verlauf der Tafel.
		if (f.ergebnis !== 'ha_weg')
			await verlauf.eintragen({ sub: b.sub, von: b.anzeigename, art, bezeichnung, zeilen, sekunden, ergebnis: f.ergebnis, entwurf });
		anstossen();
		return { ok: false, fehler: f.message, ergebnis: f.ergebnis, status: f.status };
	}
}

export function zeigen(b: Benutzer, art: 'text' | 'zeichnung' | 'schnelltext', zeilen: string[], sekunden: number, bezeichnung: string, entwurf: Entwurf | null) {
	if (!hat_punkte(aus_zeilen(zeilen))) error(400, 'Noch nichts zu zeigen. Erst Text eingeben oder zeichnen.');
	return ausfuehren(b, art, bezeichnung, zeilen, sekunden, entwurf, () => tafel.bild_zeigen(zeilen, sekunden, bezeichnung, b.anzeigename));
}

export async function datum(b: Benutzer, sekunden: number) {
	const r = await ausfuehren(b, 'datum', 'Datum', null, sekunden, null, () => tafel.datum_zeigen(sekunden, b.anzeigename));
	if (r.ok) {
		// Das Bild in der Geräteschrift erst, wenn die Tafel umgeklappt hat.
		const id = r.eintrag;
		setTimeout(async () => {
			const z = await tafel.tafel_lesen(true);
			if (z) await verlauf.ergaenzen(id, { zeilen: z });
		}, 4000);
	}
	return r;
}

/**
 * Tafel leeren. Gibt mit, was vorher lief, damit „Rückgängig“ es
 * wiederherstellen kann: eine eigene Nachricht mit ihrer Restzeit, sonst
 * das normale Programm (dann beendet Rückgängig das leere Bild). War
 * schon leer, gilt dasselbe: ein leeres Bild nimmt /api/zeigen nicht an.
 */
export async function leeren(b: Benutzer, sekunden: number) {
	const vorher = tafel.laufende_nachricht();
	const zeilen_vorher = vorher ? await tafel.tafel_lesen(true) : null;
	if (vorher) await verlauf.laufenden_beenden();
	const r = await ausfuehren(b, 'leer', 'Leer', leere_zeilen(), sekunden, null, () =>
		tafel.bild_zeigen(leere_zeilen(), sekunden, 'Leer', b.anzeigename)
	);
	const rest = vorher ? Math.round((vorher.laeuft_ab - Date.now()) / 1000) : 0;
	return {
		...r,
		vorher:
			vorher && zeilen_vorher && zeilen_vorher.some((z) => z.includes('X')) && rest >= 60
				? { art: 'zeigen' as const, zeilen: zeilen_vorher, sekunden: Math.min(3600, rest), bezeichnung: vorher.bezeichnung }
				: { art: 'beenden' as const }
	};
}

export async function beenden(b: Benutzer) {
	try {
		await tafel.beenden(b.anzeigename);
		await verlauf.laufenden_beenden();
		zaehlen('beenden', 'gezeigt');
		anstossen();
		return { ok: true as const, status: 200 };
	} catch (f) {
		if (!(f instanceof TafelFehler)) throw f;
		return { ok: false as const, fehler: f.message, ergebnis: f.ergebnis, status: f.status };
	}
}
