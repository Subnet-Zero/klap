/**
 * Zahlen jede Minute als Prometheus-Text per POST an `METRIK_URL`
 * (z. B. VictoriaMetrics oder vmagent).
 *
 *   klap_tafel_erreichbar     1/0  – liefert die Tafel ihr Bild?
 *   klap_ha_erreichbar        1/0  – antwortet Home Assistant?
 *   klap_nachricht_laeuft     1/0  – läuft eine Nachricht von Hand?
 *   klap_nachrichten_total{art,ergebnis}  Zähler seit dem Start
 * */
import { METRIK_URL } from '$app/env/private';
import { zustand_lesen } from './tafel';

const zaehler = new Map<string, number>();

export function zaehlen(art: string, ergebnis: string) {
	const k = `art="${art}",ergebnis="${ergebnis}"`;
	zaehler.set(k, (zaehler.get(k) ?? 0) + 1);
}

export async function text(): Promise<string> {
	const z = await zustand_lesen();
	const zeilen = [
		`klap_tafel_erreichbar ${z.zeilen ? 1 : 0}`,
		`klap_ha_erreichbar ${z.ha_ok ? 1 : 0}`,
		`klap_nachricht_laeuft ${z.nachricht ? 1 : 0}`,
		...[...zaehler].map(([k, v]) => `klap_nachrichten_total{${k}} ${v}`)
	];
	return zeilen.join('\n') + '\n';
}

export function metriken_starten() {
	if (!METRIK_URL) return;
	const schicken = async () => {
		try {
			const r = await fetch(METRIK_URL!, { method: 'POST', body: await text(), signal: AbortSignal.timeout(8000) });
			if (!r.ok) console.warn(`[metriken] ${METRIK_URL} antwortet mit HTTP ${r.status}.`);
		} catch (e) {
			console.warn('[metriken] nicht geschickt:', (e as Error).message);
		}
	};
	setTimeout(schicken, 15_000);
	setInterval(schicken, 60_000);
}
