/**
 * Was die App auf der Tafel tut, an einer Stelle: zeigen, Datum, leeren,
 * beenden. Jede Aktion landet im Verlauf (auch wenn die Ruhezeit sie
 * verhindert hat), wird gezählt und stößt das Live-Bild an.
 */
import { error } from '@sveltejs/kit';
import { ICONS, hat_punkte, aus_zeilen, leere_zeilen, sind_zeilen, type Entwurf } from '#lib/tafel/raster';
import * as tafel from './tafel';
import { TafelFehler } from './tafel';
import * as verlauf from './verlauf';
import type { Art, Eintrag } from './verlauf';
import { anstossen } from './live';
import { zaehlen } from './metriken';
import type { Benutzer } from './konten';

/** Der JSON-Körper einer Anfrage. `null`, eine Zahl oder eine Liste ist keiner. */
export async function koerper(anfrage: Request): Promise<Record<string, unknown>> {
	const k: unknown = await anfrage.json().catch(() => null);
	if (!k || typeof k !== 'object' || Array.isArray(k)) error(400, 'Die Anfrage ist beschädigt.');
	return k as Record<string, unknown>;
}

/** 1 Minute bis 1 Stunde. Die App bietet 5, 15 und 60 Minuten an, Rückgängig die Restzeit. */
export function sekunden_pruefen(wert: unknown): number {
	const s = Number(wert);
	if (!Number.isInteger(s) || s < 60 || s > 3600) error(400, 'Unbekannte Anzeigedauer.');
	return s;
}

/** Welche Nachricht jemand vor sich hatte, als er „Beenden“ oder „Rückgängig“ drückte. Fehlt sie, gilt es, was auch immer läuft. */
const nr_pruefen = (wert: unknown): number | undefined => (Number.isFinite(wert) ? (wert as number) : undefined);
const nur_wenn = (nr: unknown) => {
	const n = nr_pruefen(nr);
	return n === undefined ? undefined : () => tafel.laeuft_noch(n);
};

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
		(d.symbol === null || (typeof d.symbol === 'string' && Object.hasOwn(ICONS, d.symbol)));
	if (!ok) error(400, 'Der Entwurf ist beschädigt.');
	return { zeile1: d.zeile1 as string, zeile2: d.zeile2 as string, ausrichtung: d.ausrichtung as Entwurf['ausrichtung'], symbol: (d.symbol as string | null) ?? null };
}

export function zeilen_pruefen(z: unknown): string[] {
	if (!sind_zeilen(z)) error(400, 'Das Bild passt nicht zur Tafel.');
	return z;
}

export type Antwort = { ok: true; eintrag: string | null } | { ok: false; fehler: string; ergebnis: tafel.Ergebnis };

/** Der Verlauf ist Beiwerk: Steht die Nachricht auf der Tafel, ist sie gezeigt, auch wenn er sich gerade nicht schreiben lässt. */
async function vermerken<T>(tun: () => Promise<T>): Promise<T | null> {
	try {
		return await tun();
	} catch (e) {
		console.error('[verlauf] nicht geschrieben:', (e as Error).message);
		return null;
	}
}

async function ausfuehren(b: Benutzer, was: Pick<Eintrag, 'art' | 'bezeichnung' | 'zeilen' | 'sekunden' | 'entwurf'>, tun: (danach: () => Promise<Eintrag | null>) => Promise<Eintrag | null>): Promise<Antwort & { status: number }> {
	const eintragen = (ergebnis: tafel.Ergebnis) => vermerken(() => verlauf.eintragen({ sub: b.sub, von: b.anzeigename, ...was, ergebnis }));
	try {
		const e = await tun(() => eintragen('gezeigt'));
		zaehlen(was.art, 'gezeigt');
		return { ok: true, eintrag: e?.id ?? null, status: 200 };
	} catch (f) {
		if (!(f instanceof TafelFehler)) throw f;
		if (f.ergebnis !== 'abgeloest') zaehlen(was.art, f.ergebnis);
		// Was nie bei HA ankam (HA weg, oder die Tafel zeigte schon etwas anderes), gehört nicht in den Verlauf der Tafel.
		if (f.ergebnis !== 'ha_weg' && f.ergebnis !== 'abgeloest') await eintragen(f.ergebnis);
		return { ok: false, fehler: f.message, ergebnis: f.ergebnis, status: f.status };
	} finally {
		anstossen();
	}
}

