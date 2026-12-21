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
	import type { EinstellungenDaten } from '#lib/einstellungen';
	import { page } from '$app/state';
	import Plakette from './Plakette.svelte';

	let { data }: { data: EinstellungenDaten; neu_laden?: () => Promise<unknown> } = $props();

	const benutzer = $derived(page.data.benutzer as { anzeigename: string; benutzername: string; bild: string | null; farbe: string | null } | null);

	let abmelde_form: HTMLFormElement | undefined = $state();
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
		<li>
			<div class="zeile">
				<span class="haupt">Home Assistant</span>
				<span class="wert">{#if data.ha}verbunden{:else}<span class="fehler">antwortet nicht</span>{/if}</span>
			</div>
		</li>
		<li>
			<div class="zeile">
				<span class="haupt">Tafel</span>
				<span class="wert">{#if data.tafel}erreichbar{:else}<span class="fehler">nicht erreichbar</span>{/if}</span>
			</div>
		</li>
		<li>
			<div class="zeile">
				<span class="haupt">Ruhezeit</span>
				<span class="wert">{data.ruhe?.aktiv ? `jetzt, bis ${data.ruhe.bis}` : 'nicht jetzt'}</span>
			</div>
		</li>
		<li>
			<div class="zeile">
				<span class="haupt">Verlauf</span>
				<span class="wert">{data.verlauf} {data.verlauf === 1 ? 'Eintrag' : 'Einträge'}</span>
			</div>
		</li>
		<li>
			<div class="zeile">
				<span class="haupt">Fassung</span>
				<span class="wert">{data.fassung}</span>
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
			<button class="zeile knopf zerstoerend" type="button" onclick={() => abmelde_form?.submit()}>Abmelden</button>
		</li>
	</ul>
	<p class="fuss">Über {page.data.anbieter}.</p>
</section>

<form method="POST" action="/abmelden" bind:this={abmelde_form} hidden></form>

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
