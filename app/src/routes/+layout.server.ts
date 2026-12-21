import type { LayoutServerLoad } from './$types';
import { OIDC_NAME } from '$app/env/private';
import { farbe_von } from '#lib/server/konten';

export const load: LayoutServerLoad = async ({ locals, cookies }) => {
	// Seitenleiste ab 1100 px offen oder eingeklappt (+layout.svelte), vom Gerät gemerkt.
	const seitenleiste: 'auf' | 'zu' = cookies.get('klap_seitenleiste') === 'zu' ? 'zu' : 'auf';
	const b = locals.benutzer;
	return {
		benutzer: b
			? { sub: b.sub, anzeigename: b.anzeigename, benutzername: b.benutzername, bild: b.bild_url, farbe: farbe_von(b.benutzername) }
			: null,
		seitenleiste,
		anbieter: OIDC_NAME
	};
};
