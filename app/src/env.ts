import { defineEnvVars } from '@sveltejs/kit/env';

/**
 * Alle Umgebungsvariablen von Klap an einer Stelle, mit Prüfung beim
 * Start.
 *
 * Vorlage für die Werte: app/.env.example
 */

/** Pflichtwert: muss gesetzt und nicht leer sein. */
const pflicht = (name: string) => (wert: string | undefined) => {
	if (!wert) throw new Error(`${name} fehlt. Siehe app/.env.example`);
	return wert;
};

/** Darf fehlen – dann ist die zugehörige Funktion schlicht aus. */
const freiwillig = (wert: string | undefined) => wert || undefined;

export const variables = defineEnvVars({
	/* Ordner für Schnelltexte, Verlauf, Benutzer und Sitzungen (JSON). */
	DATA_DIR: { schema: (wert) => wert || './.lokal/daten' },

	/* Nur in `npm run dev`: angemeldet als dieser Benutzer, ohne Anmeldedienst. */
	SCHEIN_BENUTZER: { schema: freiwillig },
	/* `1` = Schein-Betrieb: keine Tafel, kein Home Assistant (lokal). */
	SCHEIN_TAFEL: { schema: (wert) => wert === '1' },
	/* `1` = im Schein-Betrieb gilt Ruhezeit. */
	SCHEIN_RUHE: { schema: (wert) => wert === '1' },

	OIDC_ISSUER: {
		description: 'Adresse des OpenID-Connect-Anbieters (Issuer), unter der /.well-known/openid-configuration liegt, z. B. https://sso.example.org/application/o/klap/',
		schema: pflicht('OIDC_ISSUER')
	},
	OIDC_CLIENT_ID: { schema: pflicht('OIDC_CLIENT_ID') },
	OIDC_CLIENT_SECRET: { schema: pflicht('OIDC_CLIENT_SECRET') },
	OIDC_NAME: {
		description: 'Name des Anmeldedienstes in der Oberfläche („Mit … anmelden“). Standard: SSO.',
		schema: (wert) => wert?.trim() || 'SSO'
	},

	/* Die Tafel (Firmware fluepdot) im Heimnetz, nur zum Lesen (Live-Bild),
	   z. B. http://192.0.2.10. Leer = kein Live-Bild. */
	TAFEL_URL: { schema: (wert) => (wert ?? '').replace(/\/$/, '') },

	/* Home Assistant, z. B. https://ha.example.org. Geschrieben wird über die
	   Integration fluepdot, damit Ruhezeit und Vorrang gelten. */
	HA_URL: { schema: (wert) => (wert ?? '').replace(/\/$/, '') },
	HA_TOKEN: { schema: freiwillig },
	/* Sensor der Integration mit dem Inhalt der Tafel und den Schreibzählern. */
	HA_INHALT_SENSOR: { schema: (wert) => wert?.trim() || 'sensor.flipdot_inhalt' },

	/* Geräteschrift für „Datum zeigen“. */
	DATUM_SCHRIFT: { schema: (wert) => wert || 'DejaVuSans12bw_bwfont' },

	/* Farbe der Plakette je Benutzername: anna=#d13438,ben=#2f9e44 */
	PROFIL_FARBEN: { schema: (wert) => wert ?? '' },

	/* Zahlen im Prometheus-Textformat, jede Minute per POST (lib/server/metriken.ts),
	   z. B. an VictoriaMetrics oder vmagent: http://metriken:8428/api/v1/import/prometheus.
	   Leer = aus. */
	METRIK_URL: { schema: freiwillig }
});
