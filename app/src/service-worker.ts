/// <reference types="@sveltejs/kit" />
/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />

/**
 * Service Worker von Klap: kein Zwischenspeicher
 * und keine Mitteilungen. Ein altes Bild der Tafel ohne Netz wäre
 * falsch, und senden geht ohne Netz ohnehin nicht.
 *
 * Genau das sagt Klap auch: Scheitert das Öffnen einer
 * Seite am Netz, kommt statt Safaris Fehlerseite eine eigene, im Stil
 * der App, ohne alten Stand. Sie versucht es von selbst wieder, sobald
 * das Netz zurück ist.
 *
 * SvelteKit meldet ihn selbst an; der Weg `/service-worker.js` ist in
 * hooks.server.ts offen.
 */
const sw = self as unknown as ServiceWorkerGlobalScope;

sw.addEventListener('install', () => {
	void sw.skipWaiting();
});

sw.addEventListener('activate', (event) => {
	event.waitUntil(sw.clients.claim());
});

const OHNE_NETZ = `<!doctype html>
<html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" media="(prefers-color-scheme: light)" content="#f2f2f7">
<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#000000">
<title>Keine Verbindung – Klap</title>
<style>
:root{color-scheme:light dark;--grund:#f2f2f7;--text:#000;--zweit:#6c6c70;--akzent:#111113;--auf:#cfe83a;--flaeche:#fff}
@media (prefers-color-scheme:dark){:root{--grund:#000;--text:#fff;--zweit:#98989f;--akzent:#cfe83a;--auf:#111113;--flaeche:#1c1c1e}}
html,body{margin:0;height:100%;background:var(--grund);color:var(--text);font:-apple-system-body;font-family:-apple-system,BlinkMacSystemFont,system-ui,sans-serif}
main{min-height:100%;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:12px;padding:max(24px,env(safe-area-inset-top)) 32px max(24px,env(safe-area-inset-bottom))}
svg{width:56px;height:56px;color:var(--zweit)}
h1{font-size:1.4em;margin:8px 0 0}
p{margin:0;color:var(--zweit);max-width:22rem;line-height:1.4}
button{margin-top:12px;min-height:44px;padding:0 24px;border:0;border-radius:999px;background:var(--akzent);color:var(--auf);font:inherit;font-weight:600}
button:active{opacity:.6}
</style></head>
<body><main>
<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M2 8.5a15 15 0 0 1 20 0M5 12a10 10 0 0 1 14 0M8.5 15.5a5 5 0 0 1 7 0"/><circle cx="12" cy="19" r="1" fill="currentColor"/><path d="M3 3l18 18"/></svg>
<h1>Keine Verbindung</h1>
<p>Klap erreicht den Server gerade nicht, deshalb steht hier kein alter Stand.</p>
<button onclick="location.reload()">Erneut versuchen</button>
</main>
<script>addEventListener('online',()=>location.reload());const nachsehen=()=>navigator.onLine&&fetch('/gesundheit',{cache:'no-store'}).then(a=>a.ok&&location.reload()).catch(()=>{});for(const s of [1,3,6])setTimeout(nachsehen,s*1000);setInterval(nachsehen,15000)</script>
</body></html>`;

const ohne_netz = () => new Response(OHNE_NETZ, { status: 503, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
/** Klap kennzeichnet alle seine Antworten (hooks.server.ts), auch Fehler beim Anmelden. Ohne das Zeichen antwortet der Proxy davor, weil Klap gerade neu startet. Seine leere Seite bliebe in der App für immer stehen. */
const vom_proxy = (a: Response) => [502, 503, 504].includes(a.status) && !a.headers.has('x-klap');

sw.addEventListener('fetch', (event) => {
	const anfrage = event.request;
	if (anfrage.mode !== 'navigate' || anfrage.method !== 'GET') return;
	if (new URL(anfrage.url).origin !== sw.location.origin) return;
	event.respondWith(fetch(anfrage).then((a) => (vom_proxy(a) ? ohne_netz() : a), ohne_netz));
});
