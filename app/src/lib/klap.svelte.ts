/**
 * Zustand der App im Browser: das Live-Bild der Tafel, die eigenen
 * Schnelltexte, der Verlauf, der Entwurf und die Aktionen. Ein Ort für
 * alles, weil Tafel-Seite, Blatt „Neue Nachricht“ und Verlauf dieselben
 * Dinge tun.
 *
 * Die Daten holt Klap selbst, statt sie SvelteKit bei jedem Wechsel laden zu
 * lassen. Scheitert dort ein Abruf, ersetzt SvelteKit die ganze Seite durch
 * eine Fehlerseite; hier bleibt stehen, was da war, und die Seite sagt es.
 *
 * Auf dem Server gehört dieses Modul allen Anfragen zugleich. Geschrieben
 * wird es deshalb nur im Browser, gerendert wird dort aus `page.data.stand`.
 */
import { browser } from '$app/env';
import { page } from '$app/state';
import { als_blatt } from './einstellungen';
import { hinweis_zeigen } from './hinweis.svelte';
import { leitung } from './leitung';
import {
	aus_zeilen,
	bezeichnung,
	hat_punkte,
	leeres_raster,
	setzen,
	sind_zeilen,
	zu_zeilen,
	type Ausrichtung,
	type Entwurf,
	type Raster
} from './tafel/raster';

export type Zustand = {
	zeilen: string[] | null;
	ha_ok: boolean;
	/** `nr`: woran der Server sie wiedererkennt. */
	nachricht: { bezeichnung: string | null; von: string | null; laeuft_ab: number; wichtig: boolean; nr: number | null } | null;
	beschreibung: string | null;
	ruhe: { aktiv: boolean; bis: string | null } | null;
	jetzt: number;
};

export type Schnelltext = { id: string; bezeichnung: string; zeilen: string[]; entwurf: Entwurf | null };

/** Antwort von `/api/stand`. */
export type Stand = { schnelltexte: Schnelltext[]; zustand: Zustand | null; verlauf: number; fassung: string };

export type Eintrag = {
	id: string;
	um: string;
	von: string;
	art: string;
	bezeichnung: string;
	zeilen: string[] | null;
	sekunden: number;
	ergebnis: string;
	beendet_um?: string;
	entwurf?: Entwurf | null;
};
/** Antwort von `/api/verlauf`. */
export type Verlauf = { eintraege: Eintrag[]; gesamt: number };

export const DAUERN = [
	{ sekunden: 300, text: '5 Min.' },
	{ sekunden: 900, text: '15 Min.' },
	{ sekunden: 3600, text: '1 Std.' }
] as const;

export const klap = $state({
	zustand: null as Zustand | null,
	/** Live-Verbindung steht (SSE). Anfangs gilt, was mit der Seite kam. */
	verbunden: true,
	/** Von wann der Zustand ist, nach der eigenen Uhr. */
	stand_um: 0,
	/** Uhr des Servers minus eigene Uhr, für die Restzeit. */
	versatz: 0,
	schnelltexte: [] as Schnelltext[],
	/** Zahl der Einträge im Verlauf, für die Einstellungen. */
	verlauf_zahl: 0,
	verlauf: null as Verlauf | null,
	dauer: 900,
	beschaeftigt: false,
	/** Fehler der letzten Aktion, für das Blatt. Überall sonst steht er im Hinweis unten. */
	fehler: null as string | null,
	/** Takt für „noch 12 Min.“ und „Heute“. */
	minute: 0
});

const geladen = () => (page.data.stand as Stand | null) ?? null;
/** Was die Tafel zeigt. */
export const zustand = () => (browser ? klap.zustand : (geladen()?.zustand ?? null));
export const schnelltexte = () => (browser ? klap.schnelltexte : (geladen()?.schnelltexte ?? []));
export const verlauf_zahl = () => (browser ? klap.verlauf_zahl : (geladen()?.verlauf ?? 0));

function zustand_setzen(z: Zustand) {
	klap.zustand = z;
	klap.versatz = z.jetzt - Date.now();
	klap.stand_um = Date.now();
}

