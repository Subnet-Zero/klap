/** Die Leitung im Browser (`lib/leitung.ts`), mit nachgebauter `EventSource`, nachgebautem `fetch` und gestellter Uhr. */
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { leitung } from '../src/lib/leitung';

class Quelle {
	static readonly CLOSED = 2;
	static alle: Quelle[] = [];
	static offen = () => Quelle.alle.filter((q) => q.readyState !== 2);
	readyState = 0;
	onopen: (() => void) | null = null;
	onerror: (() => void) | null = null;
	onmessage: ((e: { data: string }) => void) | null = null;
	#puls = () => {};
	constructor() {
		Quelle.alle.push(this);
	}
	addEventListener(_: 'puls', tun: () => void) {
		this.#puls = tun;
	}
	close() {
		this.readyState = 2;
	}
	/* Was der Server oder das Netz tut: */
	auf() {
		this.readyState = 1;
		this.onopen?.();
	}
	puls() {
		if (this.readyState === 1) this.#puls();
	}
	sagt(data: string) {
		if (this.readyState === 1) this.onmessage?.({ data });
	}
	/** Nach einer 502 gibt der Browser auf. */
	gibt_auf() {
		this.readyState = 2;
		this.onerror?.();
	}
}
const letzte = () => Quelle.alle.at(-1)!;
const vor = (ms: number) => vi.advanceTimersByTimeAsync(ms);

let sichtbar: 'visible' | 'hidden';
let status: number;
let fragen: number;
let steht: boolean | undefined;
let meldungen: string[];
let abgemeldet: number;
let neu: () => void;
let zu: () => void;
const dokument = new EventTarget();
const fenster = new EventTarget();
Object.defineProperty(dokument, 'visibilityState', { get: () => sichtbar });
const sicht = (wie: typeof sichtbar) => {
	sichtbar = wie;
	dokument.dispatchEvent(new Event('visibilitychange'));
};

beforeEach(() => {
	vi.useFakeTimers();
	Object.assign(globalThis, { EventSource: Quelle, document: dokument, window: fenster });
	vi.stubGlobal('fetch', async () => {
		fragen++;
		if (!status) throw new TypeError('kein Netz');
		return { status };
	});
	Quelle.alle = [];
	[sichtbar, status, fragen, steht, meldungen, abgemeldet] = ['visible', 200, 0, undefined, [], 0];
	({ neu, zu } = leitung({ meldung: (t) => meldungen.push(t), steht: (ja) => (steht = ja), abgemeldet: () => abgemeldet++ }));
});
afterEach(() => {
	zu();
	expect(Quelle.offen(), 'nach dem Aufräumen bleibt nichts offen').toEqual([]);
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

test('steht sie, bringt sie Meldungen', () => {
	letzte().auf();
	letzte().sagt('eins');
	expect([steht, meldungen]).toEqual([true, ['eins']]);
});

test('ein kurzer Wackler steht nirgends, ein langer schon', async () => {
	letzte().auf();
	letzte().gibt_auf();
	await vor(3100);
	expect(steht).toBe(true);
	letzte().auf();
	await vor(2000);
	expect(steht).toBe(true);
	status = 0;
	letzte().gibt_auf();
	await vor(4100);
	expect(steht).toBe(false);
});

test('gibt der Browser auf, verbindet sie sich selbst neu, sobald der Server wieder da ist', async () => {
	letzte().auf();
	status = 502;
	letzte().gibt_auf();
	await vor(9500);
	expect([Quelle.alle.length, fragen]).toEqual([1, 3]);
	status = 200;
	await vor(3000);
	expect(Quelle.offen()).toHaveLength(1);
	letzte().auf();
	expect(steht).toBe(true);
});

test('bleibt das Lebenszeichen aus, ist sie tot, auch ohne Fehler', async () => {
	letzte().auf();
	const erste = letzte();
	for (let i = 0; i < 5; i++) {
		await vor(20_000);
		erste.puls();
	}
	expect(letzte()).toBe(erste);
	// Nach 30 s gilt sie als tot, geprüft wird alle 5 s, und 4 s darf sie wackeln.
	await vor(41_000);
	expect(letzte()).not.toBe(erste);
	expect(Quelle.offen()).toHaveLength(1);
	expect(steht).toBe(false);
});

test('kommt gleich am Anfang gar nichts, steht es nach ein paar Sekunden da', async () => {
	await vor(4100);
	expect(steht).toBe(false);
});

test('im Hintergrund ruht sie, danach ist sie neu', async () => {
	letzte().auf();
	sicht('hidden');
	expect(Quelle.offen()).toHaveLength(0);
	await vor(600_000);
	expect([Quelle.alle.length, fragen, steht]).toEqual([1, 0, true]);
	sicht('visible');
	expect(Quelle.offen()).toHaveLength(1);
});

test('gilt die Sitzung nicht mehr, sagt sie es', async () => {
	letzte().auf();
	status = 401;
	letzte().gibt_auf();
	await vor(3100);
	expect(abgemeldet).toBe(1);
});

test('auf Wunsch verbindet sie sofort neu, im Hintergrund nicht', () => {
	letzte().auf();
	neu();
	expect([Quelle.alle.length, Quelle.offen().length]).toEqual([2, 1]);
	sicht('hidden');
	neu();
	expect(Quelle.offen()).toHaveLength(0);
});

test('kommt das Netz wieder, wartet sie nicht auf die Uhr', () => {
	letzte().auf();
	fenster.dispatchEvent(new Event('online'));
	expect([Quelle.alle.length, Quelle.offen().length]).toEqual([2, 1]);
});
