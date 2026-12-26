/**
 * Das Punktraster der Tafel: 115 × 16 Klappen. Text und Symbol setzen,
 * zwischen Raster und den Zeilen der Tafel (`X` und Leerzeichen) wandeln.
 *
 * Übernommen aus `public/dots.js` der alten Klap (flipdot-web, 2026-11-12).
 * Schrift und Symbole stammen aus der HA-Integration fluepdot
 * (`daten.ts`, erzeugt), das Ergebnis ist pixelgleich zu deren
 * compose-Modus. Rein, ohne DOM: läuft im Browser, auf dem Server und in
 * den Tests.
 */
import { FALLBACK, FONT, ICONS } from './daten';

export const W = 115;
export const H = 16;
export { ICONS };

export type Raster = Uint8Array;
export type Ausrichtung = 'links' | 'mitte' | 'rechts';
export type Entwurf = { zeile1: string; zeile2: string; ausrichtung: Ausrichtung; symbol: string | null };

export const SYMBOL_NAMEN: Record<string, string> = {
	sun: 'Sonne',
	cloud: 'Wolke',
	rain: 'Regen',
	snow: 'Schnee',
	bolt: 'Blitz',
	house: 'Haus',
	bin: 'Tonne',
	bell: 'Glocke',
	drop: 'Tropfen',
	check: 'Haken',
	cross: 'Kreuz',
	arrow_up: 'Pfeil nach oben',
	arrow_down: 'Pfeil nach unten',
	person: 'Person',
	washer: 'Waschmaschine'
};

const SCHRIFT_HOEHE = 7;
const SYMBOL_HOEHE = 7;
const SYMBOL_ABSTAND = 3;
const LEER = { spalten: [] as number[], vorschub: 4 };

export const leeres_raster = (): Raster => new Uint8Array(W * H);
export const hat_punkte = (r: Raster) => r.some((v) => v === 1);

function zeichen(z: string) {
	if (z === ' ' || z === '\u00a0') return LEER;
	let spalten = FONT[z];
	if (!spalten) {
		for (const k of FALLBACK[z] ?? '') {
			if (k === ' ') return LEER;
			if (FONT[k]) {
				spalten = FONT[k];
				break;
			}
		}
	}
	spalten ??= FONT['?'];
	return { spalten, vorschub: spalten.length + 1 };
}

/** Breite bis zum letzten gesetzten Punkt, ohne die Lücke nach dem letzten Zeichen. */
function textbreite(text: string) {
	let x = 0;
	let tinte = 0;
	for (const z of text) {
		const g = zeichen(z);
		if (g.spalten.length) tinte = x + g.spalten.length;
		x += g.vorschub;
	}
	return tinte;
}

function punkt(r: Raster, x: number, y: number) {
	if (x >= 0 && x < W && y >= 0 && y < H) r[y * W + x] = 1;
}

function block(r: Raster, x: number, y: number, s: number) {
	for (let dy = 0; dy < s; dy++) for (let dx = 0; dx < s; dx++) punkt(r, x + dx, y + dy);
}

function text_setzen(r: Raster, text: string, x: number, y: number, s: number) {
	let cursor = x;
	for (const z of text) {
		const g = zeichen(z);
		g.spalten.forEach((maske, sp) => {
			for (let zeile = 0; zeile < SCHRIFT_HOEHE; zeile++) {
				if (maske & (1 << zeile)) block(r, cursor + sp * s, y + zeile * s, s);
			}
		});
		cursor += g.vorschub * s;
	}
}

function symbol_setzen(r: Raster, name: string, x: number, y: number, s: number) {
	ICONS[name].forEach((zeile, y0) => {
		[...zeile].forEach((z, x0) => {
			if (z === 'X') block(r, x + x0 * s, y + y0 * s, s);
		});
	});
}

/**
 * Text (ein oder zwei Zeilen) und ein Symbol ins Raster setzen. Eine
 * einzelne Zeile wird doppelt so groß gesetzt, solange sie passt.
 */