/** Zählt jede eigene Änderung an den Schnelltexten. Ein Abruf, der davor losging, kennt sie nicht und brächte Gelöschtes zurück. */
let aenderung = 0;
function schnelltexte_setzen(liste: Schnelltext[]) {
	aenderung++;
	klap.schnelltexte = liste;
}

export function stand_uebernehmen(s: Stand, seit = aenderung) {
	if (seit === aenderung) klap.schnelltexte = s.schnelltexte;
	klap.verlauf_zahl = s.verlauf;
	// Steht die Leitung, gilt, was sie bringt: Sie schickt nur Änderungen und berichtigte weder etwas Älteres noch einen einzelnen Aussetzer von HA.
	if (s.zustand && (!klap.zustand || !klap.verbunden)) zustand_setzen(s.zustand);
}

/* ------------------------------------------------------------------ */
/* Entwurf                                                             */
/* ------------------------------------------------------------------ */

export const entwurf = $state({
	art: 'text' as 'text' | 'zeichnung',
	zeile1: '',
	zeile2: '',
	ausrichtung: 'mitte' as Ausrichtung,
	symbol: null as string | null,
	/** Nicht verschachtelt reaktiv: wird bei jeder Änderung ersetzt. */
	zeichnung: leeres_raster() as Raster,
	rueckschritte: [] as Raster[],
	/** Zählt hoch, wenn etwas Fertiges hineinkam. Die Zeichenfläche rollt dann dorthin. */
	geladen: 0,
	/** Seit dem letzten Senden verändert? Dann zeigt die große Tafel am iPad den Entwurf. */
	veraendert: false
});

export function text_entwurf(): Entwurf {
	return { zeile1: entwurf.zeile1, zeile2: entwurf.zeile2, ausrichtung: entwurf.ausrichtung, symbol: entwurf.symbol };
}

/** Was gerade gesendet würde. */
export function aktuell(): { raster: Raster; leer: boolean; zu_lang: boolean; bezeichnung: string } {
	if (entwurf.art === 'zeichnung') {
		return { raster: entwurf.zeichnung, leer: !hat_punkte(entwurf.zeichnung), zu_lang: false, bezeichnung: 'Zeichnung' };
	}
	const e = text_entwurf();
	return { ...setzen(e), bezeichnung: bezeichnung(e) };
}

/** Einen Schnelltext oder Verlaufseintrag zum Weiterbearbeiten in den Entwurf holen. */
export function entwurf_laden(e: Entwurf | null | undefined, zeilen: string[] | null) {
	if (e) {
		entwurf.art = 'text';
		entwurf.zeile1 = e.zeile1;
		entwurf.zeile2 = e.zeile2;
		entwurf.ausrichtung = e.ausrichtung;
		entwurf.symbol = e.symbol;
	} else {
		entwurf.art = 'zeichnung';
		// Was schon gezeichnet war, holt „Widerrufen“ zurück.
		entwurf.rueckschritte = hat_punkte(entwurf.zeichnung) ? [...entwurf.rueckschritte.slice(-39), entwurf.zeichnung] : [];
		entwurf.zeichnung = aus_zeilen(zeilen);
	}
	entwurf.veraendert = true;
	entwurf.geladen++;
	merken();
}

/* ------------------------------------------------------------------ */
/* Merken auf dem Gerät                                                */
/* ------------------------------------------------------------------ */

const ENTWURF = 'klap-entwurf';
/** Älter ist ein angefangener Entwurf nichts mehr wert. */
const ENTWURF_GILT_MS = 12 * 3600_000;

export function merken() {
	try {
		localStorage.setItem('klap', JSON.stringify({ art: entwurf.art, ausrichtung: entwurf.ausrichtung, dauer: klap.dauer }));
	} catch {
		/* Privater Modus: dann eben ohne Merken. */
	}
}

const wer = () => (page.data.benutzer as { sub?: string } | null)?.sub ?? null;

/** Klap lädt gleich neu, weil die Sitzung abgelaufen ist. Danach sagt es, dass der Entwurf noch da ist. */
let neu_anmelden = false;

