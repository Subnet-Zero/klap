/**
 * Zustand der App im Browser: das Live-Bild der Tafel, die eigenen
 * Schnelltexte, der Entwurf und die Aktionen. Ein Ort für alles, weil
 * Tafel-Seite, Blatt „Neue Nachricht“ und Verlauf dieselben Dinge tun.
 */
import { hinweis_zeigen } from './hinweis.svelte';
import {
	aus_zeilen,
	bezeichnung,
	hat_punkte,
	leeres_raster,
	setzen,
	zu_zeilen,
	type Ausrichtung,
	type Entwurf,
	type Raster
} from './tafel/raster';

export type Zustand = {
	zeilen: string[] | null;
	ha_ok: boolean;
	nachricht: { bezeichnung: string | null; von: string | null; laeuft_ab: number } | null;
	beschreibung: string | null;
	ruhe: { aktiv: boolean; bis: string | null } | null;
	jetzt: number;
};

export type Schnelltext = { id: string; bezeichnung: string; zeilen: string[]; entwurf: Entwurf | null };

export const DAUERN = [
	{ sekunden: 300, text: '5 Min.' },
	{ sekunden: 900, text: '15 Min.' },
	{ sekunden: 3600, text: '1 Std.' }
] as const;

export const klap = $state({
	zustand: null as Zustand | null,
	/** Live-Verbindung steht (SSE). */
	verbunden: false,
	/** Uhr des Servers minus eigene Uhr, für die Restzeit. */
	versatz: 0,
	schnelltexte: [] as Schnelltext[],
	dauer: 900,
	beschaeftigt: false,
	/** Fehler der letzten Aktion, im Blatt oder oben auf der Seite. */
	fehler: null as string | null,
	/** Minütlicher Takt für „noch 12 Min.“ */
	minute: 0
});

