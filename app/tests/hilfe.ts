/**
 * Eine Tafel und ein Home Assistant mit der Integration fluepdot, nachgebaut
 * nach deren `controller.py` 1.2.2. Worauf es ankommt:
 *
 * - Zähler und Quelle stehen erst im Sensor, wenn die Integration ihn neu
 *   schreibt. Verdrängt etwas Wichtigeres eine Nachricht, tut sie das nicht.
 * - Ohne Tafel ist der Sensor `unavailable` und hat keine Attribute.
 */
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { H, W, setzen, zu_zeilen } from '../src/lib/tafel/raster';
import { adressen_setzen } from './umgebung';

export const zeilen = (text: string) => zu_zeilen(setzen({ zeile1: text, zeile2: '', ausrichtung: 'mitte', symbol: null }).raster);
/** Die echte Uhr, auch wenn ein Test sie stellt: Tafel und HA laufen weiter. */
const spaeter = globalThis.setTimeout;
export const warte = (ms: number) => new Promise((r) => spaeter(r, ms));
/** Bis es so weit ist, statt eine feste Zeit: Auf einem vollen Rechner dauert alles länger. */
export async function bis(was: () => unknown) {
	for (let i = 0; i < 800; i++) {
		if (await was()) return;
		await warte(5);
	}
	throw new Error('Das kam in vier Sekunden nicht.');
}

const LEER = `${' '.repeat(W)}\n`.repeat(H);
const RANG: Record<string, number> = { background: 0, normal: 10, high: 20, alarm: 30 };
type Attribute = Record<string, unknown>;

export async function welt() {
	const tafel = { an: true, bild: LEER, geschrieben: 0, gelesen: 0, liest_ms: 0, zugleich: 0, hoechstens: 0 };
	const ha = {
		/** `verschluckt`: führt aus, aber die Antwort geht verloren. */
		art: 'gut' as 'gut' | 'weg' | 'verschluckt',
		ruhe: false,
		anzeige: true,
		dauert_ms: 0,
		aufrufe: [] as string[],
		/** Rang der nächsten Aufrufe, als käme etwas Wichtiges dazwischen. */
		raenge: [] as string[],
		jetzt: { was: 'Datum', quelle: 'rotation', rang: 'background', ab: null as number | null, um: Date.now() },
		zaehler: { schreibvorgaenge: 1, unterdrueckt_ruhezeit: 0, unterdrueckt_prioritaet: 0, fehler: 0 }
	};
	let da = true;
	let sensor: { state: string; attributes: Attribute };
	function melden() {
		const { was, quelle, rang, ab, um } = ha.jetzt;
		const iso = (t: number | null) => (t === null ? null : new Date(t).toISOString());
		sensor = da
			? { state: was, attributes: { quelle, prioritaet: rang, laeuft_ab: iso(ab), geschrieben: iso(um), ruhezeit_aktiv: ha.ruhe, ruhezeit_bis: '06:30:00', ...ha.zaehler } }
			: { state: 'unavailable', attributes: { friendly_name: 'Flipdot Inhalt' } };
	}
	melden();

	async function schreiben(bild: string, was: string, dauer: number | undefined, rang: string) {
		if (!ha.anzeige) return void ha.zaehler.unterdrueckt_prioritaet++;
		if (ha.ruhe) {
			// Beim nächsten Abruf merkt sie auch, dass die Tafel wieder da ist.
			da = tafel.an;
			ha.zaehler.unterdrueckt_ruhezeit++;
			Object.assign(ha.jetzt, { quelle: 'quiet', was: `Ruhezeit - unterdrueckt: ${was}` });
			return melden();
		}
		if (ha.jetzt.ab !== null && ha.jetzt.ab > Date.now() && RANG[rang] < RANG[ha.jetzt.rang]) return void ha.zaehler.unterdrueckt_prioritaet++;
		da = tafel.an;
		if (!da) {
			ha.zaehler.fehler++;
			return melden();
		}
		tafel.bild = bild;
		tafel.geschrieben++;
		ha.zaehler.schreibvorgaenge++;
		// Zwei Nachrichten in derselben Millisekunde gibt es in echt nicht.
		const um = Math.max(Date.now(), ha.jetzt.um + 1);
		ha.jetzt = { was, quelle: 'service', rang, um, ab: dauer ? um + dauer * 1000 : null };
		melden();
	}

	const server = http.createServer(async (q, r) => {
		let k = '';
		for await (const c of q) k += c;
		const url = q.url ?? '';
		if (url === '/tafel/framebuffer') {
			if (!tafel.an) return void q.socket.destroy();
			tafel.gelesen++;
			tafel.hoechstens = Math.max(tafel.hoechstens, ++tafel.zugleich);
			const bild = tafel.bild;
			await warte(tafel.liest_ms);
			tafel.zugleich--;
			return void r.end(bild);
		}
		if (ha.art === 'weg') return void q.socket.destroy();
		const json = (o: unknown) => r.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(o));
		if (url.startsWith('/ha/api/states/')) return void json(sensor);
		const d = JSON.parse(k);
		ha.aufrufe.push(url.split('/').at(-1)!);
		await warte(ha.dauert_ms);
		await schreiben(d.framebuffer ?? zeilen(d.text).join('\n') + '\n', d.framebuffer ? 'Rohbild' : d.text, d.duration, ha.raenge.shift() ?? 'normal');
		if (ha.art === 'verschluckt') return void q.socket.destroy();
		json([]);
	});
	await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
	const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	adressen_setzen(`${url}/ha`, `${url}/tafel`);
	return {
		tafel,
		ha,
		melden,
		/** Eine Automation in HA schreibt etwas. */
		automation: (text: string, dauer: number, rang = 'normal') => schreiben(zeilen(text).join('\n') + '\n', text, dauer, rang),
		/** Die Zeit ist um, HA zeigt wieder das Datum. Dabei merkt es auch, ob die Tafel da ist. */
		programm() {
			da = tafel.an;
			ha.jetzt = { was: 'Datum', quelle: 'rotation', rang: 'background', ab: null, um: Date.now() };
			tafel.bild = zeilen('Do, 24. Dezember').join('\n') + '\n';
			melden();
		},
		zeigt: (text: string) => tafel.bild === zeilen(text).join('\n') + '\n',
		zu: () => {
			server.closeAllConnections();
			server.close();
		}
	};
}
export type Welt = Awaited<ReturnType<typeof welt>>;
