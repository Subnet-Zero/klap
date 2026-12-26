/** Schnelltexte, Sitzungen und wohin es nach dem Anmelden geht. */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { ablage_pfad } from '../src/lib/server/ablage';
import { sicheres_ziel } from '../src/lib/server/auth';
import { SITZUNGSDAUER_MS, benutzer_uebernehmen, farbe_von, sitzung_anlegen, sitzung_loeschen, sitzung_pruefen, sitzungen_umstellen } from '../src/lib/server/konten';
import { HOECHSTENS, anlegen, liste, loeschen, ordnen } from '../src/lib/server/schnelltexte';
import { zeilen } from './hilfe';

const datei = (n: string) => readFileSync(ablage_pfad(n), 'utf8');
const s = (text: string, id?: string) => ({ id, bezeichnung: text, zeilen: zeilen(text), entwurf: null });

test('Schnelltexte der alten App kommen einmal mit', async () => {
	writeFileSync(ablage_pfad('presets.json'), JSON.stringify({ profiles: { anna: { name: 'Anna', presets: [{ id: 'p1', label: 'Alt', rows: zeilen('Alt'), draft: { line1: 'Alt', align: 'center' } }, { label: 'kaputt' }] } } }));
	expect((await liste('anna')).map((x) => [x.id, x.bezeichnung, x.entwurf?.ausrichtung])).toEqual([['p1', 'Alt', 'mitte']]);
	await loeschen('anna', 'p1');
	expect(await liste('anna')).toEqual([]);
});

test('jeder hat eigene, und eine Kennung gibt es nur einmal', async () => {
	await anlegen('anna', 'Anna', s('A', 'k1'));
	await anlegen('anna', 'Anna', s('B', 'k1'));
	await anlegen('ben', 'Ben', s('A'));
	const a = await liste('anna');
	expect(a.map((x) => x.bezeichnung)).toEqual(['A', 'B']);
	expect(new Set(a.map((x) => x.id)).size).toBe(2);
	expect(await liste('ben')).toHaveLength(1);
	await expect(anlegen('anna', 'Anna', s('A'))).rejects.toThrow('gibt es schon');
});

test('gelöscht und zurück steht er an der alten Stelle', async () => {
	await anlegen('cleo', 'Cleo', s('1'));
	await anlegen('cleo', 'Cleo', s('2'));
	await anlegen('cleo', 'Cleo', s('3'));
	const zwei = (await liste('cleo'))[1];
	const { weg, stelle } = await loeschen('cleo', zwei.id);
	await anlegen('cleo', 'Cleo', weg!, stelle);
	expect((await liste('cleo')).map((x) => x.bezeichnung)).toEqual(['1', '2', '3']);
	expect((await liste('cleo'))[1].id).toBe(zwei.id);
});

test('ordnen verliert und verdoppelt nichts', async () => {
	const [a, b, c] = (await liste('cleo')).map((x) => x.id);
	expect((await ordnen('cleo', [c, c, 'gibtsnicht', a])).map((x) => x.id)).toEqual([c, a, b]);
});

test(`bei ${HOECHSTENS} ist Schluss`, async () => {
	for (let i = 0; i < HOECHSTENS; i++) await anlegen('voll', 'Voll', s(`Nr ${i}`));
	await expect(anlegen('voll', 'Voll', s('zu viel'))).rejects.toThrow('gehen nicht');
});

test('eine Sitzung liegt nur als Hash in der Datei und gilt trotzdem', async () => {
	await benutzer_uebernehmen({ sub: 'anna', benutzername: 'anna', anzeigename: 'Anna', bild_url: null });
	const { id } = await sitzung_anlegen('anna', 'r1');
	expect(datei('sitzungen.json')).not.toContain(id);
	expect(await sitzung_pruefen(id)).toMatchObject({ benutzer: { sub: 'anna' }, verlaengert: false });
	expect(await sitzung_pruefen(createHash('sha256').update(id).digest('hex')), 'der Hash selbst meldet niemanden an').toBeNull();
	expect(await sitzung_loeschen(id)).toBe('r1');
	expect(await sitzung_pruefen(id)).toBeNull();
});

test('Fremdes im Cookie ist keine Sitzung und kein Fehler', async () => {
	for (const id of ['', '__proto__', 'constructor', 'x'.repeat(5000)]) expect(await sitzung_pruefen(id)).toBeNull();
	expect(farbe_von('constructor')).toBeNull();
	expect(farbe_von('Anna')).toBe('#d13438');
});

test('nach der Hälfte der Zeit wird sie verlängert', async () => {
	const { id } = await sitzung_anlegen('anna', null);
	const roh = JSON.parse(datei('sitzungen.json'));
	expect(Object.keys(roh)).toHaveLength(1);
	expect(Object.values(roh as Record<string, { laeuft_ab: number }>)[0].laeuft_ab).toBeGreaterThan(Date.now() + SITZUNGSDAUER_MS - 5000);
	await sitzungen_umstellen();
	expect(await sitzung_pruefen(id)).toMatchObject({ verlaengert: false });
});

test.each([
	['/verlauf?a=1#b', '/verlauf?a=1#b'],
	['/', '/'],
	[null, '/'],
	['', '/'],
	['tafel', '/'],
	['https://fremd.example', '/'],
	['//fremd.example', '/'],
	['/\\fremd.example', '/'],
	['/\t/fremd.example', '/'],
	['/\n/fremd.example', '/']
])('nach dem Anmelden von %j nach %s', (weiter, soll) => expect(sicheres_ziel(weiter)).toBe(soll));
