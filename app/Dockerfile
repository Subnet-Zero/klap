# Klap – Abbild. Wird auf dem Zielhost aus den Quellen gebaut.
FROM node:26-alpine AS bau

WORKDIR /bau
COPY package.json package-lock.json ./
RUN npm ci

COPY . .

# SvelteKit 3 prüft die Umgebung schon beim Bauen (src/env.ts). Beim Bau
# gibt es die echten Werte noch nicht, also stehen hier Platzhalter.
# Weil alle Variablen `static: false` sind, landet davon nichts im
# Bundle – der Server liest die echten beim Start und prüft sie erneut.
ENV OIDC_ISSUER=https://bau.invalid/ \
    OIDC_CLIENT_ID=bau \
    OIDC_CLIENT_SECRET=bau

RUN npm run build && npm prune --omit=dev

FROM node:26-alpine

LABEL org.opencontainers.image.title="Klap" \
      org.opencontainers.image.description="Text, Symbole und Zeichnungen auf eine Flipdot-Tafel, über Home Assistant" \
      org.opencontainers.image.source="https://github.com/Subnet-Zero/klap" \
      org.opencontainers.image.licenses="AGPL-3.0-or-later"

WORKDIR /app
ENV NODE_ENV=production \
    TZ=Europe/Berlin \
    DATA_DIR=/data

# Nicht als root: Benutzer `node` (uid 1000), dem gehört der alte
# Datenordner von flipdot-web schon.
RUN apk add --no-cache tzdata && mkdir -p /data && chown node:node /data

COPY --from=bau --chown=node:node /bau/build ./build
COPY --from=bau --chown=node:node /bau/node_modules ./node_modules
COPY --from=bau --chown=node:node /bau/package.json ./

USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD wget -qO- http://127.0.0.1:3000/gesundheit >/dev/null || exit 1

CMD ["node", "build/index.js"]
