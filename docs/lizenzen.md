# Lizenzen

Klap steht unter der **GNU Affero General Public License 3.0 oder später**
(`AGPL-3.0-or-later`, Text in [LICENSE](../LICENSE), Feld `license` in
`app/package.json`). Wer Klap verändert und anderen über das Netz anbietet,
muss ihnen den Quelltext seiner Fassung geben.

Geprüft am 2026-12-22. Alle Abhängigkeiten, die Schrift und die Symbole
vertragen sich mit der AGPL.

| Was | Lizenz |
|---|---|
| Teile der Oberfläche und der Anmeldung | aus [Styr](https://github.com/sty-re/styr) übernommen, AGPL-3.0-or-later |
| Schrift und Symbole der Tafel (`app/src/lib/tafel/daten.ts`) | aus [klap-homeassistant](https://github.com/bryggers/klap-homeassistant) erzeugt, © 2026 Jan Marienfeldt, MIT |
| Symbole der Oberfläche (`app/src/lib/symbole.ts`) | [Framework7 Icons](https://github.com/framework7io/framework7-icons) v5.0.5, © 2016 Vladimir Kharlampidi, MIT. Der Lizenztext steht im Kopf der erzeugten Datei und muss dort bleiben |
| App-Symbol und Startbilder (`app/static/`) | für Klap gezeichnet, AGPL |

Eine Schriftdatei liefert Klap nicht aus. Die Oberfläche benutzt die Schrift des
Geräts, und das Datum setzt die Tafel mit einer Schrift aus ihrer Firmware.

## Abhängigkeiten

Aus `app/package-lock.json` (Feld `license` je Paket), getrennt nach dem, was
im Abbild landet, und dem, was nur zum Bauen und Testen dient:

| Lizenz | Laufzeit (3) | Bauen und Testen (96) |
|---|---|---|
| MIT | 3: `openid-client`, `oauth4webapi`, `jose` | 77 |
| Apache-2.0 | – | 5 |
| MPL-2.0 | – | 12: `lightningcss` mit seinen Plattform-Paketen |
| ISC | – | 1: `picocolors` |
| BSD-3-Clause | – | 1: `source-map-js` |

Im Browser landen über das Bundle nur `svelte` und `@sveltejs/kit`, beide MIT.
Das Abbild darunter, `node:26-alpine`, bringt seine eigenen Lizenzen mit.

Neu prüfen, wenn eine Abhängigkeit dazukommt:

```sh
cd app
node -e "const l=require('./package-lock.json');const z={};for(const[k,p]of Object.entries(l.packages))if(k){const a=(p.dev?'dev ':'prod ')+(p.license||'UNBEKANNT');z[a]=(z[a]||0)+1}console.log(z)"
```
