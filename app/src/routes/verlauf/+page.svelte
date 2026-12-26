<script lang="ts">
	/**
	 * Bereich „Verlauf“: was wann von wem auf die Tafel sollte, nach Tagen,
	 * die neuesten oben. Auch was die Ruhezeit oder eine wichtigere Meldung
	 * verhindert hat. Für alle im Haus gleich, die Tafel gehört allen.
	 *
	 * Ein Tipp auf einen Eintrag: noch einmal zeigen, als Schnelltext
	 * sichern oder im Entwurf weiterbearbeiten (Aktionsblatt).
	 */
	import { untrack } from 'svelte';
	import { browser } from '$app/env';
	import { goto, pushState } from '$app/navigation';
	import Seite from '#lib/components/Seite.svelte';
	import Tafelbild from '#lib/components/Tafelbild.svelte';
	import EinstellungenKnopf from '#lib/components/EinstellungenKnopf.svelte';
	import Aktionsblatt, { type Aktion } from '#lib/components/Aktionsblatt.svelte';
	import { als_blatt } from '#lib/einstellungen';
	import { DAUERN, datum_zeigen, dauer_text, entwurf_laden, klap, restzeit, schnelltext_sichern, sperre, verlauf_laden, zeilen_senden, type Eintrag } from '#lib/klap.svelte';
	import { tag_name, tag_schluessel, uhrzeit } from '#lib/zeit';

	let { data } = $props();

	untrack(() => {
		if (browser && data.verlauf) klap.verlauf = data.verlauf;
	});
	const daten = $derived(browser ? klap.verlauf : data.verlauf);
	const eintraege = $derived(daten?.eintraege ?? []);

	const ARTEN: Record<string, string> = {
		text: 'Text',
		zeichnung: 'Zeichnung',
		schnelltext: 'Schnelltext',
		datum: 'Datum',
		leer: 'Tafel geleert'
	};

	const ERGEBNISSE: Record<string, string> = {
		ruhezeit: 'Ruhezeit, nicht gezeigt',
		vorrang: 'Wichtigere Meldung lief, nicht gezeigt',
		aus: 'Anzeige aus, nicht gezeigt',
		tafel_weg: 'Tafel nicht erreichbar',
		nicht_geschrieben: 'Nicht angezeigt',
		ha_weg: 'Home Assistant weg'
	};

	/** Nur die neueste gezeigte Nachricht kann noch laufen; jede neue löst die vorige ab. */
	const neueste = $derived(eintraege.find((e) => e.ergebnis === 'gezeigt')?.id);

	function zeile2(e: Eintrag) {
		void klap.minute;
		if (e.ergebnis !== 'gezeigt') return ERGEBNISSE[e.ergebnis] ?? e.ergebnis;
		const art = ARTEN[e.art] ?? e.art;
		if (e.beendet_um) return `${art} · beendet`;
		const ende = Date.parse(e.um) + e.sekunden * 1000;
		const laeuft = ende > Date.now() + klap.versatz;
		if (laeuft && e.id === neueste) return `${art} · läuft ${restzeit(ende)}`;
		if (laeuft) return `${art} · abgelöst`;
		return `${art} · ${dauer_text(e.sekunden)}`;
	}

	const tage = $derived.by(() => {
		// Bleibt die Seite über Mitternacht offen, wird aus „Heute“ „Gestern“.
		void klap.minute;
		const gruppen: { tag: string; name: string; eintraege: Eintrag[] }[] = [];
		for (const e of eintraege) {
			const tag = tag_schluessel(e.um);
			if (gruppen.at(-1)?.tag !== tag) gruppen.push({ tag, name: tag_name(e.um), eintraege: [] });
			gruppen.at(-1)!.eintraege.push(e);
		}
		return gruppen;
	});

	/* Frisch, sobald sich auf der Tafel etwas tut, und wenn die Verbindung wieder steht. */
	let letzte: string | undefined;
	$effect(() => {
		if (!klap.verbunden) return void (letzte = '');
		const s = JSON.stringify(klap.zustand?.nachricht ?? null);
		if (letzte !== undefined && s !== letzte) void verlauf_laden();
		letzte = s;
	});

	/* Kam beim Öffnen nichts an, gleich noch einmal, dann in immer größeren Abständen. */
	const fehlt = $derived(!daten);
	$effect(() => {
		if (!fehlt) return;
		let uhr: ReturnType<typeof setTimeout> | undefined;
		let vorbei = false;
		const nochmal = async (pause: number) => {
			if ((await verlauf_laden()) || vorbei) return;
			uhr = setTimeout(() => void nochmal(Math.min(20_000, pause * 2)), pause);
		};
		void nochmal(2000);
		return () => {
			vorbei = true;
			clearTimeout(uhr);
		};
	});

	let gewaehlt = $state<Eintrag | null>(null);

	async function nochmal(e: Eintrag, sekunden: number) {
		gewaehlt = null;
		// Beim Datum das von heute, nicht das Bild von damals.
		if (e.art === 'datum') await datum_zeigen(sekunden);
		else await zeilen_senden(e.art === 'schnelltext' || e.art === 'text' ? e.art : 'zeichnung', e.zeilen!, e.bezeichnung, e.entwurf ?? null, sekunden);
		// Auch wenn es nicht gezeigt wurde, steht es im Verlauf.
		await verlauf_laden();
	}

	const aktionen: Aktion[] = $derived.by(() => {
		const e = gewaehlt;
		if (!e || !tippbar(e)) return [];
		const liste: Aktion[] = sperre() ? [] : DAUERN.map((d) => ({ text: `Noch einmal zeigen, ${d.text}`, tun: () => void nochmal(e, d.sekunden) }));
		if (e.art !== 'datum') {
			liste.push({
				text: 'Als Schnelltext sichern',
				tun: () => {
					gewaehlt = null;
					void schnelltext_sichern(e.zeilen!, e.bezeichnung, e.entwurf ?? null);
				}
			});
			liste.push({
				text: 'Im Entwurf öffnen',
				tun: async () => {
					gewaehlt = null;
					entwurf_laden(e.entwurf, e.zeilen);
					await goto('/tafel');
					if (als_blatt()) pushState('', { schreiben: true });
				}
			});
		}
		return liste;
	});

	const tippbar = (e: Eintrag) => e.art === 'datum' || (!!e.zeilen && e.art !== 'leer');