export function setzen(e: Entwurf): { raster: Raster; leer: boolean; zu_lang: boolean } {
	const raster = leeres_raster();
	// NFC: Aus einem Dateinamen eingefügt, ist ein ü manchmal ein u mit einem Zeichen dahinter, und auf der Tafel stünde „u?“.
	const zeilen = [e.zeile1, e.zeile2].map((l) => l.normalize('NFC').trim()).filter(Boolean);
	const mit_symbol = Boolean(e.symbol && Object.hasOwn(ICONS, e.symbol));
	if (!zeilen.length && !mit_symbol) return { raster, leer: true, zu_lang: false };

	const symbol_breite = mit_symbol ? Math.max(...ICONS[e.symbol!].map((l) => l.length)) : 0;
	const breiten = zeilen.map(textbreite);
	const text_breite = Math.max(0, ...breiten);
	const gruppe = (s: number) =>
		symbol_breite * s + (mit_symbol && zeilen.length ? SYMBOL_ABSTAND * s : 0) + text_breite * s;

	const s = zeilen.length <= 1 && gruppe(2) <= W ? 2 : 1;
	const gesamt = gruppe(s);
	const zu_lang = gesamt > W;

	let x0 = 0;
	if (!zu_lang && e.ausrichtung === 'mitte') x0 = Math.floor((W - gesamt) / 2);
	if (!zu_lang && e.ausrichtung === 'rechts') x0 = W - gesamt;

	if (mit_symbol) symbol_setzen(raster, e.symbol!, x0, Math.floor((H - SYMBOL_HOEHE * s) / 2), s);

	const text_x = x0 + symbol_breite * s + (mit_symbol ? SYMBOL_ABSTAND * s : 0);
	const schritt = SCHRIFT_HOEHE + 1;
	const hoehe = zeilen.length * schritt * s - s;
	const oben = Math.max(0, Math.floor((H - hoehe) / 2));
	zeilen.forEach((zeile, i) => {
		let versatz = 0;
		if (e.ausrichtung === 'mitte') versatz = Math.floor(((text_breite - breiten[i]) * s) / 2);
		if (e.ausrichtung === 'rechts') versatz = (text_breite - breiten[i]) * s;
		text_setzen(raster, zeile, text_x + versatz, oben + i * schritt * s, s);
	});

	return { raster, leer: false, zu_lang };
}

/** Lesbare Bezeichnung eines Entwurfs für Verlauf und Schnelltexte. */
export function bezeichnung(e: Entwurf): string {
	const zeilen = [e.zeile1.trim(), e.zeile2.trim()].filter(Boolean);
	return zeilen.join(' / ') || (e.symbol ? (SYMBOL_NAMEN[e.symbol] ?? '') : '');
}

export function zu_zeilen(r: Raster): string[] {
	const zeilen: string[] = [];
	for (let y = 0; y < H; y++) {
		let z = '';
		for (let x = 0; x < W; x++) z += r[y * W + x] ? 'X' : ' ';
		zeilen.push(z);
	}
	return zeilen;
}

export function aus_zeilen(zeilen: readonly string[] | null | undefined): Raster {
	const r = leeres_raster();
	(zeilen ?? []).forEach((z, y) => {
		if (y >= H) return;
		for (let x = 0; x < Math.min(W, z.length); x++) if (z[x] === 'X') r[y * W + x] = 1;
	});
	return r;
}

/** Sind das 16 Zeilen zu je 115 Zeichen aus `X` und Leerzeichen? */
export function sind_zeilen(z: unknown): z is string[] {
	return (
		Array.isArray(z) &&
		z.length === H &&
		z.every((zeile) => typeof zeile === 'string' && zeile.length === W && /^[X ]*$/.test(zeile))
	);
}

export const leere_zeilen = () => Array.from({ length: H }, () => ' '.repeat(W));

/** Ein Symbol allein als kleines Raster, für die Auswahl. */
export function symbol_raster(name: string): { raster: Raster; w: number; h: number } {
	const zeilen = ICONS[name];
	const w = Math.max(...zeilen.map((z) => z.length));
	const h = zeilen.length;
	const raster = new Uint8Array(w * h);
	zeilen.forEach((z, y) => [...z].forEach((c, x) => c === 'X' && (raster[y * w + x] = 1)));
	return { raster, w, h };
}

/** Linie von (x0, y0) nach (x1, y1) mit Wert `wert` (Bresenham), für das Zeichnen. */
export function linie(r: Raster, x0: number, y0: number, x1: number, y1: number, wert: 0 | 1) {
	const dx = Math.abs(x1 - x0);
	const dy = -Math.abs(y1 - y0);
	const sx = x0 < x1 ? 1 : -1;
	const sy = y0 < y1 ? 1 : -1;
	let fehler = dx + dy;
	let x = x0;
	let y = y0;
	for (;;) {
		r[y * W + x] = wert;
		if (x === x1 && y === y1) break;
		const e2 = 2 * fehler;
		if (e2 >= dy) {
			fehler += dy;
			x += sx;
		}
		if (e2 <= dx) {
			fehler += dx;
			y += sy;
		}
	}
}
