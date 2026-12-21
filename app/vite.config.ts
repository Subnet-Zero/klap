import { sveltekit } from '@sveltejs/kit/vite';
import adapter from '@sveltejs/adapter-node';
import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

/**
 * Seit SvelteKit 3 steht die Kit-Konfiguration hier statt in einer
 * eigenen svelte.config.js.
 */
export default defineConfig({
	plugins: [
		sveltekit({
			adapter: adapter(),
			// Klap läuft nur im Tailnet hinter dem Tailscale-Sidecar, der
			// TLS abschließt und die Originaladresse durchreicht. Die
			// Prüfung der Herkunft bleibt an (Standard).
		})
	],
	// Fassung aus package.json, sichtbar in den Einstellungen.
	define: { __FASSUNG__: JSON.stringify(version) },
	server: { host: '127.0.0.1', port: 5196 }
});
