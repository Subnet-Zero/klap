<script lang="ts">
	/**
	 * Inhalt der Einstellungen: Konto, Zustand der Anbindung, Abmelden.
	 * Aufgebaut wie die iOS-Einstellungen (gruppierte Listen). Steht als
	 * Seite (/einstellungen, iPad und Mac) und im Blatt vom Profilbild aus
	 * (iPhone, EinstellungenBlatt.svelte) – wie in Styr, Vink und Pleje.
	 *
	 * Bewusst ohne Schalter: Klap hat nichts einzustellen, was nicht beim
	 * Schreiben steht (Dauer, Ausrichtung merkt sich das Gerät).
	 */
	import { page } from '$app/state';
	import { hinweis_zeigen } from '#lib/hinweis.svelte';
	import { entwurf_vergessen, klap, verlauf_zahl, zustand } from '#lib/klap.svelte';
	import Plakette from './Plakette.svelte';

	/** Wie auf der Tafel-Seite: live, und ohne Verbindung nichts, was wie der Stand von jetzt aussieht. */
	const z = $derived(klap.verbunden ? zustand() : null);
	const eintraege = $derived(verlauf_zahl());
	const benutzer = $derived(page.data.benutzer as { anzeigename: string; benutzername: string; bild: string | null; farbe: string | null } | null);

	let meldet_ab = $state(false);
	/** Aus Code statt als Formular: Das ging in Safari verloren, wenn gleichzeitig etwas anderes lief. */
	async function abmelden() {
		if (meldet_ab) return;
		meldet_ab = true;
		const da = await fetch('/abmelden', { method: 'POST', headers: { accept: 'application/json' }, signal: AbortSignal.timeout(8000) }).then((r) => r.ok, () => false);
		if (da) {
			entwurf_vergessen();
			// `replace`: Zurück soll nicht wieder die alte Seite zeigen.
			return location.replace('/abgemeldet');
		}
		meldet_ab = false;
		hinweis_zeigen({ text: 'Keine Verbindung zu Klap. Du bist noch angemeldet.' });
	}
</script>

<!-- Kontokarte oben wie in den Einstellungen von iOS: Bild, Name,
     darunter klein, woher das Konto kommt. -->
<section class="gruppe">
	<div class="liste">
		<div class="konto">
			<Plakette anzeigename={benutzer?.anzeigename} bildUrl={benutzer?.bild ?? null} farbe={benutzer?.farbe ?? null} groesse={60} />
			<div>
				<div class="konto-name">{benutzer?.anzeigename}</div>
				<div class="konto-neben">{page.data.anbieter} · {benutzer?.benutzername}</div>
			</div>
		</div>
	</div>
</section>

<section class="gruppe">
	<h2>Zustand</h2>
	<ul class="liste">
		{#if z}
			<li>
				<div class="zeile">
					<span class="haupt">Home Assistant</span>
					<span class="wert">{#if z.ha_ok}verbunden{:else}<span class="fehler">antwortet nicht</span>{/if}</span>
				</div>
			</li>
			<li>
				<div class="zeile">
					<span class="haupt">Tafel</span>
					<span class="wert">{#if z.zeilen}erreichbar{:else}<span class="fehler">nicht erreichbar</span>{/if}</span>
				</div>
			</li>
			<li>
				<div class="zeile">
					<span class="haupt">Ruhezeit</span>
					<span class="wert">{!z.ruhe ? 'unbekannt' : z.ruhe.aktiv ? `jetzt, bis ${z.ruhe.bis}` : 'nicht jetzt'}</span>
				</div>
			</li>
		{:else}
			<li>
				<div class="zeile">
					<span class="haupt">Klap</span>
					<span class="wert"><span class="fehler">keine Verbindung</span></span>
				</div>
			</li>
		{/if}
		<li>
			<div class="zeile">
				<span class="haupt">Verlauf</span>
				<span class="wert">{eintraege} {eintraege === 1 ? 'Eintrag' : 'Einträge'}</span>
			</div>
		</li>
		<li>
			<div class="zeile">
				<span class="haupt">Fassung</span>
				<span class="wert">{__FASSUNG__}</span>
			</div>
		</li>
	</ul>
	<p class="fuss">
		Klap schreibt über Home Assistant auf die Tafel. In der Ruhezeit und während wichtigerer Meldungen (Tür, Alarm) zeigt die
		Tafel nichts aus Klap. Der Verlauf hält die letzten 500 Einträge.
	</p>
</section>

<section class="gruppe">
	<h2>Konto</h2>
	<ul class="liste">
		<li>
			<button class="zeile knopf zerstoerend" type="button" disabled={meldet_ab} onclick={abmelden}>Abmelden</button>
		</li>
	</ul>
	<p class="fuss">Über {page.data.anbieter}.</p>
</section>

<style>
	.fehler {
		color: var(--schwere-kritisch);
	}

	.konto {
		display: flex;
		align-items: center;
		gap: var(--raum-3);
		padding: var(--raum-3) var(--raum-4);
	}

	.konto-name {
		font-size: var(--titel-3);
		font-weight: 600;
	}

	.konto-neben {
		font-size: var(--unterzeile);
		color: var(--text-zweit);
	}
</style>
