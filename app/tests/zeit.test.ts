import { expect, test } from 'vitest';
import { tag_name, uhrzeit } from '../src/lib/zeit';

test.each([
	['heute', '2026-12-26T00:05:00+01:00', '2026-12-26T23:55:00+01:00', 'Heute'],
	['kurz nach Mitternacht ist es gestern', '2026-12-26T23:55:00+01:00', '2026-12-27T00:05:00+01:00', 'Gestern'],
	['am Tag nach der Umstellung auf Sommerzeit, früh', '2027-03-27T12:00:00+01:00', '2027-03-28T23:30:00+02:00', 'Gestern'],
	['am Tag danach, kurz nach Mitternacht', '2027-03-28T12:00:00+02:00', '2027-03-29T00:30:00+02:00', 'Gestern'],
	['am Tag nach der Umstellung auf Winterzeit', '2026-10-25T00:30:00+02:00', '2026-10-26T23:30:00+01:00', 'Gestern'],
	['dieses Jahr ohne Jahreszahl', '2026-12-24T12:00:00+01:00', '2026-12-26T12:00:00+01:00', 'Donnerstag, 24. Dezember'],
	['letztes Jahr mit', '2026-12-24T12:00:00+01:00', '2027-01-02T12:00:00+01:00', 'Donnerstag, 24. Dezember 2026'],
	['Silvester am Neujahrstag', '2026-12-31T20:00:00+01:00', '2027-01-01T00:10:00+01:00', 'Gestern']
])('%s', (_, d, jetzt, soll) => expect(tag_name(d, new Date(jetzt))).toBe(soll));

test('Uhrzeiten gelten in Berlin', () => expect(uhrzeit('2026-07-01T10:05:00Z')).toBe('12:05'));
