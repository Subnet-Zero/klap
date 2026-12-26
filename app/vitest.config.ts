import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const hier = (p: string) => fileURLToPath(new URL(p, import.meta.url));

/** Eigene Konfiguration ohne das SvelteKit-Plugin. Tafel und Home Assistant sind nachgebaut (tests/hilfe.ts), nichts geht nach draußen. */
export default defineConfig({
	// tsconfig.json erbt von $app/tsconfig, das nur das SvelteKit-Plugin kennt.
	oxc: { tsconfig: false } as never,
	resolve: {
		alias: {
			'#lib': hier('./src/lib'),
			'$app/env/private': hier('./tests/umgebung.ts')
		}
	},
	test: { include: ['tests/**/*.test.ts'], env: { TZ: 'Europe/Berlin' }, testTimeout: 15_000 }
});