export const entwurf = $state({
	art: 'text' as 'text' | 'zeichnung',
	zeile1: '',
	zeile2: '',
	ausrichtung: 'mitte' as Ausrichtung,
	symbol: null as string | null,
	/** Nicht verschachtelt reaktiv: wird bei jeder Änderung ersetzt. */
	zeichnung: leeres_raster() as Raster,
	rueckschritte: [] as Raster[],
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

export function entwurf_leeren() {
	entwurf.zeile1 = '';
	entwurf.zeile2 = '';
	entwurf.symbol = null;
	entwurf.zeichnung = leeres_raster();
	entwurf.rueckschritte = [];
	entwurf.veraendert = false;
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
		entwurf.zeichnung = aus_zeilen(zeilen);
		entwurf.rueckschritte = [];
	}
	entwurf.veraendert = true;
	merken();
}

/* ------------------------------------------------------------------ */
/* Merken auf dem Gerät                                                */
/* ------------------------------------------------------------------ */

export function merken() {
	try {
		localStorage.setItem('klap', JSON.stringify({ art: entwurf.art, ausrichtung: entwurf.ausrichtung, dauer: klap.dauer }));
	} catch {
		/* Privater Modus: dann eben ohne Merken. */
	}
}

export function erinnern() {
	try {
		const m = JSON.parse(localStorage.getItem('klap') ?? '{}');
		if (m.art === 'zeichnung' || m.art === 'text') entwurf.art = m.art;
		if (['links', 'mitte', 'rechts'].includes(m.ausrichtung)) entwurf.ausrichtung = m.ausrichtung;
		if (DAUERN.some((d) => d.sekunden === m.dauer)) klap.dauer = m.dauer;
	} catch {
		/* nichts gemerkt */
	}
}

/* ------------------------------------------------------------------ */
/* Server                                                              */
/* ------------------------------------------------------------------ */

async function api<T = Record<string, unknown>>(methode: string, pfad: string, koerper?: unknown): Promise<T> {
	let r: Response;
	try {
		r = await fetch(pfad, {
			method: methode,
			headers: koerper === undefined ? undefined : { 'content-type': 'application/json' },
			body: koerper === undefined ? undefined : JSON.stringify(koerper)
		});
	} catch {
		throw new Error('Keine Verbindung. Ist das Gerät im Tailnet?');
	}
	if (r.status === 401) {
		location.reload();
		throw new Error('Anmeldung abgelaufen. Klap lädt neu.');
	}
	const daten = await r.json().catch(() => ({}));
	if (!r.ok || daten.ok === false) throw new Error(daten.fehler ?? daten.message ?? 'Das hat nicht geklappt. Bitte noch einmal versuchen.');
	return daten as T;
}

let quelle: EventSource | null = null;

/** Live-Bild abonnieren; nach der Rückkehr aus dem Hintergrund neu. */
export function live_starten() {
	const verbinden = () => {
		quelle?.close();
		quelle = new EventSource('/live');
		quelle.onopen = () => (klap.verbunden = true);
		quelle.onerror = () => (klap.verbunden = false);
		quelle.onmessage = (e) => {
			const z = JSON.parse(e.data) as Zustand;
			klap.zustand = z;
			klap.versatz = z.jetzt - Date.now();
			klap.verbunden = true;
		};
	};
	const sichtbar = () => {
		if (document.visibilityState === 'visible') verbinden();
		else {
			quelle?.close();
			quelle = null;
		}
	};
	verbinden();
	const takt = setInterval(() => (klap.minute = Date.now()), 20_000);
	document.addEventListener('visibilitychange', sichtbar);
	return () => {
		quelle?.close();
		quelle = null;
		clearInterval(takt);
		document.removeEventListener('visibilitychange', sichtbar);
	};
}

export function restzeit(laeuft_ab: number) {
	void klap.minute;
	const ms = laeuft_ab - (Date.now() + klap.versatz);
	const min = Math.max(1, Math.round(ms / 60000));
	return min >= 60 ? 'noch 1 Std.' : `noch ${min} Min.`;
}

export const dauer_text = (s: number) => DAUERN.find((d) => d.sekunden === s)?.text ?? `${Math.round(s / 60)} Min.`;

/** Aktion mit Sperre: nur eine auf einmal, Fehler landen in `klap.fehler`. */
async function tun<T>(f: () => Promise<T>): Promise<T | null> {
	if (klap.beschaeftigt) return null;
	klap.beschaeftigt = true;
	klap.fehler = null;
	try {
		return await f();
	} catch (e) {
		klap.fehler = (e as Error).message;
		return null;
	} finally {
		klap.beschaeftigt = false;
	}
}

/** Den Entwurf senden. Gibt `true` zurück, wenn die Tafel ihn zeigt. */
export async function entwurf_senden(): Promise<boolean> {
	const a = aktuell();
	if (a.leer) return false;
	const ok = await tun(() =>
		api('POST', '/api/zeigen', {
			art: entwurf.art,
			zeilen: zu_zeilen(a.raster),
			sekunden: klap.dauer,
			bezeichnung: a.bezeichnung,
			entwurf: entwurf.art === 'text' ? text_entwurf() : null
		})
	);
	if (!ok) return false;
	entwurf.veraendert = false;
	hinweis_zeigen({ text: `Auf der Tafel, ${dauer_text(klap.dauer)}` });
	return true;
}

export async function zeilen_senden(art: 'schnelltext' | 'zeichnung' | 'text', zeilen: string[], bez: string, e: Entwurf | null, sekunden = klap.dauer) {
	const ok = await tun(() => api('POST', '/api/zeigen', { art, zeilen, sekunden, bezeichnung: bez, entwurf: e }));
	if (ok) hinweis_zeigen({ text: `„${bez}“ auf der Tafel, ${dauer_text(sekunden)}` });
	return !!ok;
}

export async function datum_zeigen() {
	const ok = await tun(() => api('POST', '/api/datum', { sekunden: klap.dauer }));
	if (ok) hinweis_zeigen({ text: `Datum auf der Tafel, ${dauer_text(klap.dauer)}` });
}

type Vorher = { art: 'beenden' } | { art: 'zeigen'; zeilen: string[]; sekunden: number; bezeichnung: string };

export async function tafel_leeren() {
	const r = await tun(() => api<{ vorher: Vorher }>('POST', '/api/leeren', { sekunden: klap.dauer }));
	if (!r) return;
	const vorher = r.vorher;
	hinweis_zeigen({
		text: 'Tafel geleert',
		rueckgaengig: async () => {
			if (vorher.art === 'zeigen') {
				const { zeilen, sekunden, bezeichnung } = vorher;
				await tun(() => api('POST', '/api/zeigen', { art: 'zeichnung', zeilen, sekunden, bezeichnung, entwurf: null }));
			}
			else await tun(() => api('POST', '/api/beenden'));
		}
	});
}

export async function nachricht_beenden() {
	const ok = await tun(() => api('POST', '/api/beenden'));
	if (ok) hinweis_zeigen({ text: 'Beendet. Die Tafel zeigt wieder ihr Programm.' });
}

export async function schnelltexte_laden() {
	try {
		klap.schnelltexte = (await api<{ schnelltexte: Schnelltext[] }>('GET', '/api/schnelltexte')).schnelltexte;
	} catch {
		/* bleibt, wie es war */
	}
}

export async function schnelltext_sichern(zeilen: string[], bez: string, e: Entwurf | null) {
	const r = await tun(() => api<{ schnelltexte: Schnelltext[] }>('POST', '/api/schnelltexte', { zeilen, bezeichnung: bez, entwurf: e }));
	if (!r) return false;
	klap.schnelltexte = r.schnelltexte;
	hinweis_zeigen({ text: `„${bez}“ bei den Schnelltexten` });
	return true;
}

export function entwurf_sichern() {
	const a = aktuell();
	if (a.leer) return Promise.resolve(false);
	return schnelltext_sichern(zu_zeilen(a.raster), a.bezeichnung, entwurf.art === 'text' ? text_entwurf() : null);
}

export async function schnelltext_loeschen(s: Schnelltext) {
	const r = await tun(() => api<{ schnelltexte: Schnelltext[]; weg: Schnelltext | null; stelle: number }>('DELETE', `/api/schnelltexte/${s.id}`));
	if (!r) return;
	klap.schnelltexte = r.schnelltexte;
	const { weg, stelle } = r;
	if (!weg) return;
	hinweis_zeigen({
		text: `„${weg.bezeichnung}“ gelöscht`,
		rueckgaengig: async () => {
			const z = await tun(() => api<{ schnelltexte: Schnelltext[] }>('POST', '/api/schnelltexte', { ...weg, stelle }));
			if (z) klap.schnelltexte = z.schnelltexte;
		}
	});
}

export async function schnelltexte_ordnen(ids: string[]) {
	const r = await tun(() => api<{ schnelltexte: Schnelltext[] }>('POST', '/api/schnelltexte/ordnen', { ids }));
	if (r) klap.schnelltexte = r.schnelltexte;
}

/** Darf gerade gesendet werden? Nicht in der Ruhezeit, nicht ohne HA, nicht während einer Aktion. */
export function sperre(): string | null {
	const z = klap.zustand;
	if (klap.beschaeftigt) return 'beschaeftigt';
	if (z && !z.ha_ok) return 'ha';
	if (z?.ruhe?.aktiv) return 'ruhe';
	return null;
}
