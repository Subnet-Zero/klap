import type { RequestHandler } from './$types';
import { anmelden, leitung_offen } from '#lib/server/live';

/** Live-Bild der Tafel als Server-Sent Events (lib/server/live.ts). */
export const GET: RequestHandler = ({ request }) => {
	let ende = () => {};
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
			const abmelden = anmelden((z) => senden(`data: ${JSON.stringify(z)}\n\n`));
			// Lebenszeichen als Ereignis: Bleibt es aus, weiß die Seite, dass die Leitung tot ist (lib/leitung.ts).
			const puls = setInterval(() => senden('event: puls\ndata: 1\n\n'), 20_000);
			const vergessen = leitung_offen(() => ende());
			ende = () => {
				ende = () => {};
				abmelden();
				clearInterval(puls);
				vergessen();
				try {
					c.close();
				} catch {
					/* schon zu */
				}
			};
			request.signal.addEventListener('abort', () => ende());
		},
		cancel() {
			ende();
		}
	});
	return new Response(strom, {
		headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform', 'x-accel-buffering': 'no' }
	});
};
