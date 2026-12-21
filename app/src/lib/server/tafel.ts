/**
 * Der Weg zur Tafel.
 *
 * Geschrieben wird nur über Home Assistant (Integration `fluepdot`),
 * damit Ruhezeit, Vorrang und die Rückkehr zum normalen Programm gelten.
 * Direkt von der Tafel wird nur gelesen (Live-Bild).
 *
 * Die Aktionen der Integration melden nicht, ob geschrieben wurde. Deshalb
 * liest `zeigen()` vor und nach dem Aufruf die Zähler in
 * `HA_INHALT_SENSOR` und sagt danach, was passiert ist.
 */
import { DATUM_SCHRIFT, HA_INHALT_SENSOR, HA_TOKEN, HA_URL, SCHEIN_RUHE, SCHEIN_TAFEL, TAFEL_URL } from '$app/env/private';
import { H, W, leere_zeilen, setzen, zu_zeilen } from '#lib/tafel/raster';

const ZEIT_MS = 5000;
const INHALT = HA_INHALT_SENSOR;

export type Ergebnis = 'gezeigt' | 'ruhezeit' | 'vorrang' | 'tafel_weg' | 'nicht_geschrieben' | 'ha_weg';

export class TafelFehler extends Error {
	constructor(
		readonly status: number,
		readonly ergebnis: Ergebnis,
		text: string
	) {
		super(text);
	}
}

type Inhalt = {
	beschreibung: string;
	quelle: string | null;
	laeuft_ab: number | null;
	ruhe_aktiv: boolean;
	ruhe_bis: string | null;
	schreibvorgaenge: number;
	unterdrueckt_ruhezeit: number;
	unterdrueckt_vorrang: number;
	fehler: number;
};

/** Was Klap zuletzt geschickt hat: HA kennt bei einem Bild nur „Rohbild“. */
type Gesendet = { bezeichnung: string; von: string | null; laeuft_ab: number };
let zuletzt: Gesendet | null = null;

async function mit_frist(url: string, init: RequestInit = {}) {
	return fetch(url, { ...init, signal: AbortSignal.timeout(ZEIT_MS) });
}

/* ------------------------------------------------------------------ */
/* Lesen                                                               */
/* ------------------------------------------------------------------ */

let puffer: { um: number; zeilen: string[] | null } = { um: 0, zeilen: null };

/** Das Bild der Tafel, kurz gepuffert, damit mehrere Geräte den ESP32 nicht im Takt fragen. */
export async function tafel_lesen(frisch = false): Promise<string[] | null> {
	if (SCHEIN_TAFEL) return schein.zeilen;
	if (!TAFEL_URL) return null;
	if (!frisch && Date.now() - puffer.um < 1500) return puffer.zeilen;
	let zeilen: string[] | null = null;
	try {
		const r = await mit_frist(`${TAFEL_URL}/framebuffer`);
		if (r.ok) {
			const z = (await r.text()).split('\n').filter((l) => l.length > 0);
			if (z.length === H) zeilen = z.map((l) => l.slice(0, W).padEnd(W, ' ').replace(/[^X]/g, ' '));
		}
	} catch {
		zeilen = null;
	}
	puffer = { um: Date.now(), zeilen };
	return zeilen;
}

async function ha(pfad: string, koerper?: unknown) {
	if (!HA_URL) throw new TafelFehler(502, 'ha_weg', 'HA_URL ist nicht eingestellt.');
	let r: Response;
	try {
		r = await mit_frist(`${HA_URL}${pfad}`, {
			method: koerper === undefined ? 'GET' : 'POST',
			headers: { Authorization: `Bearer ${HA_TOKEN ?? ''}`, 'Content-Type': 'application/json' },
			body: koerper === undefined ? undefined : JSON.stringify(koerper)
		});
	} catch {
		throw new TafelFehler(502, 'ha_weg', 'Home Assistant antwortet nicht. In einer Minute noch einmal versuchen.');
	}
	if (!r.ok) {
		console.error(`[tafel] Home Assistant ${pfad}: HTTP ${r.status}`);
		throw new TafelFehler(502, 'ha_weg', 'Home Assistant hat abgelehnt. Token und Integration fluepdot prüfen.');
	}
	return r.json();
}

