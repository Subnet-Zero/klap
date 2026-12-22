<p align="center">
  <img src="docs/bilder/symbol-rund.svg" width="88" alt="Klap-Symbol">
</p>

<h1 align="center">Klap</h1>

<p align="center"><b>Klappe auf, Nachricht drauf.</b><br>
Text, Symbol oder Zeichnung auf die Flipdot-Tafel,<br>
vom iPhone, iPad oder Mac, für 5 Minuten bis 1 Stunde.</p>

<p align="center">
  <a href="#betrieb">Betrieb</a> ·
  <a href="#entwickeln">Entwickeln</a> ·
  <a href="CLAUDE.md">Projektgedächtnis</a>
</p>

<table align="center">
  <tr>
    <td align="center" width="33%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/bilder/tafel-dunkel.png">
        <img src="docs/bilder/tafel-hell.png" width="170" alt="Die Tafel live, Schnelltexte und Aktionen">
      </picture><br><b>Tafel</b>
    </td>
    <td align="center" width="33%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/bilder/schreiben-dunkel.png">
        <img src="docs/bilder/schreiben-hell.png" width="170" alt="Neue Nachricht mit Vorschau, Text, Ausrichtung und Symbol">
      </picture><br><b>Neue Nachricht</b>
    </td>
    <td align="center" width="33%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/bilder/verlauf-dunkel.png">
        <img src="docs/bilder/verlauf-hell.png" width="170" alt="Verlauf: wer wann was auf die Tafel geschickt hat">
      </picture><br><b>Verlauf</b>
    </td>
  </tr>
</table>

## Was Klap kann

- **Tafel live:** Oben steht, was die Tafel gerade zeigt, mit achteckigen Klappen wie das Original, darunter wer es geschickt hat und wie lange es noch läuft. „Beenden“ gibt die Tafel sofort zurück.
- **Neue Nachricht:** ein oder zwei Zeilen, links, mittig oder rechts, mit einem Symbol davor. Die Vorschau zeigt Klappe für Klappe, was ankommt. Eine Zeile erscheint groß, zwei kleiner.
- **Zeichnen:** mit dem Finger oder dem Apple Pencil auf 115 × 16 Klappen, mit Widerrufen und „Text einfügen“ als Vorlage.
- **Schnelltexte:** Was oft auf die Tafel soll, liegt mit einem Tipp bereit. Jede Person hat ihre eigenen.
- **Verlauf:** wer wann was geschickt hat, auch was die Ruhezeit oder eine wichtigere Meldung verhindert hat. „Noch einmal zeigen“ und „Als Schnelltext sichern“ mit einem Tipp.
- **Datum und Leeren:** das Datum in der Schrift der Tafel, oder eine leere Tafel, mit Rückgängig.
- **iPad und Mac:** Seitenleiste, Schreiben neben den Schnelltexten, die große Tafel zeigt den Entwurf. ⌘N, ⌘↩, ⌘1 und ⌘2.

Klap schreibt nicht selbst auf die Tafel, sondern über die Home-Assistant-Integration
`fluepdot`. Damit gelten deren Ruhezeit und Vorrang (Tür, Alarm), und nach Ablauf
zeigt die Tafel wieder ihr normales Programm.

Klap läuft im Browser und als App auf dem Home-Bildschirm, ohne App Store.
Die Oberfläche ist deutsch.

## Was es braucht

- Eine Flipdot-Tafel mit der Firmware [fluepdot](https://github.com/Fluepke/fluepdot) (115 × 16 Klappen).
- [Home Assistant](https://www.home-assistant.io/) mit der Integration [klap-homeassistant](https://github.com/bryggers/klap-homeassistant) und einem Langzeit-Token.
- Einen Anmeldedienst mit OpenID Connect, z. B. Authentik, Keycloak oder Pocket ID. Klap spricht OIDC selbst, ein Proxy davor ist nicht nötig.
- Docker und einen Proxy mit HTTPS davor (Caddy, Traefik, Tailscale Serve …).

## Betrieb

```sh
git clone https://github.com/bryggers/klap.git
cd klap/docker
cp ../app/.env.example .env && chmod 600 .env   # ausfüllen
mkdir -p data && sudo chown 1000:1000 data
docker compose up -d --build
curl -s http://127.0.0.1:3000/gesundheit        # ok
```

Beim Anmeldedienst einen vertraulichen OIDC-Client anlegen, Redirect-URI
`<ORIGIN>/anmelden/rueckruf`, Scopes `openid profile email offline_access`.
Wer sich dort anmelden darf, darf auch Klap benutzen. Klap führt keine
eigene Benutzerliste.

| Thema | Wo |
|---|---|
| Alle Einstellungen | [app/.env.example](app/.env.example) |
| Compose-Datei | [docker/docker-compose.yml](docker/docker-compose.yml) |
| Aufbau der App | [CLAUDE.md](CLAUDE.md) |

Klap braucht keine Datenbank. Schnelltexte, Verlauf (höchstens 500 Einträge)
und Sitzungen liegen als JSON im Ordner `data`. Ist `METRIK_URL` gesetzt,
meldet Klap jede Minute im Prometheus-Textformat, ob Tafel und Home Assistant
erreichbar sind. Dieselben Zahlen stehen unter `/metrics`.

## Entwickeln

Klap ist eine SvelteKit-App. Zum Entwickeln braucht es weder die Tafel noch
Home Assistant noch einen Anmeldedienst: Eine Schein-Tafel spielt beides,
eine Schein-Anmeldung meldet als „anna“ an.

```sh
cd app
npm ci
cp .env.lokal.example .env
npm run dev             # http://127.0.0.1:5196
```

Vor einem Commit müssen `npm run check`, `npm test` und `npm run build`
durchlaufen. Der Test prüft, dass Text und Symbole pixelgleich zur
Integration gesetzt werden.

| Ordner | Inhalt |
|---|---|
| [app/](app/) | Die App: SvelteKit, Raster und Schrift der Tafel, Tests, Dockerfile |
| [docker/](docker/) | Compose-Datei |
| [docs/](docs/) | Bilder für dieses README |

## Lizenz

[GNU Affero General Public License v3.0](LICENSE).

Schrift und Symbole der Tafel stammen aus der Integration
[klap-homeassistant](https://github.com/bryggers/klap-homeassistant) (MIT), die Tafel
selbst läuft mit der Firmware [fluepdot](https://github.com/Fluepke/fluepdot).
Die Symbole der Oberfläche stammen aus
[Framework7 Icons](https://github.com/framework7io/framework7-icons) (MIT).
Gestaltung und Gerüst folgen [Styr](https://github.com/sty-re/styr).
