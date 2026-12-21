/**
 * Live-Bild über Server-Sent Events (`/live`), wie in Vink. Solange ein
 * Gerät zuschaut, fragt der Server alle 3 Sekunden Tafel und HA und
 * schickt den Zustand, wenn er sich geändert hat. Schaut niemand zu, ruht
 * die Abfrage. Nach dem Senden schaut er öfter hin, weil die Tafel zwei,
 * drei Sekunden zum Umklappen braucht.
 */
import { zustand_lesen, type Zustand } from './tafel';

type Hoerer = (z: Zustand) => void;
const hoerer = new Set<Hoerer>();
let letzter: Zustand | null = null;
let letzter_schluessel = '';
let takt: ReturnType<typeof setInterval> | undefined;
let laeuft = false;

const schluessel = (z: Zustand) => JSON.stringify({ ...z, jetzt: 0 });

async function fragen() {
	if (laeuft) return;
	laeuft = true;
	try {
		const z = await zustand_lesen();
		letzter = z;
		const s = schluessel(z);
		if (s !== letzter_schluessel) {
			letzter_schluessel = s;
			for (const h of hoerer) h(z);
		}
	} catch (e) {
		console.error('[live] Zustand nicht lesbar:', (e as Error).message);
	} finally {
		laeuft = false;
	}
}

export function anmelden(h: Hoerer): () => void {
	hoerer.add(h);
	if (letzter) h(letzter);
	void fragen();
	takt ??= setInterval(() => void fragen(), 3000);
	return () => {
		hoerer.delete(h);
		if (hoerer.size === 0 && takt) {
			clearInterval(takt);
			takt = undefined;
		}
	};
}

/** Nach dem Senden: gleich und noch zweimal nachsehen. */
export function anstossen() {
	for (const ms of [300, 1500, 3500]) setTimeout(() => void fragen(), ms);
}