</script>

<svelte:head><title>Verlauf – Klap</title></svelte:head>

<Seite titel="Verlauf">
	{#snippet rechts()}
		<EinstellungenKnopf />
	{/snippet}

	{#if !klap.verbunden && daten}
		<p class="band">Keine Verbindung. Das ist der Stand von {uhrzeit(klap.stand_um)}.</p>
	{/if}

	{#if !daten}
		<div class="leer">
			<p>Keine Verbindung zu Klap.</p>
			<p class="neben">Der Verlauf kommt, sobald sie wieder steht.</p>
		</div>
	{:else if eintraege.length === 0}
		<div class="leer">
			<p>Noch nichts auf der Tafel gewesen.</p>
			<p class="neben">Was du oder jemand anders aus Klap schickt, steht dann hier.</p>
		</div>
	{/if}

	{#each tage as t (t.tag)}
		<section class="gruppe">
			<h2>{t.name}</h2>
			<ul class="liste">
				{#each t.eintraege as e (e.id)}
					<li>
						<button type="button" class="zeile eintrag" class:still={!tippbar(e)} disabled={!tippbar(e)} onclick={() => (gewaehlt = e)}>
							<span class="bild" class:fehlgeschlagen={e.ergebnis !== 'gezeigt'}>
								{#if e.zeilen}
									<Tafelbild zeilen={e.zeilen} klein beschriftung={e.bezeichnung} />
								{:else}
									<span class="nur-text">{e.bezeichnung}</span>
								{/if}
							</span>
							<span class="inhalt">
								<span class="haupt">{e.von}</span>
								<span class="neben" class:warnung={e.ergebnis !== 'gezeigt'}>{zeile2(e)}</span>
							</span>
							<span class="wert zeit">{uhrzeit(e.um)}</span>
						</button>
					</li>
				{/each}
			</ul>
		</section>
	{/each}

	{#if daten && daten.gesamt > eintraege.length}
		<p class="fuss-ende">Ältere Einträge ({daten.gesamt - eintraege.length}) bleiben gespeichert, stehen aber nicht hier.</p>
	{/if}
</Seite>

<Aktionsblatt
	offen={!!gewaehlt && aktionen.length > 0}
	nachricht={gewaehlt ? `„${gewaehlt.bezeichnung}“ von ${gewaehlt.von}, ${uhrzeit(gewaehlt.um)} Uhr` : undefined}
	{aktionen}
	onabbrechen={() => (gewaehlt = null)}
/>

<style>
	.eintrag {
		cursor: pointer;
		--trenner-links: calc(var(--raum-4) + 104px + var(--raum-3));
	}

	.eintrag.still {
		cursor: default;
	}

	.bild {
		flex: none;
		width: 104px;
	}

	.bild.fehlgeschlagen {
		opacity: 0.5;
	}

	.nur-text {
		display: grid;
		place-items: center;
		aspect-ratio: 115 / 16;
		padding: 4px;
		border-radius: 7px;
		background: #0b0b0c;
		color: #cfe83a;
		font-size: var(--fussnote);
		box-sizing: content-box;
		width: calc(100% - 8px);
	}

	.inhalt {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.haupt {
		font-weight: 600;
	}

	.neben {
		display: -webkit-box;
		-webkit-line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}

	.neben.warnung {
		color: var(--schwere-warnung);
	}

	.zeit {
		font-size: var(--unterzeile);
		font-variant-numeric: tabular-nums;
		align-self: flex-start;
		padding-top: 2px;
	}

	.leer {
		padding: var(--raum-6) var(--raum-4);
		text-align: center;
	}

	.leer p {
		margin: 0 0 var(--raum-1);
	}

	.leer .neben {
		color: var(--text-zweit);
		font-size: var(--unterzeile);
		white-space: normal;
	}

	.fuss-ende {
		text-align: center;
		font-size: var(--fussnote);
		color: var(--text-zweit);
	}

	@media (min-width: 768px) and (min-height: 500px) {
		.bild {
			width: 150px;
		}
		.eintrag {
			--trenner-links: calc(var(--raum-4) + 150px + var(--raum-3));
		}
	}
</style>
