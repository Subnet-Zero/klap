/**
 * Schnelltexte, je Person getrennt: Jeder sieht und löscht nur die
 * eigenen. Liegen in `schnelltexte.json`.
 *
 * Beim ersten Start liest Klap die Datei der Vorgängerfassung
 * (`presets.json`, Fassung 2, Schlüssel = `sub`) und übernimmt sie einmal.
 * Die alte Datei bleibt liegen.
 */
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { ablage_pfad, fach } from './ablage';
import type { Ausrichtung, Entwurf } from '#lib/tafel/raster';

export type Schnelltext = { id: string; bezeichnung: string; zeilen: string[]; entwurf: Entwurf | null };
type Ablage = { fassung: 3; profile: Record<string, { name: string; schnelltexte: Schnelltext[] }> };

export const HOECHSTENS = 24;

const schnelltexte = fach<Ablage>('schnelltexte.json', () => ({ fassung: 3, profile: {} }), (roh) => {
	const a = roh as Ablage | null;
	if (!a || typeof a.profile !== 'object' || a.profile === null) throw new Error('kein Feld „profile“');
	return a;
});
let uebernommen = false;

const AUSRICHTUNG: Record<string, Ausrichtung> = { left: 'links', center: 'mitte', right: 'rechts' };

/** Die alte Ablage einmal übernehmen, falls es noch keine neue gibt. */
async function alte_uebernehmen() {
	if (uebernommen) return;
	const jetzt = await schnelltexte.lesen();
	uebernommen = true;
	if (Object.keys(jetzt.profile).length) return;
	let alt: { profiles?: Record<string, { name?: string; presets?: unknown[] }> };
	try {
		alt = JSON.parse(await readFile(ablage_pfad('presets.json'), 'utf8'));
	} catch {
		return;
	}
	if (!alt?.profiles) return;
	await schnelltexte.aendern((neu) => {
		let zahl = 0;
		for (const [schluessel, p] of Object.entries(alt.profiles!)) {
			const liste: Schnelltext[] = [];
			for (const roh of p.presets ?? []) {
				const v = roh as { id?: string; label?: string; rows?: string[]; draft?: Record<string, unknown> | null };
				if (!Array.isArray(v.rows)) continue;
				const d = v.draft;
				liste.push({
					id: v.id ?? randomUUID(),
					bezeichnung: v.label ?? 'Zeichnung',
					zeilen: v.rows,
					entwurf: d
						? {
								zeile1: String(d.line1 ?? ''),
								zeile2: String(d.line2 ?? ''),
								ausrichtung: AUSRICHTUNG[String(d.align)] ?? 'mitte',
								symbol: typeof d.icon === 'string' ? d.icon : null
							}
						: null
				});
			}
			neu.profile[schluessel] = { name: p.name ?? schluessel, schnelltexte: liste };
			zahl += liste.length;
		}
		console.log(`[schnelltexte] ${zahl} Schnelltexte aus presets.json übernommen.`);
	});
}

export async function liste(sub: string): Promise<Schnelltext[]> {
	await alte_uebernehmen();
	return (await schnelltexte.lesen()).profile[sub]?.schnelltexte ?? [];
}

export class SchnelltextFehler extends Error {}

/** Neu anlegen. Mit `id` und `stelle` (Rückgängig nach dem Löschen) an alter Stelle. */
export async function anlegen(sub: string, name: string, s: Omit<Schnelltext, 'id'> & { id?: string }, stelle?: number) {
	await alte_uebernehmen();
	return schnelltexte.aendern((a) => {
		const p = (a.profile[sub] ??= { name, schnelltexte: [] });
		p.name = name;
		if (p.schnelltexte.length >= HOECHSTENS) throw new SchnelltextFehler(`Mehr als ${HOECHSTENS} Schnelltexte gehen nicht. Erst einen löschen.`);
		const schluessel = s.zeilen.join('\n');
		if (p.schnelltexte.some((x) => x.zeilen.join('\n') === schluessel)) throw new SchnelltextFehler('Diesen Schnelltext gibt es schon.');
		// Eine Kennung gibt es nur einmal, sonst bricht die Liste im Browser ab.
		const id = s.id && !p.schnelltexte.some((x) => x.id === s.id) ? s.id : randomUUID();
		const neu: Schnelltext = { id, bezeichnung: s.bezeichnung, zeilen: s.zeilen, entwurf: s.entwurf };
		if (stelle !== undefined && stelle >= 0 && stelle <= p.schnelltexte.length) p.schnelltexte.splice(stelle, 0, neu);
		else p.schnelltexte.push(neu);
		return p.schnelltexte;
	});
}

/** Löschen; gibt den gelöschten mit seiner Stelle zurück, für Rückgängig. */
export async function loeschen(sub: string, id: string) {
	await alte_uebernehmen();
	return schnelltexte.aendern((a) => {
		const p = a.profile[sub];
		const stelle = p?.schnelltexte.findIndex((x) => x.id === id) ?? -1;
		if (!p || stelle < 0) return { liste: p?.schnelltexte ?? [], weg: null, stelle: -1 };
		const [weg] = p.schnelltexte.splice(stelle, 1);
		return { liste: p.schnelltexte, weg, stelle };
	});
}

/** Neue Reihenfolge. Unbekannte und doppelte Kennungen fallen weg, fehlende hängen hinten an. */
export async function ordnen(sub: string, ids: string[]) {
	return schnelltexte.aendern((a) => {
		const p = a.profile[sub];
		if (!p) return [];
		const nach_id = new Map(p.schnelltexte.map((s) => [s.id, s]));
		const neu = [...new Set([...ids, ...nach_id.keys()])].map((i) => nach_id.get(i)).filter((s): s is Schnelltext => !!s);
		p.schnelltexte = neu;
		return neu;
	});
}
