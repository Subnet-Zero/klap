/** Der Live-Kanal auf dem Server: Wer dazukommt, bekommt sofort, was jetzt gilt, mit der Uhr von jetzt. */
import { afterAll, beforeAll, expect, test } from 'vitest';
import { alle_schliessen, anmelden, leitung_offen } from '../src/lib/server/live';
import type { Zustand } from '../src/lib/server/tafel';
import { bis, warte, welt, type Welt } from './hilfe';

let w: Welt;
beforeAll(async () => void (w = await welt()));
afterAll(() => w.zu());

/** Ein Gerät, das zusieht: was es bekam, und wie weit die Uhr darin von der eigenen abwich. */
function geraet() {
	const z: Zustand[] = [];
	const uhr: number[] = [];
	const weg = anmelden((x) => {
		z.push(x);
		uhr.push(Math.abs(Date.now() - x.jetzt));
	});
	return { z, uhr, weg };
}

test('nach einer Pause kommt nichts Altes, und die Uhr stimmt', async () => {
	await w.automation('Lange', 3600);
	const eins = geraet();
	await bis(() => eins.z.at(-1)?.nachricht);
	eins.weg();
	w.programm();
	await warte(4200);
	const zwei = geraet();
	await bis(() => zwei.z.length);
	await warte(80);
	expect(zwei.z.map((x) => x.nachricht), 'nicht erst die Nachricht von vorhin').toEqual([null]);
	expect(Math.max(...zwei.uhr)).toBeLessThan(50);
	zwei.weg();
});

test('ein zweites Gerät bekommt den Stand auch, wenn sich nichts geändert hat, und keins etwas doppelt', async () => {
	const eins = geraet();
	await bis(() => eins.z.length);
	const zwei = geraet();
	await bis(() => zwei.z.length);
	await warte(60);
	expect([eins.z.length, zwei.z.length]).toEqual([1, 1]);
	expect(Math.max(...zwei.uhr)).toBeLessThan(50);
	eins.weg();
	zwei.weg();
});

test('beim Beenden gehen alle Leitungen zu', () => {
	let zu = 0;
	const vergessen = leitung_offen(() => zu++);
	leitung_offen(() => zu++);
	vergessen();
	alle_schliessen();
	expect(zu).toBe(1);
});
