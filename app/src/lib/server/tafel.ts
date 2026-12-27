/**
 * Der Weg zur Tafel.
 *
 * Geschrieben wird nur über Home Assistant (Integration `fluepdot`),
 * damit Ruhezeit, Vorrang und die Rückkehr zum normalen Programm gelten.
 * Direkt von der Tafel wird nur gelesen (Live-Bild).
 *
 * Die Aktionen der Integration melden nicht, ob geschrieben wurde. Deshalb
 * liest `aufrufen()` `HA_INHALT_SENSOR` vorher und nachher und schließt
 * daraus, was passiert ist (`ausgang()`). Dabei gilt (fluepdot 1.2.2):
 *
 * - Antwortet die Tafel nicht, ist der Sensor `unavailable` und hat keine
 *   Attribute, also auch keine Zähler.
 * - Verdrängt etwas Wichtigeres die Nachricht oder ist die Anzeige aus,
 *   zählt die Integration das, schreibt den Sensor aber nicht neu. Zu
 *   erkennen ist es nur daran, was gerade läuft.
 */
import { DATUM_SCHRIFT, HA_INHALT_SENSOR, HA_TOKEN, HA_URL, SCHEIN_RUHE, SCHEIN_TAFEL, TAFEL_URL } from '$app/env/private';
import { H, W, leere_zeilen, setzen, zu_zeilen, type Entwurf } from '#lib/tafel/raster';
import type { Art } from './verlauf';

/** Lesen: Tafel und Sensor antworten sonst in Millisekunden. */
const LESEN_MS = 5000;
/**
 * Schreiben: Die Integration wartet je Anfrage bis zu 8 s auf die Tafel, beim
 * Datum sind es drei, und die Tafel braucht zum Umklappen selbst ein paar
 * Sekunden. Nach 5 s hieß es sonst „Home Assistant antwortet nicht“, während
 * die Tafel schon klapperte.
 */
const SCHREIBEN_MS = 30_000;
const INHALT = HA_INHALT_SENSOR;

export type Ergebnis = 'gezeigt' | 'ruhezeit' | 'vorrang' | 'aus' | 'tafel_weg' | 'nicht_geschrieben' | 'ha_weg' | 'abgeloest';

export class TafelFehler extends Error {
	constructor(
		readonly status: number,
		readonly ergebnis: Ergebnis,
		text: string,
		/** HA hat den Aufruf womöglich bekommen, nur die Antwort fehlt. */
		readonly ungewiss = false
	) {
		super(text);
	}
}

export type Inhalt = {
	/** Wann Klap den Sensor gelesen hat. */
	um: number;
	/** Falsch, solange die Integration die Tafel nicht erreicht. */
	da: boolean;
	beschreibung: string | null;
	quelle: string | null;
	rang: string | null;
	laeuft_ab: number | null;
	/** Wann zuletzt geschrieben wurde, nach der Uhr von HA. */
	geschrieben: number | null;
	ruhe_aktiv: boolean;
	ruhe_bis: string | null;
	schreibvorgaenge: number;
	unterdrueckt_ruhezeit: number;
	unterdrueckt_vorrang: number;
	fehler: number;
};

type Was = { art: Art; bezeichnung: string; von: string | null; entwurf: Entwurf | null };
/** Was Klap zuletzt geschickt hat: HA kennt bei einem Bild nur „Rohbild“. `geschrieben` ist die Zeit, die HA dafür nennt; aus dem Verlauf wiedergefunden fehlt sie. */
export type Gesendet = Was & { laeuft_ab: number; geschrieben: number | null };
let zuletzt: Gesendet | null = null;

/** Nach einem Neustart: Die Nachricht läuft weiter, der Verlauf weiß noch, welche (`aktionen.ts`). */
export function zuletzt_setzen(g: Gesendet | null) {
	zuletzt = g;
}

const mit_frist = (url: string, ms: number, init: RequestInit = {}) => fetch(url, { ...init, signal: AbortSignal.timeout(ms) });

