import type { RequestHandler } from './$types';
import { error, json } from '@sveltejs/kit';
import { ordnen } from '#lib/server/schnelltexte';

export const POST: RequestHandler = async ({ request, locals }) => {
	const k = await request.json().catch(() => ({}));
	if (!Array.isArray(k.ids) || !k.ids.every((i: unknown) => typeof i === 'string')) error(400, 'Reihenfolge beschädigt.');
	return json({ schnelltexte: await ordnen(locals.benutzer!.sub, k.ids) });
};