/** Den angefangenen Entwurf ablegen: bevor iOS die App wegräumt oder sie neu lädt. */
export function entwurf_ablegen() {
	try {
		// Text und Zeichnung: Zu sehen ist nur eins von beiden, angefangen ist vielleicht das andere.
		const leer = setzen(text_entwurf()).leer && !hat_punkte(entwurf.zeichnung);
		if (!entwurf.veraendert || leer) return localStorage.removeItem(ENTWURF);
		localStorage.setItem(ENTWURF, JSON.stringify({ um: Date.now(), wer: wer(), neu_anmelden, ...text_entwurf(), art: entwurf.art, zeichnung: zu_zeilen(entwurf.zeichnung) }));
	} catch {
		/* wie oben */
	}
}

export function entwurf_vergessen() {
	entwurf.veraendert = false;
	try {
		localStorage.removeItem(ENTWURF);
	} catch {
		/* wie oben */
	}
}

/** Was das Gerät sich gemerkt hat. */
function erinnern() {
	try {
		const m = JSON.parse(localStorage.getItem('klap') ?? '{}');
		if (m.art === 'zeichnung' || m.art === 'text') entwurf.art = m.art;
		if (['links', 'mitte', 'rechts'].includes(m.ausrichtung)) entwurf.ausrichtung = m.ausrichtung;
		if (DAUERN.some((d) => d.sekunden === m.dauer)) klap.dauer = m.dauer;

		const e = JSON.parse(localStorage.getItem(ENTWURF) ?? 'null');
		if (!e || e.wer !== wer() || !(Date.now() - e.um < ENTWURF_GILT_MS)) return;
		if (e.art === 'zeichnung' || e.art === 'text') entwurf.art = e.art;
		entwurf.zeile1 = String(e.zeile1 ?? '');
		entwurf.zeile2 = String(e.zeile2 ?? '');
		entwurf.symbol = typeof e.symbol === 'string' ? e.symbol : null;
		if (sind_zeilen(e.zeichnung)) entwurf.zeichnung = aus_zeilen(e.zeichnung);
		entwurf.veraendert = true;
		if (e.neu_anmelden) hinweis_zeigen({ text: 'Dein Entwurf ist noch da.' });
	} catch {
		/* nichts gemerkt */
	}
}

/* ------------------------------------------------------------------ */
/* Server                                                              */
/* ------------------------------------------------------------------ */

const KEINE_VERBINDUNG = 'Keine Verbindung zu Klap.';
/** Die Tafel klappt zwei, drei Sekunden um, und Home Assistant wartet je Anfrage bis zu acht Sekunden auf sie. */
const FRIST_MS = 45_000;
/** Nach so langer Stille nachsehen, ob Klap überhaupt da ist. Ist das VPN aus, stünde sonst eine Dreiviertelminute lang „Sendet …“ da. */
const NACHSEHEN_MS = 4000;
const LADEN_MS = 8000;

const antwortet = () => fetch('/manifest.webmanifest', { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(3000) }).then((r) => r.ok, () => false);

/** Die Sitzung gilt nicht mehr. Neu laden führt zur Anmeldung und wieder hierher. */
function zur_anmeldung() {
	neu_anmelden = true;
	entwurf_ablegen();
	location.reload();
}

