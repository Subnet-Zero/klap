import type { RequestHandler } from './$types';
import { error, json } from '@sveltejs/kit';
import { koerper } from '#lib/server/aktionen';
import { ordnen } from '#lib/server/schnelltexte';

export const POST: RequestHandler = async ({ request, locals }) => {
	const k = await koerper(request);
	if (!Array.isArray(k.ids) || !k.ids.every((i: unknown) => typeof i === 'string')) error(400, 'Reihenfolge beschädigt.');
	return json({ schnelltexte: await ordnen(locals.benutzer!.sub, k.ids) });
};
