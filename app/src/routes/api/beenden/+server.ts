import type { RequestHandler } from './$types';
import { json } from '@sveltejs/kit';
import { beenden } from '#lib/server/aktionen';

export const POST: RequestHandler = async ({ request, locals }) => {
	const k = (await request.json().catch(() => null)) as { nr?: unknown } | null;
	const r = await beenden(locals.benutzer!, k?.nr);
	return json(r, { status: r.status });
};