/** Etwas ändern. Wirft mit einem Satz, den man zeigen kann. */
async function api<T = Record<string, unknown>>(methode: string, pfad: string, koerper?: unknown): Promise<T> {
	const halt = new AbortController();
	const ende = setTimeout(() => halt.abort(), FRIST_MS);
	const nachsehen = setInterval(() => void antwortet().then((da) => da || halt.abort()), NACHSEHEN_MS);
	let r: Response;
	let daten: { ok?: boolean; fehler?: string; message?: string; ergebnis?: string };
	try {
		r = await fetch(pfad, {
			method: methode,
			headers: koerper === undefined ? undefined : { 'content-type': 'application/json' },
			body: koerper === undefined ? undefined : JSON.stringify(koerper),
			signal: halt.signal
		});
		daten = await r.json().catch((e) => {
			if (halt.signal.aborted) throw e;
			return {};
		});
	} catch {
		// Ist sie unterwegs verloren gegangen, kam die Nachricht vielleicht trotzdem an. Das Live-Bild weiß es.
		throw new Error(halt.signal.aborted ? 'Keine Antwort von Klap. Ob es ankam, zeigt die Tafel.' : KEINE_VERBINDUNG);
	} finally {
		clearTimeout(ende);
		clearInterval(nachsehen);
	}
	if (r.status === 401) {
		zur_anmeldung();
		throw new Error('Anmeldung abgelaufen. Klap lädt neu.');
	}
	// Vom Proxy davor, wenn Klap gerade neu startet.
	if (!daten.fehler && !daten.message && r.status >= 502 && r.status <= 504) throw new Error(KEINE_VERBINDUNG);
	if (!r.ok || daten.ok === false) throw Object.assign(new Error(daten.fehler ?? daten.message ?? 'Das hat nicht geklappt. Bitte noch einmal versuchen.'), { abgeloest: daten.ergebnis === 'abgeloest' });
	return daten as T;
}

/** Etwas lesen. `null`, wenn keine brauchbare Antwort kam. `abruf`: in `load` das `fetch` von SvelteKit. */
export async function holen<T>(pfad: string, abruf: typeof fetch = fetch): Promise<T | null> {
	try {
		const r = await abruf(pfad, { signal: AbortSignal.timeout(LADEN_MS) });
		if (r.status === 401 && browser) zur_anmeldung();
		return r.ok ? ((await r.json()) as T) : null;
	} catch {
		return null;
	}
}

/** Fragt immer nur einmal zugleich. Kam währenddessen etwas Neues, gleich noch einmal. `beginnen` merkt sich, was beim Losgehen galt. */
function lader<T>(pfad: string, beginnen: () => (d: T) => void) {
	let laeuft: Promise<boolean> | null = null;
	let nochmal = false;
	return function laden(): Promise<boolean> {
		if (laeuft) {
			nochmal = true;
			return laeuft;
		}
		return (laeuft = (async () => {
			for (;;) {
				nochmal = false;
				const setzen = beginnen();
				const d = await holen<T>(pfad);
				if (d) setzen(d);
				if (!d || !nochmal) return !!d;
			}
		})().finally(() => (laeuft = null)));
	};
}

export const stand_laden = lader<Stand>('/api/stand', () => {
	const seit = aenderung;
	return (s) => stand_uebernehmen(s, seit);
});
export const verlauf_laden = lader<Verlauf>('/api/verlauf', () => (v) => {
	klap.verlauf = v;
	klap.verlauf_zahl = v.gesamt;
});

/** Herunterziehen: alles, was zu sehen sein kann. */
export async function alles_laden() {
	// Ist sie unbemerkt tot, käme sonst bis zu einer halben Minute lang nichts Neues. Eine neue bringt gleich, was gilt.
	leitung_neu?.();
	const da = await Promise.all([stand_laden(), klap.verlauf || page.url.pathname === '/verlauf' ? verlauf_laden() : true]);
	if (da.includes(false)) hinweis_zeigen({ text: KEINE_VERBINDUNG });
}

let leitung_neu: (() => void) | null = null;

/** Beim Start der App, für alle Bereiche: erinnern, Live-Bild abonnieren, nach der Rückkehr aus dem Hintergrund alles neu. */
export function live_starten() {
	erinnern();
	const { neu, zu } = leitung({
		meldung: (text) => zustand_setzen(JSON.parse(text) as Zustand),
		steht: (ja) => {
			klap.verbunden = ja;
			if (ja) klap.stand_um = Date.now();
		},
		abgemeldet: zur_anmeldung
	});
	leitung_neu = neu;
	const takt = setInterval(() => (klap.minute = Date.now()), 20_000);
	const sichtbar = () => {
		if (document.visibilityState === 'hidden') return entwurf_ablegen();
		klap.minute = Date.now();
		// Am iPad kam vielleicht ein Schnelltext dazu, und im Verlauf etwas, das nie auf der Tafel stand.
		void stand_laden();
		if (page.url.pathname === '/verlauf') void verlauf_laden();
	};
	const weg = () => entwurf_ablegen();
	document.addEventListener('visibilitychange', sichtbar);
	window.addEventListener('pagehide', weg);
	return () => {
		zu();
		leitung_neu = null;
		clearInterval(takt);
		document.removeEventListener('visibilitychange', sichtbar);
		window.removeEventListener('pagehide', weg);
	};
}

