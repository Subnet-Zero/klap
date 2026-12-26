/**
 * Das Setzen (src/lib/tafel/raster.ts) muss pixelgleich zum compose-Modus
 * der HA-Integration fluepdot sein. Die Erwartung in
 * tests/daten/raster-erwartet.json stammt aus der Vorgängerfassung der App,
 * die gegen die Integration geprüft war.
 */
import { describe, expect, it } from 'vitest';
import { H, W, aus_zeilen, hat_punkte, leeres_raster, linie, setzen, zu_zeilen, type Ausrichtung } from '../src/lib/tafel/raster';
import ERWARTET from './daten/raster-erwartet.json';

type Fall = { zeile1: string; zeile2: string; ausrichtung: Ausrichtung; symbol: string | null; zu_lang: boolean; zeilen: string[] };
const FAELLE = ERWARTET as Fall[];

describe('raster', () => {
	it('leer bleibt leer', () => {
		const r = setzen({ zeile1: '', zeile2: '', ausrichtung: 'mitte', symbol: null });
		expect(r.leer).toBe(true);
		expect(hat_punkte(r.raster)).toBe(false);
	});

	it('Zeilen hin und zurück', () => {
		const r = setzen({ zeile1: 'Test', zeile2: '', ausrichtung: 'mitte', symbol: null }).raster;
		const z = zu_zeilen(r);
		expect(z).toHaveLength(H);
		expect(z.every((x) => x.length === W)).toBe(true);
		expect(aus_zeilen(z)).toEqual(r);
	});

	it('Linie verbindet Ecken', () => {
		const r = leeres_raster();
		linie(r, 0, 0, W - 1, H - 1, 1);
		expect(r[0]).toBe(1);
		expect(r[H * W - 1]).toBe(1);
	});

	it('gleich wie die Integration', () => {
		expect(FAELLE.length).toBeGreaterThan(0);
		for (const { zu_lang, zeilen, ...f } of FAELLE) {
			const r = setzen(f);
			expect(zu_zeilen(r.raster), JSON.stringify(f)).toEqual(zeilen);
			expect(r.zu_lang).toBe(zu_lang);
		}
	});

	it('ein ü aus zwei Zeichen ist ein ü', () => {
		const f = { zeile1: 'Tür', zeile2: '', ausrichtung: 'mitte', symbol: null } as const;
		expect(setzen({ ...f, zeile1: 'Tür'.normalize('NFD') }).raster).toEqual(setzen(f).raster);
	});

	it('ein Symbol, das es nicht gibt, ist keins', () => {
		for (const symbol of ['constructor', 'toString', 'gibtsnicht']) expect(setzen({ zeile1: '', zeile2: '', ausrichtung: 'mitte', symbol }).leer).toBe(true);
	});
});
