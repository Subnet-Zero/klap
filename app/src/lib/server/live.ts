/**
 * Live-Bild über Server-Sent Events (`/live`), wie in Vink. Solange ein
 * Gerät zuschaut, fragt der Server alle 3 Sekunden Tafel und HA und
 * schickt den Zustand, wenn er sich geändert hat. Schaut niemand zu, ruht
 * die Abfrage. Nach dem Senden schaut er öfter hin, weil die Tafel zwei,
 * drei Sekunden zum Umklappen braucht.
 */
import { zustand_lesen, type Zustand } from './tafel';

type Hoerer = (z: Zustand) => void;
/** Je Gerät, was es zuletzt bekam. Wer neu dazukommt, bekommt immer etwas. */
const hoerer = new Map<Hoerer, string>();
let letzter: Zustand | null = null;
let takt: ReturnType<typeof setInterval> | undefined;
let laeuft = false;

/** Älter ist er nicht mehr zu gebrauchen: Schaute niemand zu, ist er vielleicht von gestern. */
const FRISCH_MS = 4000;

const schluessel = (z: Zustand) => JSON.stringify({ ...z, jetzt: 0 });

/** `jetzt` immer von eben: Daran stellt die Seite ihre Uhr, und daraus rechnet sie die Restzeit. */
function schicken(h: Hoerer, z: Zustand) {
	const s = schluessel(z);
	if (hoerer.get(h) === s) return;
	hoerer.set(h, s);
	h({ ...z, jetzt: Date.now() });
}

async function fragen() {
	if (laeuft) return;
	laeuft = true;
	try {
		letzter = await zustand_lesen();
		for (const h of [...hoerer.keys()]) schicken(h, letzter);
	} catch (e) {
		console.error('[live] Zustand nicht lesbar:', (e as Error).message);
	} finally {
		laeuft = false;
	}
}

export function anmelden(h: Hoerer): () => void {
	hoerer.set(h, '');
	if (letzter && Date.now() - letzter.jetzt < FRISCH_MS) schicken(h, letzter);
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
	if (hoerer.size) for (const ms of [300, 1500, 3500]) setTimeout(() => void fragen(), ms);
}

/* ---- Offene Leitungen ------------------------------------------------ */

const offen = new Set<() => void>();
export function leitung_offen(schliessen: () => void): () => void {
	offen.add(schliessen);
	return () => void offen.delete(schliessen);
}
/** Beim Beenden: Sonst wartet der Server auf jede offene App, bis Docker ihn abschießt. */
export function alle_schliessen() {
	for (const zu of [...offen]) zu();
}
