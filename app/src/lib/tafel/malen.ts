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

function achteck(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
	const k = r * 0.42;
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

export function malen(
	canvas: HTMLCanvasElement,
	raster: Raster | null,
	{ w = W, h = H, an = AN, aus = AUS }: { w?: number; h?: number; an?: string; aus?: string | null } = {}
) {
	const css = canvas.clientWidth;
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
	// Kleine Tafeln (Schnelltexte, Verlauf) mit etwas mehr Klappe, sonst wirken sie grau.
	const r = schritt * (schritt < 4 ? 0.47 : 0.43);
	for (const wert of [0, 1]) {
		if (wert === 0 && !aus) continue;
		ctx.fillStyle = wert ? an : aus!;
		ctx.beginPath();
		for (let y = 0; y < h; y++) {
			for (let x = 0; x < w; x++) {
				if ((raster ? raster[y * w + x] : 0) !== wert) continue;
				achteck(ctx, (x + 0.5) * schritt, (y + 0.5) * schritt, r);
			}
		}
		ctx.fill();
	}
}
