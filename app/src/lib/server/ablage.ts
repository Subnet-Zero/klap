/**
 * Kleine JSON-Ablage in `DATA_DIR`. Klap hat keine Datenbank: zwei
 * Benutzer, ein paar Dutzend Schnelltexte, ein paar hundert Einträge im
 * Verlauf. Jede Datei wird einmal gelesen, im Speicher gehalten und nach
 * jeder Änderung ganz geschrieben (erst `.tmp`, dann umbenannt, damit ein
 * Absturz nie eine halbe Datei hinterlässt). Schreibvorgänge je Datei
 * laufen nacheinander.
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { DATA_DIR } from '$app/env/private';

type Fach<T> = { wert: T | null; laden: Promise<T> | null; kette: Promise<unknown> };
const faecher = new Map<string, Fach<unknown>>();

export const ablage_pfad = (name: string) => path.join(DATA_DIR, name);

export function fach<T>(name: string, anfang: () => T, umwandeln: (roh: unknown) => T = (r) => r as T) {
	const f = (faecher.get(name) ?? faecher.set(name, { wert: null, laden: null, kette: Promise.resolve() }).get(name)!) as Fach<T>;

	async function lesen(): Promise<T> {
		if (f.wert !== null) return f.wert;
		f.laden ??= (async () => {
			try {
				f.wert = umwandeln(JSON.parse(await readFile(ablage_pfad(name), 'utf8')));
			} catch (e) {
				if ((e as NodeJS.ErrnoException).code !== 'ENOENT') console.error(`[ablage] ${name} nicht lesbar:`, (e as Error).message);
				f.wert = anfang();
			}
			return f.wert;
		})();
		return f.laden;
	}

	/** Ändern und schreiben; `tun` bekommt den Stand und ändert ihn an Ort und Stelle. */
	async function aendern<R>(tun: (wert: T) => R | Promise<R>): Promise<R> {
		const lauf = f.kette.then(async () => {
			const wert = await lesen();
			const ergebnis = await tun(wert);
			await mkdir(DATA_DIR, { recursive: true });
			const tmp = `${ablage_pfad(name)}.tmp`;
			await writeFile(tmp, JSON.stringify(wert, null, 1));
			await rename(tmp, ablage_pfad(name));
			return ergebnis;
		});
		f.kette = lauf.catch(() => undefined);
		return lauf;
	}

	return { lesen, aendern };
}

/** Lässt sich in `DATA_DIR` schreiben? Für /gesundheit. */
export async function schreibbar(): Promise<boolean> {
	try {
		await mkdir(DATA_DIR, { recursive: true });
		const p = ablage_pfad('.probe');
		await writeFile(p, String(Date.now()));
		return true;
	} catch {
		return false;
	}
}
