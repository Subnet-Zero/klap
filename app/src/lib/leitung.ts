/**
 * Die offene Leitung zum Server (`/live`). Sie bringt das Bild der Tafel und
 * kommt von selbst wieder:
 *
 * - Antwortet der Server mit einem Fehler, etwa beim Neustart oder vom Proxy
 *   davor, gibt der Browser eine `EventSource` für immer auf. Klap fragt dann
 *   alle paar Sekunden nach und verbindet neu.
 * - Friert iOS die App ein oder wechselt das Netz, ist die Leitung tot, ohne
 *   dass es jemand sagt. Deshalb schickt der Server alle 20 Sekunden ein
 *   Lebenszeichen; bleibt es aus, wird neu verbunden.
 * - Hängt die Verbindung, etwa weil das VPN aus ist, kommt nicht einmal ein
 *   Fehler. Sie gilt deshalb erst als offen, wenn der Server sich meldet.
 * - Im Hintergrund sieht niemand zu, dann ruht sie.
 */

/** Ohne Lebenszeichen so lange, gilt die Leitung als tot. */
const STILLE_MS = 30_000;
const NOCHMAL_MS = 3000;
/** So lange darf sie weg sein, bevor es dasteht: Nach dem Aufwecken verbindet sie sich ohnehin neu. */
const WACKLER_MS = 4000;

/** Aus `onMount`. `meldung` bekommt den Text jeder Meldung, `abgemeldet` heißt: Die Sitzung gilt nicht mehr. `neu` verbindet sofort neu, `zu` räumt auf. */
export function leitung({ meldung, steht, abgemeldet }: { meldung: (text: string) => void; steht: (ja: boolean) => void; abgemeldet: () => void }): { neu: () => void; zu: () => void } {
	let quelle: EventSource | undefined;
	let zuletzt = 0;
	let takt: ReturnType<typeof setInterval> | undefined;
	let nochmal: ReturnType<typeof setTimeout> | undefined;
	let ausfall: ReturnType<typeof setTimeout> | undefined;
	/** Die laufende Nachfrage. Wer neu verbindet, hält sie an, sonst ersetzte sie die heile Leitung. */
	let frage: AbortController | undefined;

	const wackelt = () => (ausfall ??= setTimeout(() => steht(false), WACKLER_MS));
	function lebt() {
		zuletzt = Date.now();
		clearTimeout(ausfall);
		ausfall = undefined;
		steht(true);
	}

	function oeffnen() {
		clearTimeout(nochmal);
		frage?.abort();
		quelle?.close();
		const q = (quelle = new EventSource('/live'));
		zuletzt = Date.now();
		wackelt();
		q.onopen = lebt;
		q.addEventListener('puls', lebt);
		q.onmessage = (e) => {
			lebt();
			meldung(e.data);
		};
		q.onerror = () => {
			if (q !== quelle) return;
			wackelt();
			if (q.readyState === EventSource.CLOSED) nochmal = setTimeout(() => void nachfragen(), NOCHMAL_MS);
		};
	}

	/** Ist der Server wieder da? Eine `EventSource` verrät nicht, warum sie zu ist. */
	async function nachfragen() {
		const halt = (frage = new AbortController());
		const status = await fetch('/live', { signal: halt.signal, cache: 'no-store' }).then((r) => r.status, () => 0);
		// Inzwischen neu verbunden, oder die Seite ist weg.
		if (halt.signal.aborted) return;
		halt.abort();
		if (status === 200) oeffnen();
		else if (status === 401) abgemeldet();
		else nochmal = setTimeout(() => void nachfragen(), NOCHMAL_MS);
	}

	function anfangen() {
		oeffnen();
		takt = setInterval(() => Date.now() - zuletzt > STILLE_MS && oeffnen(), 5000);
	}
	function aufhoeren() {
		clearInterval(takt);
		clearTimeout(nochmal);
		clearTimeout(ausfall);
		ausfall = undefined;
		frage?.abort();
		quelle?.close();
		quelle = undefined;
	}

	const sicht = () => {
		aufhoeren();
		if (document.visibilityState === 'visible') anfangen();
	};
	const neu = () => {
		if (document.visibilityState === 'visible') oeffnen();
	};

	if (document.visibilityState === 'visible') anfangen();
	document.addEventListener('visibilitychange', sicht);
	window.addEventListener('online', neu);
	return {
		neu,
		zu: () => {
			aufhoeren();
			document.removeEventListener('visibilitychange', sicht);
			window.removeEventListener('online', neu);
		}
	};
}
