/**
 * Was wann von wem auf die Tafel sollte, auch was die Ruhezeit oder eine
 * wichtigere Meldung verhindert hat. Für alle im Haus gleich: Die Tafel
 * gehört allen. Liegt in `verlauf.json`, die neuesten zuerst, höchstens
 * 500 Einträge.
 */
import { randomUUID } from 'node:crypto';
import { fach } from './ablage';
import type { Entwurf } from '#lib/tafel/raster';
import type { Ergebnis } from './tafel';

export type Art = 'text' | 'zeichnung' | 'schnelltext' | 'datum' | 'leer';

export type Eintrag = {
	id: string;
	um: string;
	sub: string;
	von: string;
	art: Art;
	bezeichnung: string;
	/** Das Bild; beim Datum erst, wenn die Tafel es gezeigt hat (Geräteschrift). */
	zeilen: string[] | null;
	sekunden: number;
	ergebnis: Ergebnis;
	/** Vorzeitig beendet oder geleert. */
	beendet_um?: string;
	entwurf?: Entwurf | null;
};

const HOECHSTENS = 500;
const verlauf = fach<Eintrag[]>('verlauf.json', () => [], (roh) => (Array.isArray(roh) ? (roh as Eintrag[]) : []));

export async function eintragen(e: Omit<Eintrag, 'id' | 'um'>): Promise<Eintrag> {
	return verlauf.aendern((alle) => {
		const neu: Eintrag = { id: randomUUID(), um: new Date().toISOString(), ...e };
		alle.unshift(neu);
		alle.splice(HOECHSTENS);
		return neu;
	});
}

export async function ergaenzen(id: string, teil: Partial<Pick<Eintrag, 'zeilen' | 'beendet_um'>>) {
	await verlauf.aendern((alle) => {
		const e = alle.find((x) => x.id === id);
		if (e) Object.assign(e, teil);
	});
}

/** Den jüngsten gezeigten Eintrag, der noch läuft, als beendet markieren. */
export async function laufenden_beenden() {
	await verlauf.aendern((alle) => {
		const e = alle.find((x) => x.ergebnis === 'gezeigt');
		if (e && !e.beendet_um && Date.parse(e.um) + e.sekunden * 1000 > Date.now()) e.beendet_um = new Date().toISOString();
	});
}

export async function lesen(): Promise<Eintrag[]> {
	return verlauf.lesen();
}

export async function holen(id: string) {
	return (await verlauf.lesen()).find((e) => e.id === id) ?? null;
}
