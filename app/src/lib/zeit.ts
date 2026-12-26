/**
 * Zeiten so, wie man sie liest: „14:32“, „Heute“, „Gestern“, „Mittwoch,
 * 24. Dezember“. Immer in Berlin, auch wenn der Mac gerade woanders steht.
 */
const ZONE = 'Europe/Berlin';

const uhr = new Intl.DateTimeFormat('de-DE', { timeZone: ZONE, hour: '2-digit', minute: '2-digit' });
const tag = new Intl.DateTimeFormat('de-DE', { timeZone: ZONE, weekday: 'long', day: 'numeric', month: 'long' });
const tag_mit_jahr = new Intl.DateTimeFormat('de-DE', { timeZone: ZONE, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const schluessel = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });

type Zeit = Date | string | number;

export const uhrzeit = (d: Zeit): string => uhr.format(new Date(d));

/** JJJJ-MM-TT in Berlin, zum Gruppieren nach Tagen. */
export const tag_schluessel = (d: Zeit): string => schluessel.format(new Date(d));

/** „Heute“, „Gestern“ oder „Mittwoch, 24. Dezember“, in einem anderen Jahr mit der Jahreszahl. */
export function tag_name(d: Zeit, jetzt: Zeit = Date.now()): string {
	const k = tag_schluessel(d);
	const heute = tag_schluessel(jetzt);
	if (k === heute) return 'Heute';
	// Am Kalender gerechnet: Am Tag nach der Umstellung auf Sommerzeit sind 24 Stunden mehr als ein Tag.
	const gestern = new Date(`${heute}T12:00:00Z`);
	gestern.setUTCDate(gestern.getUTCDate() - 1);
	if (k === gestern.toISOString().slice(0, 10)) return 'Gestern';
	return (k.slice(0, 4) === heute.slice(0, 4) ? tag : tag_mit_jahr).format(new Date(d));
}