/* ------------------------------------------------------------------ */
/* Lesen                                                               */
/* ------------------------------------------------------------------ */

let puffer: { um: number; zeilen: string[] | null } = { um: 0, zeilen: null };
let liest: Promise<string[] | null> | null = null;

async function holen(): Promise<string[] | null> {
	let zeilen: string[] | null = null;
	try {
		const r = await mit_frist(`${TAFEL_URL}/framebuffer`, LESEN_MS);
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

/** Das Bild der Tafel. Kurz gepuffert und nie zweimal zugleich gefragt, der ESP32 hat genug zu tun. */
export async function tafel_lesen(frisch = false): Promise<string[] | null> {
	if (SCHEIN_TAFEL) return schein.zeilen;
	if (!TAFEL_URL) return null;
	if (!frisch && Date.now() - puffer.um < 1500) return puffer.zeilen;
	// Was schon läuft, begann vielleicht vor dem Umklappen.
	if (frisch && liest) await liest;
	return (liest ??= holen().finally(() => (liest = null)));
}

async function ha(pfad: string, koerper?: unknown) {
	if (!HA_URL) throw new TafelFehler(502, 'ha_weg', 'HA_URL ist nicht eingestellt.');
	let r: Response;
	try {
		r = await mit_frist(`${HA_URL}${pfad}`, koerper === undefined ? LESEN_MS : SCHREIBEN_MS, {
			method: koerper === undefined ? 'GET' : 'POST',
			headers: { Authorization: `Bearer ${HA_TOKEN ?? ''}`, 'Content-Type': 'application/json' },
			body: koerper === undefined ? undefined : JSON.stringify(koerper)
		});
	} catch {
		throw new TafelFehler(502, 'ha_weg', 'Home Assistant antwortet nicht. In einer Minute noch einmal versuchen.', koerper !== undefined);
	}
	if (!r.ok) {
		console.error(`[tafel] Home Assistant ${pfad}: HTTP ${r.status}`);
		// 502 bis 504 kommt vom Proxy davor, HA startet dann meist gerade neu.
		if (r.status >= 502 && r.status <= 504) throw new TafelFehler(502, 'ha_weg', 'Home Assistant antwortet nicht. In einer Minute noch einmal versuchen.');
		throw new TafelFehler(502, 'ha_weg', 'Home Assistant hat abgelehnt. Token und Integration fluepdot prüfen.');
	}
	return r.json();
}

const zeit = (w: unknown) => (typeof w === 'string' ? Date.parse(w) || null : null);

async function inhalt_lesen(): Promise<Inhalt> {
	if (SCHEIN_TAFEL) return schein.inhalt();
	const s = (await ha(`/api/states/${INHALT}`)) as { state: string; attributes?: Record<string, unknown> };
	const a = s.attributes ?? {};
	const da = s.state !== 'unavailable' && s.state !== 'unknown';
	const quelle = typeof a.quelle === 'string' ? a.quelle : null;
	return {
		um: Date.now(),
		da,
		// In der Ruhezeit steht dort „Ruhezeit - unterdrueckt: …“, das ist kein Programm.
		beschreibung: da && quelle !== 'quiet' ? s.state : null,
		quelle,
		rang: typeof a.prioritaet === 'string' ? a.prioritaet : null,
		laeuft_ab: zeit(a.laeuft_ab),
		geschrieben: zeit(a.geschrieben),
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
	/** Läuft eine geschickte Nachricht mit Ablaufzeit? `wichtig`: Klap kann sie nicht ablösen. `nr`: wann HA sie schrieb, daran erkennt man sie wieder. */
	nachricht: { bezeichnung: string | null; von: string | null; laeuft_ab: number; wichtig: boolean; nr: number | null } | null;
	beschreibung: string | null;
	ruhe: { aktiv: boolean; bis: string | null } | null;
	jetzt: number;
};

const wichtig = (rang: string | null) => rang === 'high' || rang === 'alarm';
const laeuft = (i: Inhalt) => i.laeuft_ab !== null && i.laeuft_ab > Date.now() && i.quelle !== 'rotation';
/** Ist das, was läuft, die letzte Nachricht aus Klap? */
function unsere(i: Inhalt): Gesendet | null {
	if (!zuletzt || !laeuft(i) || (i.quelle !== 'service' && i.quelle !== 'quiet')) return null;
	const dieselbe = i.geschrieben !== null && zuletzt.geschrieben !== null ? i.geschrieben === zuletzt.geschrieben : Math.abs(i.laeuft_ab! - zuletzt.laeuft_ab) < 6000;
	return dieselbe ? zuletzt : null;
}

export async function zustand_lesen(): Promise<Zustand> {
	const [zeilen, inhalt] = await Promise.all([tafel_lesen(), inhalt_lesen().catch(() => null)]);
	const u = inhalt && unsere(inhalt);
	return {
		zeilen,
		ha_ok: inhalt !== null,
		nachricht: inhalt && laeuft(inhalt) ? { bezeichnung: u?.bezeichnung ?? null, von: u?.von ?? null, laeuft_ab: inhalt.laeuft_ab!, wichtig: wichtig(inhalt.rang), nr: inhalt.geschrieben } : null,
		beschreibung: inhalt?.beschreibung ?? null,
		ruhe: inhalt ? { aktiv: inhalt.ruhe_aktiv, bis: inhalt.ruhe_bis } : null,
		jetzt: Date.now()
	};
}

/* ------------------------------------------------------------------ */
/* Schreiben                                                           */
/* ------------------------------------------------------------------ */

/**
 * Was ist aus dem Aufruf geworden? Rein, für die Tests. `sekunden` erkennt die
 * eigene Nachricht wieder: Hat im selben Moment etwas anderes geschrieben,
 * sind die Zähler auch gestiegen.
 */
export function ausgang(vorher: Inhalt, nachher: Inhalt, sekunden: number, jetzt = Date.now()): Ergebnis {
	if (!nachher.da) return 'tafel_weg';
	const dauer = nachher.laeuft_ab !== null && nachher.geschrieben !== null ? (nachher.laeuft_ab - nachher.geschrieben) / 1000 : null;
	// Nach „Beenden“ (eine Sekunde) hat das normale Programm vielleicht schon übernommen.
	const passt = sekunden < 5 || (dauer !== null && Math.abs(dauer - sekunden) < 2);
	if (vorher.da) {
		const neu = nachher.schreibvorgaenge > vorher.schreibvorgaenge || (nachher.geschrieben !== null && nachher.geschrieben !== vorher.geschrieben);
		if (neu && (passt || dauer === null)) return 'gezeigt';
	} else {
		// Der Sensor war vorher blind, seine Zähler sagen nichts. In der Ruhezeit schreibt die Integration nie, sonst zählt, ob seitdem etwas mit unserer Dauer kam.
		if (nachher.ruhe_aktiv) return 'ruhezeit';
		if (passt && nachher.geschrieben !== null && nachher.geschrieben > vorher.um - 5000) return 'gezeigt';
	}
	if (nachher.ruhe_aktiv || (vorher.da && nachher.unterdrueckt_ruhezeit > vorher.unterdrueckt_ruhezeit)) return 'ruhezeit';
	if (vorher.da && nachher.fehler > vorher.fehler) return 'tafel_weg';
	if (nachher.quelle === 'off') return 'aus';
	if (vorher.da && nachher.unterdrueckt_vorrang > vorher.unterdrueckt_vorrang) return 'vorrang';
	if (nachher.laeuft_ab !== null && nachher.laeuft_ab > jetzt && wichtig(nachher.rang)) return 'vorrang';
	return 'nicht_geschrieben';
}

function fehler(e: Ergebnis, bis: string | null) {
	switch (e) {
		case 'ruhezeit':
			return new TafelFehler(409, e, `Ruhezeit${bis ? ` bis ${bis}` : ''}. Die Tafel schreibt jetzt nicht.`);
		case 'vorrang':
			return new TafelFehler(409, e, 'Gerade läuft etwas Wichtigeres. Danach noch einmal senden.');
		case 'aus':
			return new TafelFehler(409, e, 'Die Anzeige ist in Home Assistant ausgeschaltet.');
		case 'tafel_weg':
			return new TafelFehler(502, e, 'Die Tafel ist nicht erreichbar. Hat sie Strom und WLAN?');
		default:
			return new TafelFehler(502, 'nicht_geschrieben', 'Die Tafel hat nichts Neues angezeigt. Bitte noch einmal senden.');
	}
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Kam auf den Aufruf keine Antwort, ist er vielleicht trotzdem angekommen: ein paar Sekunden lang nachsehen. */
async function nachsehen(vorher: Inhalt, sekunden: number, fehlt: TafelFehler): Promise<Inhalt> {
	for (let mal = 1; ; mal++) {
		const nachher = await inhalt_lesen();
		if (ausgang(vorher, nachher, sekunden) !== 'nicht_geschrieben') return nachher;
		if (mal === 4) throw fehlt;
		await pause(1000);
	}
}

/** „Beenden“ und „Rückgängig“ meinen, was dastand. Hat inzwischen jemand anderes etwas geschickt, bleibt es stehen. */
export async function laeuft_noch(nr: number): Promise<void> {
	const i = await inhalt_lesen();
	// Ist sie gerade weg, sagt das gleich der Aufruf selbst.
	if (!i.da) return;
	if (!laeuft(i) || i.geschrieben !== nr) throw new TafelFehler(409, 'abgeloest', 'Die Tafel zeigt inzwischen etwas anderes.');
}

/** Einer nach dem anderen: Zwei zugleich hielten sonst den Zähler des anderen für ihren. */
let kette: Promise<unknown> = Promise.resolve();
function nacheinander<T>(tun: () => Promise<T>): Promise<T> {
	const lauf = kette.then(tun);
	kette = lauf.catch(() => undefined);
	return lauf;
}

/** `davor` und `danach` laufen, solange kein anderer schreibt. So steht im Verlauf oben, was auf der Tafel steht, und „Tafel leeren“ merkt sich, was es wirklich wegnimmt. */
function aufrufen<T>(dienst: 'draw' | 'send_text', daten: Record<string, unknown>, sekunden: number, was: Was, danach: () => Promise<T>, davor?: () => Promise<unknown>): Promise<T> {
	return nacheinander(async () => {
		await davor?.();
		let geschrieben: number | null = null;
		if (SCHEIN_TAFEL) schein.zeigen(daten, sekunden);
		else {
			const vorher = await inhalt_lesen();
			if (vorher.ruhe_aktiv) throw fehler('ruhezeit', vorher.ruhe_bis);
			// HA weiß schon, dass die Tafel weg ist. Selbst kurz nachsehen, statt acht Sekunden auf dasselbe zu warten.
			if (!vorher.da && TAFEL_URL && !(await tafel_lesen(true))) throw fehler('tafel_weg', null);
			let nachher: Inhalt;
			try {
				await ha(`/api/services/fluepdot/${dienst}`, daten);
				nachher = await inhalt_lesen();
			} catch (f) {
				if (!(f instanceof TafelFehler) || !f.ungewiss) throw f;
				nachher = await nachsehen(vorher, sekunden, f);
			}
			const e = ausgang(vorher, nachher, sekunden);
			if (e !== 'gezeigt') throw fehler(e, nachher.ruhe_bis);
			geschrieben = nachher.geschrieben;
		}
		zuletzt = { ...was, laeuft_ab: Date.now() + sekunden * 1000, geschrieben };
		puffer.um = 0;
		return danach();
	});
}

export function bild_zeigen<T>(zeilen: string[], sekunden: number, was: Was, danach: () => Promise<T>, davor?: () => Promise<unknown>) {
	return aufrufen('draw', { framebuffer: zeilen.join('\n') + '\n', duration: sekunden }, sekunden, was, danach, davor);
}

/** Das Datum in der Geräteschrift, gleiches Format wie das Datum der Integration. */
export function datum_text(d = new Date()) {
	const teile = Object.fromEntries(
		new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', weekday: 'short', day: 'numeric', month: 'long' }).formatToParts(d).map((p) => [p.type, p.value])
	);
	return `${teile.weekday.replace('.', '')}, ${teile.day}. ${teile.month}`;
}

export function datum_zeigen<T>(sekunden: number, was: Was, danach: () => Promise<T>) {
	return aufrufen('send_text', { text: datum_text(), font: DATUM_SCHRIFT, mode: 'device', duration: sekunden }, sekunden, was, danach);
}

/** Laufende Nachricht beenden: ein leeres Bild für eine Sekunde, danach übernimmt die Integration. */
export function beenden<T>(von: string | null, danach: () => Promise<T>, davor?: () => Promise<unknown>) {
	return aufrufen(
		'draw',
		{ framebuffer: leere_zeilen().join('\n') + '\n', duration: 1 },
		1,
		{ art: 'leer', bezeichnung: 'Leer', von, entwurf: null },
		() => {
			zuletzt = null;
			return danach();
		},
		davor
	);
}

/**
 * Was gerade läuft, samt Bild, zum Wiederherstellen nach „Tafel leeren“. Gefragt
 * wird HA, nicht das eigene Gedächtnis: Die letzte Nachricht aus Klap ist
 * vielleicht längst abgelöst.
 */
export async function laufende_nachricht(): Promise<(Omit<Was, 'von'> & { laeuft_ab: number; zeilen: string[] }) | null> {
	const i = await inhalt_lesen().catch(() => null);
	if (!i || !laeuft(i)) return null;
	const zeilen = await tafel_lesen(true);
	if (!zeilen?.some((z) => z.includes('X'))) return null;
	const u = unsere(i);
	return { art: u?.art ?? 'zeichnung', bezeichnung: u?.bezeichnung ?? i.beschreibung ?? 'Nachricht', entwurf: u?.entwurf ?? null, laeuft_ab: i.laeuft_ab!, zeilen };
}

/** Steht noch da, was zuletzt aus Klap kam? */
export const noch_dieselbe = (g: Gesendet | null) => g !== null && zuletzt === g;
export const zuletzt_gesendet = () => zuletzt;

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
		this.zeilen ??= schein_datum(datum_text());
		return {
			um: Date.now(),
			da: true,
			beschreibung: this.laeuft_ab ? 'Rohbild' : `Datum: ${datum_text()}`,
			quelle: this.laeuft_ab ? 'service' : 'rotation',
			rang: this.laeuft_ab ? 'normal' : 'background',
			laeuft_ab: this.laeuft_ab,
			geschrieben: null,
			ruhe_aktiv: SCHEIN_RUHE,
			ruhe_bis: '06:30',
			schreibvorgaenge: this.schreibvorgaenge,
			unterdrueckt_ruhezeit: 0,
			unterdrueckt_vorrang: 0,
			fehler: 0
		};
	},
	zeigen(daten: Record<string, unknown>, sekunden: number) {
		if (SCHEIN_RUHE) throw fehler('ruhezeit', '06:30');
		if (typeof daten.framebuffer === 'string') this.zeilen = daten.framebuffer.split('\n').slice(0, H);
		else this.zeilen = schein_datum(String(daten.text ?? ''));
		this.schreibvorgaenge += 1;
		this.laeuft_ab = Date.now() + sekunden * 1000;
	}
};

/** Im Schein-Betrieb steht das Datum in der 5×7-Schrift statt der Geräteschrift. */
function schein_datum(text: string) {
	return zu_zeilen(setzen({ zeile1: text, zeile2: '', ausrichtung: 'mitte', symbol: null }).raster);
}
