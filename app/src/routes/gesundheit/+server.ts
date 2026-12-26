import type { RequestHandler } from './$types';
import { schreibbar } from '#lib/server/ablage';
import { zustand_lesen } from '#lib/server/tafel';

/** Auf eine stumme Tafel wartet hier niemand: Docker und Blackbox geben nach fünf, sechs Sekunden auf und hielten Klap für tot. */
const WARTEN_MS = 2000;

/**
 * Ziel für den Blackbox-Exporter. 200, solange Klap läuft und schreiben
 * kann; Tafel und HA stehen nur im Text (dafür gibt es eigene Alarme über
 * die Metriken, eine Tafel ohne Strom ist kein Ausfall von Klap).
 */
export const GET: RequestHandler = async () => {
	const [ok, z] = await Promise.all([
		schreibbar(),
		Promise.race([zustand_lesen().catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), WARTEN_MS))])
	]);
	const text = `${ok ? 'ok' : 'ablage nicht schreibbar'}\ntafel: ${z?.zeilen ? 'ja' : 'nein'}\nha: ${z?.ha_ok ? 'ja' : 'nein'}\n`;
	return new Response(text, { status: ok ? 200 : 503, headers: { 'content-type': 'text/plain; charset=utf-8' } });
};
