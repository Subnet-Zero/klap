/**
 * Raster auf ein Canvas malen, so wie die echte Annax-Tafel aussieht:
 * achteckige Klappen, an in Gelbgrün, aus fast schwarz (seit 2026-12-20;
 * vorher runde Bernstein-Punkte). Die Farben sind die des Symbols.
 *
 * Die CSS-Breite des Canvas bestimmt das Layout, hier wird nur die
 * Auflösung passend zum Gerät gesetzt.
 */
import { H, W, type Raster } from './raster';

export const AN = '#cfe83a';
export const AUS = '#1f211b';

/** Unter so vielen Gerätepixeln je Klappe sind die Ecken nicht mehr zu erkennen. */
const KLEIN = 4;

function klappen(ctx: CanvasRenderingContext2D, stellen: Iterable<number>, w: number, schritt: number, farbe: string) {
	// Kleine Tafeln (Schnelltexte, Verlauf) mit etwas mehr Klappe, sonst wirken sie grau.
	const r = schritt * (schritt < KLEIN ? 0.47 : 0.43);
	const k = schritt < KLEIN ? 0 : r * 0.42;
	ctx.fillStyle = farbe;
	ctx.beginPath();
	for (const i of stellen) {
		const cx = ((i % w) + 0.5) * schritt;
		const cy = (Math.floor(i / w) + 0.5) * schritt;
		if (!k) {
			ctx.rect(cx - r, cy - r, 2 * r, 2 * r);
			continue;
		}
		ctx.moveTo(cx - r + k, cy - r);
		ctx.lineTo(cx + r - k, cy - r);
		ctx.lineTo(cx + r, cy - r + k);
		ctx.lineTo(cx + r, cy + r - k);
		ctx.lineTo(cx + r - k, cy + r);
		ctx.lineTo(cx - r + k, cy + r);
		ctx.lineTo(cx - r, cy + r - k);
		ctx.lineTo(cx - r, cy - r + k);
		ctx.closePath();
	}
	ctx.fill();
}

/**
 * Die Tafel ohne Bild, je Größe einmal gemalt und dann nur noch abgedruckt.
 * Im Verlauf stehen bis zu 200 Bilder zu je 1840 Klappen; einzeln gemalt
 * stand die Seite sekundenlang still (2026-12-26).
 */
const gruende = new Map<string, HTMLCanvasElement>();
function grund(breite: number, hoehe: number, w: number, h: number, schritt: number, aus: string) {
	const schluessel = `${breite} ${hoehe} ${w} ${aus}`;
	let g = gruende.get(schluessel);
	if (!g) {
		g = document.createElement('canvas');
		g.width = breite;
		g.height = hoehe;
		const ctx = g.getContext('2d');
		if (ctx) klappen(ctx, Array.from({ length: w * h }, (_, i) => i), w, schritt, aus);
		// Ein paar Größen genügen. Beim Ziehen am Fensterrand kommen sonst Hunderte zusammen.
		if (gruende.size >= 6) gruende.delete(gruende.keys().next().value!);
		gruende.set(schluessel, g);
	}
	return g;
}

/** `css`: Breite in CSS-Pixeln, wenn der Aufrufer sie schon kennt. Sie hier abzufragen, lässt den Browser jedes Mal die Seite neu ausmessen. */
export function malen(
	canvas: HTMLCanvasElement,
	raster: Raster | null,
	{ w = W, h = H, an = AN, aus = AUS, css = canvas.clientWidth }: { w?: number; h?: number; an?: string; aus?: string | null; css?: number } = {}
) {
	if (!css) return;
	const dpr = window.devicePixelRatio || 1;
	const schritt = (css * dpr) / w;
	const breite = Math.round(css * dpr);
	const hoehe = Math.round(schritt * h);
	if (canvas.width !== breite || canvas.height !== hoehe) {
		canvas.width = breite;
		canvas.height = hoehe;
	}
	const ctx = canvas.getContext('2d');
	if (!ctx) return;
	ctx.clearRect(0, 0, breite, hoehe);
	if (aus) ctx.drawImage(grund(breite, hoehe, w, h, schritt, aus), 0, 0);
	if (!raster) return;
	const gesetzt: number[] = [];
	for (let i = 0; i < w * h; i++) if (raster[i]) gesetzt.push(i);
	klappen(ctx, gesetzt, w, schritt, an);
}
