/** Die JSON-Ablage: Was sich nicht lesen oder schreiben lässt, darf nicht verloren gehen. */
import { chmodSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import { ablage_pfad, fach, schreibbar } from '../src/lib/server/ablage';
import { DATA_DIR } from './umgebung';

/** Als root (in manchem Container) gelten Dateirechte nicht. */
const rechte = test.skipIf(process.getuid?.() === 0);

const laut = vi.spyOn(console, 'error').mockImplementation(() => {});
afterEach(() => {
	chmodSync(DATA_DIR, 0o755);
	laut.mockClear();
});
const liste = (name: string) =>
	fach<string[]>(name, () => [], (roh) => {
		if (!Array.isArray(roh)) throw new Error('keine Liste');
		return roh;
	});

test('eine kaputte Datei liegt danach daneben, statt überschrieben zu sein', async () => {
	writeFileSync(ablage_pfad('a.json'), '["alt", "ange');
	const f = liste('a.json');
	expect(await f.lesen()).toEqual([]);
	await f.aendern((l) => void l.push('neu'));
	const daneben = readdirSync(DATA_DIR).find((d) => d.startsWith('a.json.kaputt-'));
	expect(readFileSync(ablage_pfad(daneben!), 'utf8')).toBe('["alt", "ange');
	expect(JSON.parse(readFileSync(ablage_pfad('a.json'), 'utf8'))).toEqual(['neu']);
});

test('auch lesbar, aber von der falschen Art, gilt als kaputt', async () => {
	writeFileSync(ablage_pfad('b.json'), '{"nicht":"eine Liste"}');
	expect(await liste('b.json').lesen()).toEqual([]);
	expect(readdirSync(DATA_DIR).some((d) => d.startsWith('b.json.kaputt-'))).toBe(true);
});

rechte('gerade nicht lesbar heißt nicht leer', async () => {
	writeFileSync(ablage_pfad('c.json'), '["da"]');
	chmodSync(ablage_pfad('c.json'), 0o000);
	const f = liste('c.json');
	await expect(f.lesen()).rejects.toThrow();
	await expect(f.aendern((l) => void l.push('x'))).rejects.toThrow();
	chmodSync(ablage_pfad('c.json'), 0o600);
	expect(await f.lesen()).toEqual(['da']);
});

rechte('lässt es sich nicht schreiben, gilt es auch im Speicher nicht', async () => {
	const f = liste('d.json');
	await f.aendern((l) => void l.push('eins'));
	chmodSync(DATA_DIR, 0o555);
	await expect(f.aendern((l) => void l.push('zwei'))).rejects.toThrow();
	expect(await schreibbar()).toBe(false);
	expect(await f.lesen()).toEqual(['eins']);
	chmodSync(DATA_DIR, 0o755);
	await f.aendern((l) => void l.push('drei'));
	expect(await f.lesen()).toEqual(['eins', 'drei']);
});

test('viele Änderungen zugleich kommen alle an, und nur der Besitzer liest mit', async () => {
	const f = liste('e.json');
	await Promise.all(Array.from({ length: 30 }, (_, i) => f.aendern((l) => void l.push(String(i)))));
	expect(JSON.parse(readFileSync(ablage_pfad('e.json'), 'utf8'))).toHaveLength(30);
	expect(statSync(ablage_pfad('e.json')).mode & 0o077).toBe(0);
});
