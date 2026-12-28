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
über `lib/server/ablage.ts` (tmp + fsync + rename, Schreibvorgänge in Kette). Geändert
wird eine Kopie, sie gilt erst, wenn sie auf der Platte steht. Eine kaputte Datei liegt
danach als `….kaputt-<Zeit>` daneben. Lässt sich eine gerade nicht lesen, gilt sie nicht als leer.

| Datei | Was |
|---|---|
| `schnelltexte.json` | je Person (`sub`) höchstens 24, Fassung 3. Übernimmt `presets.json` der alten App einmal |
| `verlauf.json` | wer wann was, neueste zuerst, höchstens 500 |
| `benutzer.json`, `sitzungen.json` | Konten aus dem OIDC-Anbieter, Sitzungen 90 Tage (Cookie `klap_sitzung`, in der Datei nur ihr SHA-256) |

- `src/lib/tafel/raster.ts`: setzt Text und Symbol ins 115 × 16-Raster, pixelgleich zum compose-Modus der HA-Integration (`tests/raster.test.ts` vergleicht mit `tests/daten/raster-erwartet.json`). `daten.ts` ist aus der Integration erzeugt, nicht von Hand ändern.
- `src/lib/tafel/malen.ts`: Canvas mit achteckigen Klappen (an `#CFE83A`). Die leere Tafel wird je Größe einmal gemalt und dann abgedruckt, `Tafelbild.svelte` malt nur, was in Sicht ist. Vorher stand der Verlauf mit 200 Bildern sekundenlang still.
- `src/lib/server/tafel.ts`: liest die Tafel (`GET /framebuffer`) und `HA_INHALT_SENSOR` (Standard `sensor.flipdot_inhalt`), schreibt über HA (`fluepdot.draw`, Datum `fluepdot.send_text`), immer einer nach dem anderen. Was daraus wurde, schließt `ausgang()` aus dem Sensor vorher und nachher: `gezeigt`, `ruhezeit`, `vorrang`, `aus`, `tafel_weg`, `nicht_geschrieben`, `ha_weg`. **Fallstricke der Integration:** Ohne Tafel ist der Sensor `unavailable` und hat keine Zähler. Verdrängt etwas Wichtigeres die Nachricht, zählt sie das, schreibt den Sensor aber nicht neu. Sie wartet je Anfrage 8 s auf die Tafel, deshalb hat das Schreiben 30 s Zeit. „Beenden“ ist ein leeres Bild für 1 s.
- `src/lib/server/aktionen.ts`: Prüfen, Verlauf, Zähler, Live anstoßen. `leeren` gibt mit, was laut HA vorher lief (Rückgängig), auch wenn es nicht aus Klap kam. Lässt sich der Verlauf nicht schreiben, gilt die Nachricht trotzdem als gezeigt. „Beenden“ und „Rückgängig“ schicken mit `nr` die Nachricht mit, die dastand. Zeigt die Tafel inzwischen etwas anderes, bleibt es stehen (409, `abgeloest`).
- `src/lib/server/live.ts` + `/live`: SSE, alle 3 s nachfragen, solange jemand zusieht, dazu alle 20 s ein `puls`. `jetzt` ist immer von eben, daraus rechnet die Seite die Restzeit.
- `src/lib/server/metriken.ts`: jede Minute `klap_*` per POST an `METRIK_URL`, dazu `/metrics`. `/gesundheit` wartet höchstens 2 s auf Tafel und HA, sonst hielten Docker und Blackbox Klap für tot, sobald die Tafel stromlos ist.
- `src/lib/klap.svelte.ts`: Zustand im Browser (Live-Bild, Schnelltexte, Verlauf, Entwurf, Aktionen, Rückgängig). **Daten holt Klap selbst**, nicht über `load` je Seite: `routes/+layout.ts` lädt einmal `/api/stand`, danach kommt alles über `/live`, `stand_laden()` und `verlauf_laden()`. Scheitert ein Abruf, bleibt die Seite stehen, statt SvelteKits Fehlerseite zu weichen. **Auf dem Server nie in dieses Modul schreiben**, es gehört dort allen Anfragen zugleich; gerendert wird aus `page.data.stand`.
- `src/lib/doppelklick.ts`, `fallen.ts`, `umschalter.ts`: Maus und Tastatur. Ein Doppelklick gilt dem, was der erste Klick traf, eine gehaltene Taste drückt einmal, eine ins Fenster gezogene Datei ersetzt die App nicht, Pfeiltasten wechseln im Umschalter. Dieselben Dateien wie in den verwandten Apps, hängen am `<svelte:window>` in `routes/+layout.svelte`.
- `src/lib/leitung.ts`: hält `/live` offen, verbindet nach 502 und nach dem Aufwecken neu und sagt nach 4 s, wenn sie weg ist.
- Der angefangene Entwurf liegt 12 Stunden in `localStorage` (`klap-entwurf`), falls iOS die App wegräumt oder die Anmeldung abläuft.
- Zeichnen (`Schreiben.svelte`): eine Klappe ist mindestens 13 px groß, am iPhone passt deshalb nur ein Viertel der Tafel ins Bild. Ein Finger zeichnet, zwei schieben, dazu die Leiste darunter. Der Stift geht vor, der Handballen zählt nicht. Jenseits des Rands zeichnet niemand weiter, erst beim Zurückkommen wieder.
- `Seite.svelte`: Der Titel eines Bereichs steht auf der Höhe des Profilbilds, auf Unterseiten unter „‹ …“. Passt er nicht daneben, steht er darunter. Über dem Einstellungsblatt bleibt nur das Profilbild stehen und schließt es.
- Seiten: `/tafel` (Titel „Klap“, Live-Tafel, „Neue Nachricht“ am iPhone als Blatt, am iPad daneben mit klebender Vorschau, Schnelltexte, Datum/Leeren), `/verlauf`, `/einstellungen`. Offen ohne Anmeldung: `/gesundheit`, `/metrics`, Manifest, Service Worker.

Tasten: ⌘1/⌘2 Bereiche, ⌘N neue Nachricht, ⌘↩ senden, ctrl ⌘ S Seitenleiste.
Farben: Akzent hell Oliv `#4D5A00`, dunkel `#CFE83A`; Hauptknopf wie das Symbol.

## Entwickeln

```bash
cd app
npm ci
cp .env.lokal.example .env      # Schein-Tafel, Schein-Anmeldung „anna“
npm run dev                     # Port 5196
npm run check && npm test && npm run build    # Tests gegen eine nachgebaute Integration (tests/hilfe.ts)
sh werkzeuge/symbol-erzeugen.sh alle      # Symbole aus static/symbol.svg
python3 werkzeuge/startbilder-erzeugen.py # Startbilder iPhone/iPad
node --experimental-strip-types werkzeuge/symbole.ts  # Symbole nach src/lib/symbole.ts
```

`SCHEIN_TAFEL=1` spielt Tafel und HA (Datum im Normalbetrieb), `SCHEIN_RUHE=1` die Ruhezeit.

## Regeln

- Vor einem Commit müssen `npm run check`, `npm test` und `npm run build` durchlaufen.
- Home-Assistant-Token und OIDC-Secret nur in `.env`, nie in Befehlszeilen oder Logs.
- Antworten und Oberfläche auf Deutsch.
