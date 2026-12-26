/** Ersatz für `$app/env/private` in den Tests (vitest.config.ts). Jede Testdatei bekommt ihren eigenen Ordner. */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

export const DATA_DIR = mkdtempSync(path.join(tmpdir(), 'klap-test-'));
export const SCHEIN_TAFEL = false;
export const SCHEIN_RUHE = false;
export const OIDC_ISSUER = 'https://sso.test/';
export const OIDC_CLIENT_ID = 'klap-test';
export const OIDC_CLIENT_SECRET = 'nicht-geheim';
export const OIDC_NAME = 'SSO';
export const HA_TOKEN = 'test';
export const HA_INHALT_SENSOR = 'sensor.flipdot_inhalt';
export const DATUM_SCHRIFT = 'DejaVuSans12bw_bwfont';
export const PROFIL_FARBEN = 'anna=#d13438,ben=#2f9e44';
export const METRIK_URL: string | undefined = undefined;
export let HA_URL = '';
export let TAFEL_URL = '';
export function adressen_setzen(ha: string, tafel: string) {
	[HA_URL, TAFEL_URL] = [ha, tafel];
}
