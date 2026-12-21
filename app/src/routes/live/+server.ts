import type { RequestHandler } from './$types';
import { anmelden } from '#lib/server/live';

/** Live-Bild der Tafel als Server-Sent Events (lib/server/live.ts). */
export const GET: RequestHandler = ({ request }) => {
	let abmelden = () => {};
	let puls: ReturnType<typeof setInterval> | undefined;
	const strom = new ReadableStream({
		start(c) {
			const enc = new TextEncoder();
			const senden = (t: string) => {
				try {
					c.enqueue(enc.encode(t));
				} catch {
					/* schon zu */
				}
			};
			senden('retry: 3000\n\n');
			abmelden = anmelden((z) => senden(`data: ${JSON.stringify(z)}\n\n`));
			// Kommentarzeile, damit Proxys die Verbindung nicht für tot halten.
			puls = setInterval(() => senden(': puls\n\n'), 20_000);
			request.signal.addEventListener('abort', () => {
				abmelden();
				clearInterval(puls);
				try {
					c.close();
				} catch {
					/* schon zu */
				}
			});
		},
		cancel() {
			abmelden();
			clearInterval(puls);
		}
	});
	return new Response(strom, {
		headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform', 'x-accel-buffering': 'no' }
	});
};