export function restzeit(laeuft_ab: number) {
	void klap.minute;
	const ms = laeuft_ab - (Date.now() + klap.versatz);
	const min = Math.max(1, Math.round(ms / 60000));
	return min >= 60 ? 'noch 1 Std.' : `noch ${min} Min.`;
}

export const dauer_text = (s: number) => DAUERN.find((d) => d.sekunden === s)?.text ?? `${Math.round(s / 60)} Min.`;

/* ------------------------------------------------------------------ */
/* Aktionen                                                            */
/* ------------------------------------------------------------------ */

let vorige: Promise<unknown> = Promise.resolve();
/** Die Tafel zeigt inzwischen etwas anderes: Noch einmal versuchen hilft nicht. */
let abgeloest = false;

/** Einen Fehler sagt das offene Blatt, sonst der Hinweis unten: Oben auf der Seite sähe ihn nicht, wer gerade weiter unten auf einen Schnelltext tippt. */
async function versuchen<T>(lauf: Promise<T>): Promise<T | null> {
	klap.fehler = null;
	abgeloest = false;
	try {
		return await lauf;
	} catch (e) {
		klap.fehler = (e as Error).message;
		abgeloest = !!(e as { abgeloest?: boolean }).abgeloest;
		// Quer ist am iPad mini kein Platz für das Blatt, auch wenn es hochkant noch offen war.
		if (!page.state.schreiben || !als_blatt()) hinweis_zeigen({ text: klap.fehler }, 8000);
		return null;
	}
}

/**
 * Etwas an der Tafel: nur eins auf einmal. `warten`: „Rückgängig“ fällt nicht
 * aus, nur weil noch etwas läuft.
 */
async function tun<T>(f: () => Promise<T>, warten = false): Promise<T | null> {
	while (klap.beschaeftigt) {
		if (!warten) return null;
		await vorige;
	}
	klap.beschaeftigt = true;
	const lauf = f();
	vorige = lauf.then(
		() => undefined,
		() => undefined
	);
	try {
		return await versuchen(lauf);
	} finally {
		klap.beschaeftigt = false;
	}
}

/** „Rückgängig“ bleibt stehen, bis es geklappt hat. Sonst wäre nach einem Funkloch weg, was gerade noch da war. */
function mit_rueckweg(text: string, zurueck: () => Promise<unknown>, ms?: number) {
	hinweis_zeigen(
		{
			text,
			rueckgaengig: async () => {
				if (!(await tun(zurueck, true)) && !abgeloest) mit_rueckweg(klap.fehler ?? text, zurueck, 10_000);
			}
		},
		ms
	);
}

/** Den Entwurf senden. Gibt `true` zurück, wenn die Tafel ihn zeigt. */
export async function entwurf_senden(): Promise<boolean> {
	const a = aktuell();
	if (a.leer) return false;
	const sekunden = klap.dauer;
	const abdruck = () => JSON.stringify([entwurf.art, text_entwurf(), zu_zeilen(entwurf.zeichnung)]);
	const gesendet = abdruck();
	const ok = await tun(() =>
		api('POST', '/api/zeigen', {
			art: entwurf.art,
			zeilen: zu_zeilen(a.raster),
			sekunden,
			bezeichnung: a.bezeichnung,
			entwurf: entwurf.art === 'text' ? text_entwurf() : null
		})
	);
	if (!ok) return false;
	// Bis die Tafel umgeklappt ist, schreibt vielleicht schon jemand am Nächsten.
	if (abdruck() === gesendet) entwurf_vergessen();
	hinweis_zeigen({ text: `Auf der Tafel, ${dauer_text(sekunden)}` });
	return true;
}

