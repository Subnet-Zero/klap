import type { LayoutLoad } from './$types';
import { holen, type Stand } from '#lib/klap.svelte';

/** Einmal beim Öffnen, für alle Bereiche. Danach hält `lib/klap.svelte.ts` den Stand frisch, ein Wechsel braucht kein Netz. */
export const load: LayoutLoad = async ({ data, fetch }) => ({ ...data, stand: data.benutzer ? await holen<Stand>('/api/stand', fetch) : null });
