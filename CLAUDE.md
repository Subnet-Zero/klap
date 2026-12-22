# Klap – Projektgedächtnis

Klap (dänisch *klap*: die Klappe, das Klappen) ist eine App, mit der man von
Hand etwas auf eine Flipdot-Tafel bringt: Text in ein oder zwei Zeilen mit
Ausrichtung und Symbol, eine Zeichnung, einen Schnelltext oder das Datum,
für 5, 15 oder 60 Minuten. Danach zeigt die Tafel wieder ihr normales
Programm. Geschrieben wird über Home Assistant (Integration `fluepdot`).

- Repo `Subnet-Zero/klap`, Zweig `main`, Lizenz AGPL-3.0-or-later.
- Dieses Repo ist öffentlich. **Nichts über eine konkrete Installation hineinschreiben:** keine Hostnamen, IP-Adressen, Tailnet-Namen, Personen oder Zugangsdaten. Beispiele mit `example.org`, `192.0.2.x` und Anna/Ben. Betrieb und Einspielen einer eigenen Instanz gehören in deren eigene Doku.

## Aufbau

SvelteKit 3 mit Svelte 5 und adapter-node, Gerüst nach dem Muster von [Styr](https://github.com/sty-re/styr).
**Keine Datenbank:** JSON-Dateien in `DATA_DIR` (`/data` im Container), geschrieben
über `lib/server/ablage.ts` (tmp + rename, Schreibvorgänge in Kette).

| Datei | Was |
|---|---|
| `schnelltexte.json` | je Person (`sub`) höchstens 24, Fassung 3. Übernimmt `presets.json` der alten App einmal |
| `verlauf.json` | wer wann was, neueste zuerst, höchstens 500 |
| `benutzer.json`, `sitzungen.json` | Konten aus dem OIDC-Anbieter, Sitzungen 90 Tage (Cookie `klap_sitzung`) |

- `src/lib/tafel/raster.ts`: setzt Text und Symbol ins 115 × 16-Raster, pixelgleich zum compose-Modus der HA-Integration (`tests/raster.test.ts` vergleicht mit `tests/daten/raster-erwartet.json`). `daten.ts` ist aus der Integration erzeugt, nicht von Hand ändern.
- `src/lib/tafel/malen.ts`: Canvas mit achteckigen Klappen (an `#CFE83A`).
- `src/lib/server/tafel.ts`: liest die Tafel (`GET /framebuffer`) und `HA_INHALT_SENSOR` (Standard `sensor.flipdot_inhalt`), schreibt über HA (`fluepdot.draw`, Datum `fluepdot.send_text`). Ob geschrieben wurde, zeigen die Zähler vorher und nachher: Ergebnis `gezeigt`, `ruhezeit`, `vorrang`, `tafel_weg`, `nicht_geschrieben`, `ha_weg`. „Beenden“ ist ein leeres Bild für 1 s.
- `src/lib/server/aktionen.ts`: Prüfen, Verlauf, Zähler, Live anstoßen. `leeren` gibt mit, was vorher lief (Rückgängig).
- `src/lib/server/live.ts` + `/live`: SSE, alle 3 s nachfragen, solange jemand zusieht.
- `src/lib/server/metriken.ts`: jede Minute `klap_*` per POST an `METRIK_URL`, dazu `/metrics`.
- `src/lib/klap.svelte.ts`: Zustand im Browser (Live-Bild, Schnelltexte, Entwurf, Aktionen, Rückgängig).
- Seiten: `/tafel` (Titel „Klap“, Live-Tafel, „Neue Nachricht“ am iPhone als Blatt, am iPad daneben mit klebender Vorschau, Schnelltexte, Datum/Leeren), `/verlauf`, `/einstellungen`. Offen ohne Anmeldung: `/gesundheit`, `/metrics`, Manifest, Service Worker.

Tasten: ⌘1/⌘2 Bereiche, ⌘N neue Nachricht, ⌘↩ senden, ctrl ⌘ S Seitenleiste.
Farben: Akzent hell Oliv `#4D5A00`, dunkel `#CFE83A`; Hauptknopf wie das Symbol.

## Entwickeln

```bash
cd app
npm ci
cp .env.lokal.example .env      # Schein-Tafel, Schein-Anmeldung „anna“
npm run dev                     # Port 5196
npm run check && npm test && npm run build
sh werkzeuge/symbol-erzeugen.sh alle      # Symbole aus static/symbol.svg
python3 werkzeuge/startbilder-erzeugen.py # Startbilder iPhone/iPad
node --experimental-strip-types werkzeuge/symbole.ts  # Symbole nach src/lib/symbole.ts
```

`SCHEIN_TAFEL=1` spielt Tafel und HA (Datum im Normalbetrieb), `SCHEIN_RUHE=1` die Ruhezeit.

## Regeln

- Vor einem Commit müssen `npm run check`, `npm test` und `npm run build` durchlaufen.
- Home-Assistant-Token und OIDC-Secret nur in `.env`, nie in Befehlszeilen oder Logs.
- Antworten und Oberfläche auf Deutsch.