export async function zeilen_senden(art: 'schnelltext' | 'zeichnung' | 'text', zeilen: string[], bez: string, e: Entwurf | null, sekunden = klap.dauer) {
	const ok = await tun(() => api('POST', '/api/zeigen', { art, zeilen, sekunden, bezeichnung: bez, entwurf: e }));
	if (ok) hinweis_zeigen({ text: `„${bez}“ auf der Tafel, ${dauer_text(sekunden)}` });
	return !!ok;
}

export async function datum_zeigen(sekunden = klap.dauer) {
	const ok = await tun(() => api('POST', '/api/datum', { sekunden }));
	if (ok) hinweis_zeigen({ text: `Datum auf der Tafel, ${dauer_text(sekunden)}` });
	return !!ok;
}

type Vorher = { art: 'beenden' } | { art: 'zeigen'; als: string; zeilen: string[]; sekunden: number; bezeichnung: string; entwurf: Entwurf | null };

export async function tafel_leeren() {
	const r = await tun(() => api<{ vorher: Vorher; nr: number | null }>('POST', '/api/leeren', { sekunden: klap.dauer }));
	if (!r) return;
	// Hat inzwischen jemand anderes etwas gezeigt, bleibt es: Das hier nimmt nur das Leeren zurück.
	const { vorher: v, nr } = r;
	mit_rueckweg('Tafel geleert', () =>
		v.art === 'zeigen'
			? api('POST', '/api/zeigen', { art: v.als, zeilen: v.zeilen, sekunden: v.sekunden, bezeichnung: v.bezeichnung, entwurf: v.entwurf, nr })
			: api('POST', '/api/beenden', { nr })
	);
}

export async function nachricht_beenden() {
	const nr = zustand()?.nachricht?.nr;
	const ok = await tun(() => api('POST', '/api/beenden', { nr }));
	if (ok) hinweis_zeigen({ text: 'Beendet. Die Tafel zeigt wieder ihr Programm.' });
}

/* Die Schnelltexte gehen die Tafel nichts an: Sie warten nicht, bis die umgeklappt ist. */
let sichert = false;
export async function schnelltext_sichern(zeilen: string[], bez: string, e: Entwurf | null) {
	if (sichert) return false;
	sichert = true;
	const r = await versuchen(api<{ schnelltexte: Schnelltext[] }>('POST', '/api/schnelltexte', { zeilen, bezeichnung: bez, entwurf: e }));
	sichert = false;
	if (!r) return false;
	schnelltexte_setzen(r.schnelltexte);
	hinweis_zeigen({ text: `„${bez}“ bei den Schnelltexten` });
	return true;
}

export function entwurf_sichern() {
	const a = aktuell();
	if (a.leer) return Promise.resolve(false);
	return schnelltext_sichern(zu_zeilen(a.raster), a.bezeichnung, entwurf.art === 'text' ? text_entwurf() : null);
}

export async function schnelltext_loeschen(s: Schnelltext) {
	const r = await versuchen(api<{ schnelltexte: Schnelltext[]; weg: Schnelltext | null; stelle: number }>('DELETE', `/api/schnelltexte/${s.id}`));
	if (!r) return;
	schnelltexte_setzen(r.schnelltexte);
	const { weg, stelle } = r;
	if (!weg) return;
	mit_rueckweg(`„${weg.bezeichnung}“ gelöscht`, async () => {
		const z = await api<{ schnelltexte: Schnelltext[] }>('POST', '/api/schnelltexte', { ...weg, stelle });
		schnelltexte_setzen(z.schnelltexte);
		return z;
	});
}

/** Darf gerade gesendet werden? Nicht in der Ruhezeit, nicht ohne HA, nicht während einer Aktion. */
export function sperre(): string | null {
	const z = zustand();
	if (klap.beschaeftigt) return 'beschaeftigt';
	if (z && !z.ha_ok) return 'ha';
	if (z?.ruhe?.aktiv) return 'ruhe';
	return null;
}
