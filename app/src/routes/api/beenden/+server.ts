import type { RequestHandler } from './$types';
import { json } from '@sveltejs/kit';
import { beenden } from '#lib/server/aktionen';

export const POST: RequestHandler = async ({ locals }) => {
	const r = await beenden(locals.benutzer!);
	return json(r, { status: r.status });
};
