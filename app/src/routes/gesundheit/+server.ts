import type { RequestHandler } from './$types';
import { schreibbar } from '#lib/server/ablage';
import { zustand_lesen } from '#lib/server/tafel';

/**
 * Ziel für den Blackbox-Exporter. 200, solange Klap läuft und schreiben
 * kann; Tafel und HA stehen nur im Text (dafür gibt es eigene Alarme über
 * die Metriken, eine Tafel ohne Strom ist kein Ausfall von Klap).
 */
export const GET: RequestHandler = async () => {
	const ok = await schreibbar();
	const z = await zustand_lesen().catch(() => null);
	const text = `${ok ? 'ok' : 'ablage nicht schreibbar'}\ntafel: ${z?.zeilen ? 'ja' : 'nein'}\nha: ${z?.ha_ok ? 'ja' : 'nein'}\n`;
	return new Response(text, { status: ok ? 200 : 503, headers: { 'content-type': 'text/plain; charset=utf-8' } });
};
