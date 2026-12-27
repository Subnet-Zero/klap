/** Der Weg zur Tafel, gegen eine nachgebaute Integration: Sagt Klap, was wirklich passiert ist? */
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { beenden, datum, koerper, leeren, wiederfinden, zeigen } from '../src/lib/server/aktionen';
import { ablage_pfad } from '../src/lib/server/ablage';
import { ausgang, datum_text, tafel_lesen, zuletzt_setzen, zustand_lesen, type Inhalt } from '../src/lib/server/tafel';
import * as verlauf from '../src/lib/server/verlauf';
import { bis, warte, welt, zeilen, type Welt } from './hilfe';

const anna = { sub: 'anna', benutzername: 'anna', anzeigename: 'Anna', bild_url: null, gesehen_am: '' };
const ben = { ...anna, sub: 'ben', benutzername: 'ben', anzeigename: 'Ben' };
const schicken = (text: string, sekunden = 900, wer = anna) => zeigen(wer, 'text', zeilen(text), sekunden, text, null);
const kurz = (r: { ok: boolean; ergebnis?: string }) => (r.ok ? 'ok' : r.ergebnis);

let w: Welt;
beforeAll(async () => void (w = await welt()));
afterAll(() => w.zu());
beforeEach(() => {
	w.tafel.an = true;
	Object.assign(w.ha, { art: 'gut', ruhe: false, anzeige: true, dauert_ms: 0 });
	zuletzt_setzen(null);
	w.programm();
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('was aus dem Aufruf wurde', () => {
	const i = (o: Partial<Inhalt> = {}): Inhalt => ({ um: 1_000_000, da: true, beschreibung: 'Datum', quelle: 'rotation', rang: 'background', laeuft_ab: null, geschrieben: 1000, ruhe_aktiv: false, ruhe_bis: null, schreibvorgaenge: 5, unterdrueckt_ruhezeit: 0, unterdrueckt_vorrang: 0, fehler: 0, ...o });
	const jetzt = 1_000_000;
	const unsere = { quelle: 'service', rang: 'normal', geschrieben: jetzt, laeuft_ab: jetzt + 900_000, schreibvorgaenge: 6 };
	test.each<[string, Partial<Inhalt>, string]>([
		['der Zähler stieg', unsere, 'gezeigt'],
		['HA startete neu, der Zähler fing bei null an', { ...unsere, schreibvorgaenge: 1 }, 'gezeigt'],
		['ohne Zeitangaben zählt der Zähler', { schreibvorgaenge: 6, geschrieben: null }, 'gezeigt'],
		['im selben Moment schrieb etwas Wichtigeres', { ...unsere, rang: 'high', laeuft_ab: jetzt + 60_000 }, 'vorrang'],
		['etwas Wichtigeres läuft, gemeldet hat die Integration nichts', { quelle: 'service', rang: 'alarm', laeuft_ab: jetzt + 60_000 }, 'vorrang'],
		['das Wichtigere ist schon vorbei', { quelle: 'service', rang: 'alarm', laeuft_ab: jetzt - 1 }, 'nicht_geschrieben'],
		['die Anzeige ist aus', { quelle: 'off' }, 'aus'],
		['die Ruhezeit begann gerade', { unterdrueckt_ruhezeit: 1 }, 'ruhezeit'],
		['die Tafel antwortet nicht', { da: false, schreibvorgaenge: 0, geschrieben: null }, 'tafel_weg'],
		['ein Fehler kam dazu', { fehler: 1 }, 'tafel_weg'],
		['nichts geschah', {}, 'nicht_geschrieben']
	])('%s', (_, nachher, soll) => expect(ausgang(i(), i(nachher), 900, jetzt)).toBe(soll));
	test('war der Sensor vorher blind, zählt nur, ob seitdem geschrieben wurde', () => {
		const blind = i({ da: false, schreibvorgaenge: 0, geschrieben: null });
		expect(ausgang(blind, i({ ...unsere, schreibvorgaenge: 800 }), 900, jetzt)).toBe('gezeigt');
		expect(ausgang(blind, i({ schreibvorgaenge: 800, geschrieben: jetzt - 1000 }), 900, jetzt), 'das Datum von eben').toBe('nicht_geschrieben');
		expect(ausgang(blind, i({ quelle: 'service', rang: 'normal', schreibvorgaenge: 800, geschrieben: jetzt - 600_000, laeuft_ab: jetzt + 300_000 }), 900, jetzt), 'eine alte Nachricht mit derselben Dauer').toBe('nicht_geschrieben');
		expect(ausgang(blind, i({ schreibvorgaenge: 800, geschrieben: jetzt - 1000, ruhe_aktiv: true }), 1, jetzt), 'die Ruhezeit begann gerade').toBe('ruhezeit');
		expect(ausgang(blind, i({ schreibvorgaenge: 800, geschrieben: jetzt - 600_000, ruhe_aktiv: true, unterdrueckt_ruhezeit: 3 }), 900, jetzt)).toBe('ruhezeit');
		expect(ausgang(blind, i({ schreibvorgaenge: 800, geschrieben: jetzt - 600_000, unterdrueckt_vorrang: 9, unterdrueckt_ruhezeit: 3, fehler: 4 }), 900, jetzt)).toBe('nicht_geschrieben');
	});
	test('nach „Beenden“ zeigt HA vielleicht schon wieder das Programm', () => expect(ausgang(i(unsere), i({ schreibvorgaenge: 8, geschrieben: jetzt + 5 }), 1, jetzt)).toBe('gezeigt'));
});

test('zeigen, und die Seite kennt Text, Absender und Restzeit', async () => {
	expect(kurz(await schicken('Hallo'))).toBe('ok');
	expect(w.zeigt('Hallo')).toBe(true);
	const z = await zustand_lesen();
	expect(z.nachricht).toMatchObject({ bezeichnung: 'Hallo', von: 'Anna', wichtig: false });
	expect(Math.abs(z.nachricht!.laeuft_ab - Date.now() - 900_000)).toBeLessThan(5000);
	expect((await verlauf.lesen())[0]).toMatchObject({ bezeichnung: 'Hallo', ergebnis: 'gezeigt', von: 'Anna' });
});

test('jeder Grund bekommt seinen eigenen Satz und steht im Verlauf', async () => {
	const faelle: [string, () => unknown, RegExp][] = [
		['tafel_weg', () => (w.tafel.an = false), /Strom und WLAN/],
		['aus', () => { w.ha.anzeige = false; Object.assign(w.ha.jetzt, { quelle: 'off', was: 'Anzeige aus' }); w.melden(); }, /ausgeschaltet/],
		['ruhezeit', () => { w.ha.ruhe = true; w.melden(); }, /Ruhezeit bis 06:30/],
		['vorrang', () => w.automation('Klingel', 60, 'high'), /Wichtigeres/]
	];
	for (const [soll, stellen, satz] of faelle) {
		Object.assign(w.ha, { ruhe: false, anzeige: true });
		w.tafel.an = true;
		w.programm();
		await stellen();
		const r = await schicken('Nein');
		expect(kurz(r)).toBe(soll);
		expect((r as { fehler: string }).fehler).toMatch(satz);
		expect((await verlauf.lesen())[0].ergebnis).toBe(soll);
	}
});

test('ist die Tafel wieder da, geht es sofort, auch wenn HA sie noch für weg hält', async () => {
	w.tafel.an = false;
	expect(kurz(await schicken('Weg'))).toBe('tafel_weg');
	const vorher = w.ha.aufrufe.length;
	expect(kurz(await schicken('Immer noch weg'))).toBe('tafel_weg');
	expect(w.ha.aufrufe.length, 'HA weiß es schon, noch einmal fragen dauerte nur').toBe(vorher);
	w.tafel.an = true;
	expect(kurz(await schicken('Wieder da'))).toBe('ok');
});

test('kommt die Tafel in der Ruhezeit wieder, heißt es Ruhezeit, nicht gezeigt', async () => {
	w.tafel.an = false;
	await schicken('Weg');
	w.tafel.an = true;
	w.ha.ruhe = true;
	const r = await schicken('Psst');
	expect(kurz(r)).toBe('ruhezeit');
	expect(w.zeigt('Psst')).toBe(false);
});

test('ohne Tafel steht nirgends „unavailable“', async () => {
	w.tafel.an = false;
	await schicken('Weg');
	w.tafel.an = true;
	expect(await zustand_lesen()).toMatchObject({ ha_ok: true, beschreibung: null, nachricht: null });
});

test('ging nur die Antwort von HA verloren, gilt die Nachricht als gezeigt', async () => {
	w.ha.art = 'verschluckt';
	expect(kurz(await schicken('Kam an'))).toBe('ok');
	expect((await verlauf.lesen())[0].bezeichnung).toBe('Kam an');
});

test('ist HA weg, steht nichts im Verlauf', async () => {
	const vorher = (await verlauf.lesen()).length;
	w.ha.art = 'weg';
	const r = await schicken('Nie angekommen');
	expect(kurz(r)).toBe('ha_weg');
	expect((await verlauf.lesen()).length).toBe(vorher);
});

test('mehrere zugleich: einer nach dem anderen, und oben im Verlauf steht, was auf der Tafel ist', async () => {
	w.ha.dauert_ms = 15;
	const n = w.tafel.geschrieben;
	const namen = ['Eins', 'Zwei', 'Drei', 'Vier'];
	expect((await Promise.all(namen.map((x) => schicken(x)))).map(kurz)).toEqual(['ok', 'ok', 'ok', 'ok']);
	expect(w.tafel.geschrieben - n).toBe(4);
	expect(w.zeigt((await verlauf.lesen())[0].bezeichnung)).toBe(true);
});

test('verdrängt das Erste das Zweite, meldet Klap das auch so', async () => {
	w.ha.dauert_ms = 15;
	w.ha.raenge = ['high'];
	expect((await Promise.all([schicken('Erste'), schicken('Zweite')])).map(kurz)).toEqual(['ok', 'vorrang']);
	expect(w.zeigt('Erste')).toBe(true);
});

describe('leeren und zurück', () => {
	test('gibt Text, Art und Restzeit mit und beendet die Nachricht im Verlauf', async () => {
		await schicken('Bleib', 1800);
		const r = await leeren(ben, 900);
		expect(r.vorher).toMatchObject({ art: 'zeigen', als: 'text', bezeichnung: 'Bleib', zeilen: zeilen('Bleib') });
		expect((r.vorher as { sekunden: number }).sekunden).toBeGreaterThan(1780);
		const [leer, bleib] = await verlauf.lesen();
		expect([leer.art, leer.von, leer.beendet_um]).toEqual(['leer', 'Ben', undefined]);
		expect(bleib.beendet_um).toBeTruthy();
	});
	test('scheitert es, läuft die Nachricht weiter', async () => {
		await schicken('Bleib');
		w.ha.ruhe = true;
		w.melden();
		expect(kurz(await leeren(anna, 900))).toBe('ruhezeit');
		expect((await verlauf.lesen()).find((e) => e.bezeichnung === 'Bleib')!.beendet_um).toBeUndefined();
	});
	test('leeren und senden zwei zugleich, kommt zurück, was das Leeren wegnahm', async () => {
		w.ha.dauert_ms = 15;
		await schicken('Alt');
		const [, r] = await Promise.all([schicken('Eben noch', 900, ben), leeren(anna, 900)]);
		expect(r.vorher).toMatchObject({ art: 'zeigen', bezeichnung: 'Eben noch', zeilen: zeilen('Eben noch') });
	});
	test('auch eine Nachricht aus HA kommt zurück, unter ihrem Namen', async () => {
		await schicken('Meine', 300);
		await w.automation('Müll raus', 300);
		expect((await leeren(anna, 900)).vorher).toMatchObject({ art: 'zeigen', bezeichnung: 'Müll raus', zeilen: zeilen('Müll raus') });
	});
	test('hat inzwischen jemand anderes etwas gezeigt, nimmt „Rückgängig“ das nicht weg', async () => {
		await schicken('Alt');
		const r = await leeren(anna, 900);
		await schicken('Von Ben', 900, ben);
		const vorher = (await verlauf.lesen()).length;
		const z = await zeigen(anna, 'text', zeilen('Alt'), 600, 'Alt', null, r.nr);
		expect([kurz(z), z.status, (z as { fehler: string }).fehler]).toEqual(['abgeloest', 409, 'Die Tafel zeigt inzwischen etwas anderes.']);
		expect([w.zeigt('Von Ben'), (await verlauf.lesen()).length]).toEqual([true, vorher]);
		// Lief davor nichts, hieße „Rückgängig“ sonst: Bens Nachricht beenden.
		expect(kurz(await beenden(anna, r.nr))).toBe('abgeloest');
		expect([w.zeigt('Von Ben'), (await verlauf.lesen())[0].beendet_um]).toEqual([true, undefined]);
	});
	test('steht noch die leere Tafel da, kommt zurück, was vorher lief', async () => {
		await schicken('Alt');
		const r = await leeren(anna, 900);
		expect(r.nr).toEqual(expect.any(Number));
		expect(kurz(await zeigen(anna, 'text', zeilen('Alt'), 600, 'Alt', null, r.nr))).toBe('ok');
		expect(w.zeigt('Alt')).toBe(true);
	});
	test('lief nichts mehr, holt es das Programm und kein altes Bild', async () => {
		await schicken('Längst vorbei');
		w.programm();
		expect((await leeren(anna, 900)).vorher).toEqual({ art: 'beenden' });
	});
});

test('beenden schreibt eine Sekunde lang nichts und vermerkt es', async () => {
	await schicken('Gleich weg');
	expect((await beenden(ben)).ok).toBe(true);
	expect(w.tafel.bild).not.toMatch(/X/);
	expect((await verlauf.lesen())[0]).toMatchObject({ bezeichnung: 'Gleich weg' });
	expect((await verlauf.lesen())[0].beendet_um).toBeTruthy();
});

test('„Beenden“ meint die Nachricht, die dastand, nicht die nächste', async () => {
	await schicken('Meine');
	const { nr } = (await zustand_lesen()).nachricht!;
	await schicken('Von Ben', 900, ben);
	expect(kurz(await beenden(anna, nr))).toBe('abgeloest');
	expect(w.zeigt('Von Ben')).toBe(true);
	expect(kurz(await beenden(anna, (await zustand_lesen()).nachricht!.nr))).toBe('ok');
	expect(w.zeigt('Von Ben')).toBe(false);
});

test('das Datum: wie in der Integration, und im Verlauf nie das Bild der nächsten Nachricht', async () => {
	expect(datum_text(new Date('2026-12-31T23:30:00Z'))).toBe('Fr, 1. Januar');
	expect(datum_text(new Date('2026-03-01T11:00:00Z'))).toBe('So, 1. März');
	vi.useFakeTimers({ toFake: ['setTimeout'] });
	try {
		await datum(anna, 300);
		await vi.advanceTimersByTimeAsync(4100);
		vi.useRealTimers();
		await bis(async () => (await verlauf.lesen())[0].zeilen);
		expect((await verlauf.lesen())[0].zeilen).toEqual(zeilen(datum_text()));
		vi.useFakeTimers({ toFake: ['setTimeout'] });
		await datum(anna, 300);
		await schicken('Schnell danach');
		await vi.advanceTimersByTimeAsync(4100);
		await warte(60);
		expect((await verlauf.lesen())[1]).toMatchObject({ art: 'datum', zeilen: null });
		// Und auch nicht, wenn sie kommt, während Klap das Bild gerade abholt.
		await datum(anna, 300);
		w.tafel.liest_ms = 60;
		await vi.advanceTimersByTimeAsync(4100);
		await schicken('Mittendrin');
	} finally {
		vi.useRealTimers();
		w.tafel.liest_ms = 0;
	}
	await warte(120);
	expect((await verlauf.lesen())[1]).toMatchObject({ art: 'datum', zeilen: null });
});

test('nach einem Neustart kennt Klap die laufende Nachricht noch', async () => {
	await schicken('Vor dem Neustart', 3600);
	zuletzt_setzen(null);
	expect((await zustand_lesen()).nachricht?.bezeichnung).toBeNull();
	await wiederfinden();
	expect((await zustand_lesen()).nachricht).toMatchObject({ bezeichnung: 'Vor dem Neustart', von: 'Anna' });
	await beenden(anna);
	zuletzt_setzen(null);
	await wiederfinden();
	await w.automation('Anderes', 3600);
	expect((await zustand_lesen()).nachricht?.bezeichnung, 'Beendetes findet es nicht wieder').toBeNull();
});

test('viele Fragen zugleich sind für die Tafel eine', async () => {
	await warte(1600);
	Object.assign(w.tafel, { liest_ms: 40, hoechstens: 0, gelesen: 0 });
	await Promise.all(Array.from({ length: 8 }, () => tafel_lesen()));
	expect([w.tafel.gelesen, w.tafel.hoechstens]).toEqual([1, 1]);
	await Promise.all([tafel_lesen(true), tafel_lesen(true)]);
	expect(w.tafel.hoechstens).toBe(1);
	// Was schon unterwegs war, zeigt vielleicht noch das alte Bild.
	const davor = tafel_lesen(true);
	await warte(10);
	w.tafel.bild = zeilen('Neu').join('\n') + '\n';
	expect(await tafel_lesen(true)).toEqual(zeilen('Neu'));
	await davor;
	w.tafel.liest_ms = 0;
});

test('der Verlauf hält höchstens 500 Einträge', async () => {
	for (let i = 0; i < 3; i++) await verlauf.eintragen({ sub: 'x', von: 'X', art: 'text', bezeichnung: `v${i}`, zeilen: null, sekunden: 60, ergebnis: 'gezeigt' });
	const alle = JSON.parse(readFileSync(ablage_pfad('verlauf.json'), 'utf8'));
	expect(alle[0].bezeichnung).toBe('v2');
	expect(alle.length).toBeLessThanOrEqual(500);
});

test.each(['null', '7', '[]', '"x"', '{'])('ein Körper wie %s ist eine 400, kein Absturz', async (roh) => {
	await expect(koerper(new Request('http://x', { method: 'POST', body: roh }))).rejects.toMatchObject({ status: 400 });
});