async function inhalt_lesen(): Promise<Inhalt> {
	if (SCHEIN_TAFEL) return schein.inhalt();
	const s = (await ha(`/api/states/${INHALT}`)) as { state: string; attributes?: Record<string, unknown> };
	const a = s.attributes ?? {};
	return {
		beschreibung: s.state,
		quelle: typeof a.quelle === 'string' ? a.quelle : null,
		laeuft_ab: typeof a.laeuft_ab === 'string' ? Date.parse(a.laeuft_ab) || null : null,
		ruhe_aktiv: a.ruhezeit_aktiv === true,
		ruhe_bis: typeof a.ruhezeit_bis === 'string' ? a.ruhezeit_bis.slice(0, 5) : null,
		schreibvorgaenge: Number(a.schreibvorgaenge ?? 0),
		unterdrueckt_ruhezeit: Number(a.unterdrueckt_ruhezeit ?? 0),
		unterdrueckt_vorrang: Number(a.unterdrueckt_prioritaet ?? 0),
		fehler: Number(a.fehler ?? 0)
	};
}

export type Zustand = {
	zeilen: string[] | null;
	ha_ok: boolean;
	/** Läuft eine von Hand geschickte Nachricht mit Ablaufzeit? */
	nachricht: { bezeichnung: string | null; von: string | null; laeuft_ab: number } | null;
	beschreibung: string | null;
	ruhe: { aktiv: boolean; bis: string | null } | null;
	jetzt: number;
};

export async function zustand_lesen(): Promise<Zustand> {
	const [zeilen, inhalt] = await Promise.all([tafel_lesen(), inhalt_lesen().catch(() => null)]);
	const ab = inhalt?.laeuft_ab ?? null;
	const laeuft = !!(inhalt && ab && ab > Date.now() && inhalt.quelle !== 'rotation');
	const unsere = laeuft && zuletzt && inhalt?.quelle === 'service' && Math.abs(ab! - zuletzt.laeuft_ab) < 15000;
	return {
		zeilen,
		ha_ok: inhalt !== null,
		nachricht: laeuft ? { bezeichnung: unsere ? zuletzt!.bezeichnung : null, von: unsere ? zuletzt!.von : null, laeuft_ab: ab! } : null,
		beschreibung: inhalt?.beschreibung ?? null,
		ruhe: inhalt ? { aktiv: inhalt.ruhe_aktiv, bis: inhalt.ruhe_bis } : null,
		jetzt: Date.now()
	};
}

/* ------------------------------------------------------------------ */
/* Schreiben                                                           */
/* ------------------------------------------------------------------ */

async function aufrufen(dienst: 'draw' | 'send_text', daten: Record<string, unknown>, bezeichnung: string, sekunden: number, von: string | null) {
	if (SCHEIN_TAFEL) return schein.zeigen(daten, bezeichnung, sekunden, von);
	const vorher = await inhalt_lesen();
	if (vorher.ruhe_aktiv) throw new TafelFehler(409, 'ruhezeit', `Ruhezeit bis ${vorher.ruhe_bis}. Die Tafel schreibt jetzt nicht.`);
	await ha(`/api/services/fluepdot/${dienst}`, daten);
	const nachher = await inhalt_lesen();
	if (nachher.schreibvorgaenge > vorher.schreibvorgaenge) {
		zuletzt = { bezeichnung, von, laeuft_ab: Date.now() + sekunden * 1000 };
		puffer.um = 0;
		return;
	}
	if (nachher.unterdrueckt_ruhezeit > vorher.unterdrueckt_ruhezeit)
		throw new TafelFehler(409, 'ruhezeit', `Ruhezeit bis ${nachher.ruhe_bis}. Die Tafel schreibt jetzt nicht.`);
	if (nachher.fehler > vorher.fehler) throw new TafelFehler(502, 'tafel_weg', 'Die Tafel ist nicht erreichbar. Hat sie Strom und WLAN?');
	if (nachher.unterdrueckt_vorrang > vorher.unterdrueckt_vorrang)
		throw new TafelFehler(
			409,
			'vorrang',
			'Gerade läuft eine wichtigere Meldung, oder die Anzeige ist in Home Assistant ausgeschaltet.'
		);
	throw new TafelFehler(502, 'nicht_geschrieben', 'Die Tafel hat nichts Neues angezeigt. Bitte noch einmal senden.');
}

