import type { Benutzer } from '#lib/server/konten';

declare global {
	const __FASSUNG__: string;
	namespace App {
		interface Locals {
			benutzer?: Benutzer;
		}
		interface Error {
			message: string;
		}
		interface PageState {
			/** Einstellungsblatt offen (flaches Routing, EinstellungenBlatt.svelte). */
			einstellungen?: boolean;
			/** Blatt „Neue Nachricht“ offen (iPhone). */
			schreiben?: boolean;
		}
	}
}

export {};