export function zeigen(b: Benutzer, art: 'text' | 'zeichnung' | 'schnelltext', zeilen: string[], sekunden: number, bezeichnung: string, entwurf: Entwurf | null, nr?: unknown) {
	if (!hat_punkte(aus_zeilen(zeilen))) error(400, 'Noch nichts zu zeigen. Erst Text eingeben oder zeichnen.');
	return ausfuehren(b, { art, bezeichnung, zeilen, sekunden, entwurf }, (danach) => tafel.bild_zeigen(zeilen, sekunden, { art, bezeichnung, von: b.anzeigename, entwurf }, danach, nur_wenn(nr)));
}

export async function datum(b: Benutzer, sekunden: number) {
	let dieses: tafel.Gesendet | null = null;
	const r = await ausfuehren(b, { art: 'datum', bezeichnung: 'Datum', zeilen: null, sekunden, entwurf: null }, (danach) =>
		tafel.datum_zeigen(sekunden, { art: 'datum', bezeichnung: 'Datum', von: b.anzeigename, entwurf: null }, () => {
			dieses = tafel.zuletzt_gesendet();
			return danach();
		})
	);
	if (r.ok && r.eintrag) {
		// Das Bild in der Geräteschrift erst, wenn die Tafel umgeklappt hat, und nur, solange es noch dasteht.
		const id = r.eintrag;
		setTimeout(async () => {
			const zeilen = await tafel.tafel_lesen(true);
			if (zeilen && tafel.noch_dieselbe(dieses)) await vermerken(() => verlauf.ergaenzen(id, { zeilen }));
		}, 4000);
	}
	return r;
}

/**
 * Tafel leeren. Gibt mit, was vorher lief, damit „Rückgängig“ es
 * wiederherstellen kann: die Nachricht mit ihrer Restzeit, sonst
 * das normale Programm (dann beendet Rückgängig das leere Bild). War
 * schon leer, gilt dasselbe: ein leeres Bild nimmt /api/zeigen nicht an.
 */
export async function leeren(b: Benutzer, sekunden: number) {
	const lief: { nachricht: Awaited<ReturnType<typeof tafel.laufende_nachricht>> } = { nachricht: null };
	let nr: number | null = null;
	const r = await ausfuehren(b, { art: 'leer', bezeichnung: 'Leer', zeilen: leere_zeilen(), sekunden, entwurf: null }, (danach) =>
		tafel.bild_zeigen(
			leere_zeilen(),
			sekunden,
			{ art: 'leer', bezeichnung: 'Leer', von: b.anzeigename, entwurf: null },
			async () => {
				nr = tafel.zuletzt_gesendet()?.geschrieben ?? null;
				// Erst jetzt: Scheitert das Leeren, läuft die Nachricht ja weiter.
				await vermerken(verlauf.laufenden_beenden);
				return danach();
			},
			async () => (lief.nachricht = await tafel.laufende_nachricht())
		)
	);
	const vorher = lief.nachricht;
	const rest = vorher ? Math.round((vorher.laeuft_ab - Date.now()) / 1000) : 0;
	return {
		...r,
		nr,
		vorher:
			vorher && rest >= 60
				? { art: 'zeigen' as const, als: vorher.art === 'text' || vorher.art === 'schnelltext' ? vorher.art : ('zeichnung' as const), zeilen: vorher.zeilen, sekunden: Math.min(3600, rest), bezeichnung: vorher.bezeichnung, entwurf: vorher.entwurf }
				: { art: 'beenden' as const }
	};
}

export async function beenden(b: Benutzer, nr?: unknown) {
	try {
		await tafel.beenden(b.anzeigename, () => vermerken(verlauf.laufenden_beenden), nur_wenn(nr));
		zaehlen('beenden', 'gezeigt');
		return { ok: true as const, status: 200 };
	} catch (f) {
		if (!(f instanceof TafelFehler)) throw f;
		return { ok: false as const, fehler: f.message, ergebnis: f.ergebnis, status: f.status };
	} finally {
		anstossen();
	}
}

/** Beim Start: Läuft noch etwas aus Klap, soll es seinen Namen behalten. */
export async function wiederfinden() {
	const e = (await verlauf.lesen()).find((x) => x.ergebnis === 'gezeigt');
	const laeuft_ab = e ? Date.parse(e.um) + e.sekunden * 1000 : 0;
	if (e && !e.beendet_um && laeuft_ab > Date.now()) tafel.zuletzt_setzen({ art: e.art, bezeichnung: e.bezeichnung, von: e.von, entwurf: e.entwurf ?? null, laeuft_ab, geschrieben: null });
}
