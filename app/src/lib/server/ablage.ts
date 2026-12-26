/**
 * Kleine JSON-Ablage in `DATA_DIR`. Klap hat keine Datenbank: zwei
 * Benutzer, ein paar Dutzend Schnelltexte, ein paar hundert Einträge im
 * Verlauf. Jede Datei wird einmal gelesen, im Speicher gehalten und nach
 * jeder Änderung ganz geschrieben (erst `.tmp`, dann umbenannt, damit ein
 * Absturz nie eine halbe Datei hinterlässt). Schreibvorgänge je Datei
 * laufen nacheinander.
 *
 * Was sich nicht lesen oder schreiben lässt, geht nicht verloren:
 *
 * - Eine kaputte Datei wird beiseitegelegt (`….kaputt-<Zeit>`), erst dann
 *   fängt Klap neu an. Sonst überschriebe die nächste Änderung sie.
 * - Lässt sie sich nur gerade nicht lesen (Rechte, Datenträger), gilt das
 *   nicht als leer, und beim nächsten Mal wird neu gelesen.
 * - Geändert wird eine Kopie. Sie gilt erst, wenn sie auf der Platte steht.
 */
import { mkdir, open, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { DATA_DIR } from '$app/env/private';

type Fach<T> = { wert: T | null; laden: Promise<T> | null; kette: Promise<unknown> };
const faecher = new Map<string, Fach<unknown>>();

export const ablage_pfad = (name: string) => path.join(DATA_DIR, name);

async function aufheben(name: string, warum: unknown) {
	const wohin = `${name}.kaputt-${new Date().toISOString().replace(/[:.]/g, '-')}`;
	await rename(ablage_pfad(name), ablage_pfad(wohin));
	console.error(`[ablage] ${name} ist kaputt (${(warum as Error).message}). Liegt jetzt als ${wohin} daneben, Klap fängt dort neu an.`);
}

async function schreiben(name: string, wert: unknown) {
	await mkdir(DATA_DIR, { recursive: true });
	const tmp = `${ablage_pfad(name)}.tmp`;
	// `sync`: Nach einem Stromausfall steht sonst womöglich der neue Name mit leerem Inhalt da.
	const datei = await open(tmp, 'w', 0o600);
	try {
		await datei.writeFile(JSON.stringify(wert, null, 1));
		await datei.sync();
	} finally {
		await datei.close();
	}
	await rename(tmp, ablage_pfad(name));
}

/** `umwandeln` wirft, wenn der Inhalt nicht passt. Das gilt dann als kaputt. */
export function fach<T>(name: string, anfang: () => T, umwandeln: (roh: unknown) => T = (r) => r as T) {
	const f = (faecher.get(name) ?? faecher.set(name, { wert: null, laden: null, kette: Promise.resolve() }).get(name)!) as Fach<T>;

	async function holen(): Promise<T> {
		let text: string;
		try {
			text = await readFile(ablage_pfad(name), 'utf8');
		} catch (e) {
			if ((e as NodeJS.ErrnoException).code === 'ENOENT') return (f.wert = anfang());
			throw e;
		}
		try {
			return (f.wert = umwandeln(JSON.parse(text)));
		} catch (e) {
			await aufheben(name, e);
			return (f.wert = anfang());
		}
	}

	async function lesen(): Promise<T> {
		if (f.wert !== null) return f.wert;
		return (f.laden ??= holen().finally(() => (f.laden = null)));
	}

	/** Ändern und schreiben; `tun` bekommt eine Kopie des Stands und ändert sie an Ort und Stelle. */
	async function aendern<R>(tun: (wert: T) => R | Promise<R>): Promise<R> {
		const lauf = f.kette.then(async () => {
			const neu = structuredClone(await lesen());
			const ergebnis = await tun(neu);
			await schreiben(name, neu);
			f.wert = neu;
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
		await writeFile(ablage_pfad('.probe'), String(Date.now()));
		return true;
	} catch {
		return false;
	}
}