export function bild_zeigen(zeilen: string[], sekunden: number, bezeichnung: string, von: string | null) {
	return aufrufen('draw', { framebuffer: zeilen.join('\n') + '\n', duration: sekunden }, bezeichnung, sekunden, von);
}

/** Das Datum in der Geräteschrift, gleiches Format wie das Datum der Integration. */
export async function datum_zeigen(sekunden: number, von: string | null) {
	const teile = Object.fromEntries(
		new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', weekday: 'short', day: 'numeric', month: 'long' })
			.formatToParts(new Date())
			.map((p) => [p.type, p.value])
	);
	const text = `${teile.weekday.replace('.', '')}, ${teile.day}. ${teile.month}`;
	await aufrufen('send_text', { text, font: DATUM_SCHRIFT, mode: 'device', duration: sekunden }, text, sekunden, von);
	return text;
}

/** Laufende Nachricht beenden: ein leeres Bild für eine Sekunde, danach übernimmt die Integration. */
export async function beenden(von: string | null) {
	await aufrufen('draw', { framebuffer: leere_zeilen().join('\n') + '\n', duration: 1 }, 'Leer', 1, von);
	zuletzt = null;
}

/** Was gerade läuft, zum Wiederherstellen nach „Tafel leeren“. */
export function laufende_nachricht() {
	return zuletzt && zuletzt.laeuft_ab > Date.now() ? { ...zuletzt } : null;
}

/* ------------------------------------------------------------------ */
/* Schein-Betrieb (lokal, ohne Tafel und HA)                           */
/* ------------------------------------------------------------------ */

const schein = {
	zeilen: null as string[] | null,
	schreibvorgaenge: 0,
	laeuft_ab: null as number | null,
	inhalt(): Inhalt {
		if (this.laeuft_ab && this.laeuft_ab < Date.now()) {
			this.laeuft_ab = null;
			this.zeilen = null;
		}
		// Normalbetrieb: das Datum, wie die Rotation der Integration.
		this.zeilen ??= schein_datum('So, 20. Dez');
		return {
			beschreibung: this.laeuft_ab ? 'Rohbild' : 'Datum: So, 20. Dezember',
			quelle: this.laeuft_ab ? 'service' : 'rotation',
			laeuft_ab: this.laeuft_ab,
			ruhe_aktiv: SCHEIN_RUHE,
			ruhe_bis: '06:30',
			schreibvorgaenge: this.schreibvorgaenge,
			unterdrueckt_ruhezeit: 0,
			unterdrueckt_vorrang: 0,
			fehler: 0
		};
	},
	zeigen(daten: Record<string, unknown>, bezeichnung: string, sekunden: number, von: string | null) {
		if (SCHEIN_RUHE) throw new TafelFehler(409, 'ruhezeit', 'Ruhezeit bis 06:30. Die Tafel schreibt jetzt nicht.');
		if (typeof daten.framebuffer === 'string') this.zeilen = daten.framebuffer.split('\n').slice(0, H);
		else this.zeilen = schein_datum(String(daten.text ?? ''));
		this.schreibvorgaenge += 1;
		this.laeuft_ab = Date.now() + sekunden * 1000;
		zuletzt = { bezeichnung, von, laeuft_ab: this.laeuft_ab };
	}
};

/** Im Schein-Betrieb steht das Datum in der 5×7-Schrift statt der Geräteschrift. */
function schein_datum(text: string) {
	return zu_zeilen(setzen({ zeile1: text, zeile2: '', ausrichtung: 'mitte', symbol: null }).raster);
}
