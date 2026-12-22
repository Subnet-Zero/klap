<p align="center">
  <img src="docs/bilder/symbol-rund.svg" width="88" alt="Klap-Symbol">
</p>

<h1 align="center">Klap</h1>

*Klap* ist Dänisch und heißt Klappe. Davon hat unsere Flipdot-Tafel 1840 Stück, und mit der App bringt man vom Handy aus etwas darauf: Text, ein Symbol oder eine Zeichnung.
Nach 5 Minuten bis einer Stunde zeigt die Tafel wieder ihr normales Programm.

Bei uns läuft sie seit Dezember 2026. Ein fertiges Produkt ist sie nicht, und die Oberfläche gibt es nur auf Deutsch.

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

## Essen ist fertig

1. Oben in der App steht, was die Tafel gerade zeigt, bei uns meistens das Datum.
2. „Essen ist fertig“ liegt als Schnelltext bereit. Wer etwas Neues schreibt, sieht vorher Klappe für Klappe, was ankommt.
3. Ein Tipp, und an der Wand klappert es.
4. Nach 15 Minuten steht wieder das Datum da. Wer nicht warten will, tippt auf „Beenden“.

## Und sonst

- Gezeichnet wird mit dem Finger oder dem Apple Pencil.
- In der Ruhezeit klappert nichts, und eine wichtigere Meldung bleibt stehen. Klap sagt dann, dass die Nachricht nicht gezeigt wurde.
- Jede Person hat ihre eigenen Schnelltexte. Den Verlauf sehen alle, mit Name und Uhrzeit.
- Leeren geht auch, mit Rückgängig.
- Am iPad und Mac steht das Schreiben neben den Schnelltexten, und ⌘ Enter schickt ab.
- Ob Tafel und Home Assistant erreichbar sind, steht für Prometheus unter `/metrics`.

## Was man braucht

| Nötig | Wofür |
|---|---|
| Flipdot-Tafel mit der Firmware [fluepdot](https://github.com/Fluepke/fluepdot), 115 × 16 Klappen | zum Klappern |
| [Home Assistant](https://www.home-assistant.io/) mit [klap-homeassistant](https://github.com/bryggers/klap-homeassistant) | schreibt auf die Tafel und kennt Ruhezeit und Vorrang |
| Anmeldedienst mit OpenID Connect, etwa Authentik, Keycloak oder Pocket ID | eigene Konten hat Klap nicht |
| Docker und ein Proxy mit HTTPS, etwa Caddy, Traefik oder Tailscale Serve | Klap selbst spricht nur HTTP |

Wie die Apps zusammenarbeiten, steht bei [Bryggers](https://github.com/bryggers).

## Installieren

```sh
git clone https://github.com/bryggers/klap.git
cd klap/docker
cp ../app/.env.example .env && chmod 600 .env   # ausfüllen
mkdir -p data && sudo chown 1000:1000 data
docker compose up -d --build
```

Beim Anmeldedienst einen vertraulichen Client anlegen, mit der Redirect-URI `<ORIGIN>/anmelden/rueckruf` und den Scopes `openid profile email offline_access`. Wer sich dort anmelden darf, darf auch auf die Tafel schreiben.

Aus Home Assistant braucht Klap ein Langzeit-Token. Eine Datenbank braucht es nicht, Schnelltexte, Verlauf und Sitzungen liegen als JSON im Ordner `data`.

## Anleitungen

- [Alle Einstellungen](app/.env.example)
- [Tafel in Home Assistant einrichten](https://github.com/bryggers/klap-homeassistant#setup)
- [Aufbau](CLAUDE.md#aufbau)

## Entwickeln

Gebaut mit SvelteKit. Zum Entwickeln werden Tafel, Home Assistant und Anmeldung nachgespielt. Wie das geht, steht in [CLAUDE.md](CLAUDE.md#entwickeln).

## Lizenz

[AGPL-3.0-or-later](LICENSE), dazu die [Lizenzen der Abhängigkeiten](docs/lizenzen.md).
