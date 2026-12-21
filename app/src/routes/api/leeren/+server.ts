import type { RequestHandler } from './$types';
import { json } from '@sveltejs/kit';
import { leeren, sekunden_pruefen } from '#lib/server/aktionen';

export const POST: RequestHandler = async ({ request, locals }) => {
	const k = await request.json().catch(() => ({}));
	const r = await leeren(locals.benutzer!, sekunden_pruefen(k.sekunden));
	return json(r, { status: r.status });
};
