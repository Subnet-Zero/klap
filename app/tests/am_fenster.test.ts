/** Was einmal für die ganze App am Fenster hängt (routes/+layout.svelte): Beim nächsten Umbau soll es nicht still verschwinden. */
import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { umschalter_taste } from '../src/lib/umschalter';

const layout = readFileSync('src/routes/+layout.svelte', 'utf8');
const fenster = /<svelte:window([\s\S]*?)\n\/>/.exec(layout)![1];

it('gilt der zweite Klick eines Doppelklicks nur dem, was der erste traf', () => {
	expect(fenster).toContain('onclickcapture={doppelklick}');
});

it('merkt sich der Schutz, ob ein Finger drückt oder die Maus', () => {
	expect(fenster).toMatch(/onpointerdowncapture=\{\(e\) => \{\s*aufgesetzt\(e\);/);
});

it('gilt eine gehaltene Taste einmal, noch vor allem anderen', () => {
	expect(fenster).toMatch(/onkeydowncapture=\{\(e\) => \{\s*gehalten\(e\);/);
});

it('öffnet der Browser keine Datei, die hineinfällt', () => {
	for (const art of ['ondragover', 'ondrop']) expect(fenster).toContain(`${art}={nicht_oeffnen}`);
});

it('zieht der Hinweis in das oberste offene Blatt um, bevor er erscheint, und danach wieder hinaus', () => {
	const hinweis = readFileSync('src/lib/components/Hinweis.svelte', 'utf8');
	expect(hinweis).toMatch(/\$effect\.pre\(\(\) => \{\s*if \(!hinweis\.aktuell \|\| !platz\) return;\s*umziehen\(\);/);
	expect(hinweis).toMatch(/&& umziehen\(\)\) nach_vorn\(\);/);
	// Zurück an seinen Platz, nicht ans Ende der Seite: Dort fände Tab ihn erst nach der Leiste.
	expect(hinweis).toContain('else heim.after(platz);');
	expect(hinweis).toMatch(/hinweis_halten\(!!knopf\?\.matches\(':hover'\) \|\| oberstes\(\) !== hier\.closest\('dialog'\)\);/);
});

it('wählen die Pfeiltasten im Umschalter das nächste, im Kreis, und mit ⌘ nicht', () => {
	expect(layout).toMatch(/function taste\(e: KeyboardEvent\) \{\s*umschalter_taste\(e\);/);
	const gruppe = { closest: () => null, querySelectorAll: () => knoepfe };
	const knoepfe = ['true', 'false', 'false'].map((an) => ({ an, focus: vi.fn(), click: vi.fn(), getAttribute: () => an, closest: (w: string) => (w === '[role="radio"]' ? null : gruppe) }));
	for (const k of knoepfe) k.closest = ((w: string) => (w === '[role="radio"]' ? k : gruppe)) as typeof k.closest;
	const druck = (von: number, key: string, mehr = {}) => {
		const e = { key, target: knoepfe[von], preventDefault: vi.fn(), ...mehr };
		umschalter_taste(e as unknown as KeyboardEvent);
		return [e.preventDefault.mock.calls.length, ...knoepfe.map((k) => k.click.mock.calls.length)];
	};
	expect(druck(0, 'ArrowRight')).toEqual([1, 0, 1, 0]);
	expect(druck(0, 'ArrowLeft')).toEqual([1, 0, 1, 1]);
	expect(druck(0, 'ArrowRight', { metaKey: true })).toEqual([0, 0, 1, 1]);
	// Was schon gewählt ist, wird nicht noch einmal gewählt.
	expect(druck(2, 'ArrowDown')).toEqual([1, 0, 1, 1]);
});
