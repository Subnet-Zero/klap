import type { RequestHandler } from './$types';
import { text } from '#lib/server/metriken';

/** Dieselben Zahlen, die Klap jede Minute nach VictoriaMetrics schickt, zum Nachsehen. */
export const GET: RequestHandler = async () =>
	new Response(await text(), { headers: { 'content-type': 'text/plain; version=0.0.4; charset=utf-8' } });
