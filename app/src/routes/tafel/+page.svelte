<script lang="ts">
	/**
	 * Bereich „Tafel“: oben das Live-Bild, darunter die eigenen
	 * Schnelltexte zum Antippen und die Aktionen der Tafel.
	 *
	 * Am iPhone entsteht eine neue Nachricht im Blatt (Stift oben rechts,
	 * wie „Neue Mail“), mit eigener Vorschau, die beim Scrollen stehen
	 * bleibt. Am iPad und Mac steht das Schreiben neben den Schnelltexten,
	 * die große Tafel zeigt dann den Entwurf, sobald er verändert ist.
	 */
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { pushState } from '$app/navigation';
	import Seite from '#lib/components/Seite.svelte';
	import Symbol from '#lib/components/Symbol.svelte';
	import Tafelbild from '#lib/components/Tafelbild.svelte';
	import Schreiben from '#lib/components/Schreiben.svelte';
	import Formblatt from '#lib/components/Formblatt.svelte';
	import Aktionsblatt, { type Aktion } from '#lib/components/Aktionsblatt.svelte';
	import EinstellungenKnopf from '#lib/components/EinstellungenKnopf.svelte';
	import { als_blatt } from '#lib/einstellungen';
	import { uhrzeit } from '#lib/zeit';
	import {
		DAUERN,
		aktuell,
		datum_zeigen,
		dauer_text,
		entwurf,
		entwurf_laden,
		entwurf_senden,
		klap,
		nachricht_beenden,
		restzeit,
		schnelltext_loeschen,
		schnelltexte,
		sperre,
		tafel_leeren,
		zeilen_senden,
		zustand,
		type Schnelltext
	} from '#lib/klap.svelte';

	let breit = $state(false);
	/** So hoch klebt die Tafel oben. Was die Tastatur mit Tab ins Bild holt, soll nicht darunter liegen (app.css › html). */
	let kopf_hoehe = $state(0);
	$effect(() => {
		if (!breit) return;
		const stil = document.documentElement.style;
		stil.setProperty('--tafel-klebt', `${kopf_hoehe}px`);
		return () => stil.removeProperty('--tafel-klebt');
	});
	onMount(() => {
		const m = matchMedia('(max-width: 767.98px), (max-height: 499.98px)');
		const pruefen = () => (breit = !m.matches);
		pruefen();
		m.addEventListener('change', pruefen);
		return () => m.removeEventListener('change', pruefen);
	});

	const z = $derived(zustand());
	const liste = $derived(schnelltexte());
	const a = $derived(aktuell());
	/** Am iPad zeigt die große Tafel den Entwurf, solange er verändert und nicht leer ist. Nach dem Senden wieder die Tafel selbst. */
	const vorschau = $derived(breit && !a.leer && entwurf.veraendert);
	const gesperrt = $derived(sperre());

	const status = $derived.by((): { text: string; ansage?: string; beenden: boolean } => {
		if (!klap.verbunden) return { text: z ? `Keine Verbindung. Das Bild ist von ${uhrzeit(klap.stand_um)}.` : 'Keine Verbindung zu Klap.', beenden: false };
		if (!z) return { text: 'Lade …', beenden: false };
		if (!z.ha_ok) return { text: 'Home Assistant antwortet nicht. Senden geht gerade nicht.', beenden: false };
		if (!z.zeilen) return { text: 'Die Tafel ist nicht erreichbar. Hat sie Strom und WLAN?', beenden: false };
		if (z.nachricht) {
			const b = z.nachricht.bezeichnung;
			const was = b === 'Leer' ? 'Geleert' : b === 'Datum' ? 'Datum' : b ? `„${b}“` : 'Eine Nachricht';
			const von = z.nachricht.von ? ` von ${z.nachricht.von}` : '';
			return { text: `${was}${von} · ${restzeit(z.nachricht.laeuft_ab)}`, ansage: `${was}${von}`, beenden: !z.nachricht.wichtig };
		}
		if (z.ruhe?.aktiv) return { text: 'Zeigt noch, was vor der Ruhezeit kam.', beenden: false };
		return { text: z.beschreibung ? `Normales Programm · ${z.beschreibung.replace(/^Datum: /, '')}` : 'Normales Programm', beenden: false };
	});

	const beschriftung = $derived(vorschau ? `Vorschau: ${a.bezeichnung}` : `Tafel. ${status.text}`);

	/* --- Blatt „Neue Nachricht“ (iPhone) ------------------------------- */
	const schreibt = $derived(!breit && !!page.state.schreiben);
	let erstes_feld: HTMLInputElement | undefined = $state();
	let blatt_feld: HTMLInputElement | undefined = $state();

	/** `behalten`: den Entwurf so öffnen, wie er ist, auch eine Zeichnung. */
	function schreiben_oeffnen(behalten = false) {
		klap.fehler = null;
		if (als_blatt()) {
			if (!page.state.schreiben) pushState('', { schreiben: true });
			// Wie „Neue Mail“: gleich tippen können, wenn es Text wird.
			if (entwurf.art === 'text') setTimeout(() => blatt_feld?.focus(), 350);
		} else {
			if (!behalten) entwurf.art = 'text';
			if (entwurf.art === 'text') setTimeout(() => erstes_feld?.focus(), 0);
		}
	}

	function blatt_zu() {
		if (page.state.schreiben) history.back();
	}

	async function senden() {
		if (await entwurf_senden()) blatt_zu();
	}

	/* --- Schnelltexte ------------------------------------------------- */
	let bearbeiten = $state(false);
	let gewaehlt = $state<Schnelltext | null>(null);

	function schnelltext_tippen(s: Schnelltext) {
		if (bearbeiten) return;
		void zeilen_senden('schnelltext', s.zeilen, s.bezeichnung, s.entwurf);
	}

	/* Langer Druck (am Mac Rechtsklick): mehr Möglichkeiten im Aktionsblatt. */
	let druck: ReturnType<typeof setTimeout> | undefined;
	let lang_gedrueckt = false;
	let druck_ort = { x: 0, y: 0 };
	function druck_beginnt(s: Schnelltext, e: PointerEvent) {
		lang_gedrueckt = false;
		// Auch ein zweiter Finger setzt neu an: Sonst liefe die Zeit des ersten weiter, und niemand hielte sie mehr an.
		clearTimeout(druck);
		if (e.pointerType === 'mouse' || !e.isPrimary) return;
		druck_ort = { x: e.clientX, y: e.clientY };
		druck = setTimeout(() => {
			lang_gedrueckt = true;
			navigator.vibrate?.(10);
			gewaehlt = s;
		}, 480);
	}
	const druck_endet = () => clearTimeout(druck);
	/** Wer den Finger bewegt, rollt oder zieht die Seite und hält nicht. */
	function druck_bewegt(e: PointerEvent) {
		if (Math.hypot(e.clientX - druck_ort.x, e.clientY - druck_ort.y) > 10) druck_endet();
	}

	const aktionen_schnelltext: Aktion[] = $derived(
		gewaehlt
			? [
					...DAUERN.map((d) => ({
						text: `Zeigen, ${d.text}`,
						tun: () => {
							const s = gewaehlt!;
							gewaehlt = null;
							void zeilen_senden('schnelltext', s.zeilen, s.bezeichnung, s.entwurf, d.sekunden);
						}
					})),
					{
						text: 'Im Entwurf öffnen',
						tun: () => {
							const s = gewaehlt!;
							gewaehlt = null;
							entwurf_laden(s.entwurf, s.zeilen);
							schreiben_oeffnen(true);
						}
					},
					{
						text: 'Löschen',
						zerstoerend: true,
						tun: () => {
							const s = gewaehlt!;
							gewaehlt = null;
							void schnelltext_loeschen(s);
						}
					}
				]
			: []
	);

	/* --- Tafel leeren mit Rückfrage ---------------------------------- */
	let leeren_fragen = $state(false);

	function taste(e: KeyboardEvent) {
		if (document.querySelector('dialog[open]') && !schreibt) return;
		if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'n') {
			e.preventDefault();
			schreiben_oeffnen();
		} else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
			e.preventDefault();
			if (!gesperrt && !a.leer) void senden();
		}
	}
</script>

<svelte:head><title>Klap</title></svelte:head>
<svelte:window onkeydown={taste} />

<Seite titel="Klap" weit={breit}>
	{#snippet rechts()}
		<EinstellungenKnopf />
	{/snippet}

	<p class="worum">
		Schreibt etwas auf die Flipdot-Tafel: Text, Symbol oder Zeichnung, für 5 Minuten bis 1 Stunde. Danach
		zeigt sie wieder ihr normales Programm.
	</p>

	{#if z?.ruhe?.aktiv}
		<p class="band ruhe"><Symbol name="ruhe" gefuellt groesse="1.2em" /><span>Ruhezeit bis {z.ruhe.bis}. Die Tafel schreibt jetzt nicht.</span></p>
	{/if}

	<section class="tafelkopf" class:breit aria-label="Die Tafel" bind:offsetHeight={kopf_hoehe}>
		<Tafelbild zeilen={vorschau ? null : (z?.zeilen ?? null)} raster={vorschau ? a.raster : null} {beschriftung} gedimmt={!vorschau && ((!!z && !z.zeilen) || !klap.verbunden)} />
		<!-- Eigens für VoiceOver und ohne die Restzeit: Sonst läse es sie jede Minute vor. -->
		<p class="nur-vorlesen" role="status">{status.ansage ?? status.text}</p>
		<div class="status">
			<p>
				{#if vorschau}<strong>Vorschau</strong>{' · '}{/if}{status.text}
			</p>
			{#if status.beenden}
				<!-- Kommt eine andere Nachricht, während man drückt, ist es ein neuer Knopf, und das Loslassen gilt nicht mehr. -->
				{#key z?.nachricht?.nr}
					<button type="button" class="link" disabled={!!gesperrt} onclick={() => void nachricht_beenden()}>Beenden</button>
				{/key}
			{/if}
		</div>
	</section>

	{#if !breit}
		<button type="button" class="senden neu" onclick={() => schreiben_oeffnen()}>
			<Symbol name="schreiben" groesse="1.2em" />Neue Nachricht
		</button>
	{/if}

	<div class="spalten" class:breit>
		{#if breit}
			<section class="gruppe schreiben" aria-labelledby="neu-titel">
				<h2 id="neu-titel">Neue Nachricht</h2>
				<Schreiben bind:erstes_feld />
				<button type="button" class="senden" disabled={!!gesperrt || a.leer} onclick={senden}>
					{klap.beschaeftigt ? 'Sendet …' : 'Senden'}<span class="kuerzel" aria-hidden="true">⌘↩</span>
				</button>
			</section>
		{/if}

		<div class="neben">
			<section class="gruppe" aria-labelledby="schnell-titel">
				<div class="kopf">
					<h2 id="schnell-titel">Schnelltexte</h2>
					{#if liste.length}
						<button type="button" class="link" onclick={() => (bearbeiten = !bearbeiten)}>{bearbeiten ? 'Fertig' : 'Bearbeiten'}</button>
					{/if}
				</div>
				{#if liste.length}
					<ul class="kacheln">
						{#each liste as s (s.id)}
							<li class="kachel" class:wackelt={bearbeiten}>
								<button
									type="button"
									class="senden-kachel"
									disabled={!!gesperrt && !bearbeiten}
									aria-label="{s.bezeichnung} zeigen, {dauer_text(klap.dauer)}"
									onclick={() => (lang_gedrueckt ? (lang_gedrueckt = false) : bearbeiten ? (gewaehlt = s) : schnelltext_tippen(s))}
									onpointerdown={(e) => druck_beginnt(s, e)}
									onpointermove={druck_bewegt}
									onpointerup={druck_endet}
									onpointerleave={druck_endet}
									onpointercancel={druck_endet}
									oncontextmenu={(e) => {
										e.preventDefault();
										druck_endet();
										gewaehlt = s;
									}}
								>
									<Tafelbild zeilen={s.zeilen} klein beschriftung={s.bezeichnung} />
									<span class="bez">{s.bezeichnung}</span>
								</button>
								{#if bearbeiten}
									<button type="button" class="weg" aria-label="{s.bezeichnung} löschen" onclick={() => void schnelltext_loeschen(s)}>
										<Symbol name="minus" groesse="1.4em" />
									</button>
								{/if}
							</li>
						{/each}
					</ul>
					<p class="fuss">
						{bearbeiten ? 'Minus löscht, ein Tipp zeigt mehr.' : `Ein Tipp zeigt ihn ${dauer_text(klap.dauer)} lang. Lange drücken für mehr.`} Nur du siehst deine Schnelltexte.
					</p>
				{:else if !klap.verbunden && !z}
					<p class="leer">Die lädt Klap, sobald die Verbindung wieder steht.</p>
				{:else}
					<p class="leer">Noch keine. Beim Schreiben „Als Schnelltext sichern“, dann genügt künftig ein Tipp.</p>
				{/if}
			</section>

			<section class="gruppe" aria-labelledby="tafel-titel">
				<h2 id="tafel-titel">Tafel</h2>
				<div class="aktionen">
					<button type="button" disabled={!!gesperrt} onclick={() => void datum_zeigen()}>
						<Symbol name="kalender" groesse="1.3em" /><span>Datum zeigen</span>
					</button>
					<button type="button" class="rot" disabled={!!gesperrt} onclick={() => (leeren_fragen = true)}>
						<Symbol name="papierkorb" groesse="1.3em" /><span>Tafel leeren</span>
					</button>
				</div>
			</section>
		</div>
	</div>
</Seite>

<!-- Am iPad und Mac steht das Schreiben auf der Seite, da gibt es das Blatt nicht. -->
{#if !breit}
<Formblatt offen={schreibt} titel="Neue Nachricht" onschliessen={blatt_zu}>
	{#snippet links()}
		<button type="button" class="kopfknopf" onclick={blatt_zu}>Abbrechen</button>
	{/snippet}
	{#snippet rechts()}
		<button type="button" class="kopfknopf fett" disabled={!!gesperrt || a.leer} onclick={senden}>{klap.beschaeftigt ? 'Sendet …' : 'Senden'}</button>
	{/snippet}
	<div class="blatt-vorschau">
		<Tafelbild raster={a.raster} beschriftung={a.leer ? 'Vorschau, noch leer' : `Vorschau: ${a.bezeichnung}`} />
		{#if klap.fehler}
			<p class="blatt-fehler" role="alert">{klap.fehler}</p>
		{:else if z?.ruhe?.aktiv}
			<p class="blatt-hinweis">Ruhezeit bis {z.ruhe.bis}. Senden geht erst danach.</p>
		{:else}
			<p class="blatt-hinweis">So erscheint es auf der Tafel.</p>
		{/if}
	</div>
	<Schreiben bind:erstes_feld={blatt_feld} />
</Formblatt>
{/if}

<Aktionsblatt offen={!!gewaehlt} nachricht={gewaehlt?.bezeichnung} aktionen={aktionen_schnelltext} onabbrechen={() => (gewaehlt = null)} />

<Aktionsblatt
	offen={leeren_fragen}
	nachricht="Die Tafel zeigt {dauer_text(klap.dauer)} lang nichts. Mit „Rückgängig“ kommt zurück, was vorher lief."
	aktionen={[
		{
			text: 'Tafel leeren',
			zerstoerend: true,
			tun: () => {
				leeren_fragen = false;
				void tafel_leeren();
			}
		}
	]}
	onabbrechen={() => (leeren_fragen = false)}
/>

<style>
	.band {
		align-items: center;
	}

	.band.ruhe {
		color: var(--text);
	}

	.band.ruhe :global(svg) {
		color: #5e5ce6;
		flex: none;
	}

	.tafelkopf {
		margin: 0 0 var(--raum-4);
	}

	/* iPad und Mac: Die Tafel bleibt beim Schreiben unter der Titelleiste
	   stehen, damit man sieht, was entsteht. Grund wie die Seite, damit
	   nichts durchscheint. */
	.tafelkopf.breit {
		position: sticky;
		top: calc(var(--rand-oben) + var(--treffflaeche));
		z-index: 10;
		background: var(--flaeche-tief);
		margin: 0 calc(-1 * var(--raum-2)) var(--raum-4);
		padding: var(--raum-2) var(--raum-2) var(--raum-3);
	}

	/* Die große Tafel nicht höher als nötig, sonst bleibt fürs Schreiben kaum Platz. */
	.tafelkopf.breit :global(.tafel) {
		max-width: 760px;
	}

	.status {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--raum-3);
		padding: var(--raum-2) var(--raum-1) 0;
		font-size: var(--unterzeile);
		color: var(--text-zweit);
	}

	.status p {
		margin: 0;
		min-width: 0;
	}

	.status strong {
		color: var(--akzent);
		font-weight: 600;
	}

	.link {
		border: 0;
		background: none;
		padding: var(--raum-2) 0;
		margin: calc(-1 * var(--raum-2)) 0;
		color: var(--akzent);
		font: inherit;
		cursor: pointer;
		flex: none;
	}

	.link:disabled {
		color: var(--ruhend-inhalt);
	}

	.kopf {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		padding: 0 var(--raum-4) var(--raum-2);
	}

	.kopf h2 {
		font-size: var(--fussnote);
		font-weight: 400;
		text-transform: uppercase;
		letter-spacing: 0.02em;
		color: var(--text-zweit);
		margin: 0;
	}

	.kopf .link {
		font-size: var(--unterzeile);
	}

	.kacheln {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		/* `em`: Bei großer Schrift rückt untereinander, was nebeneinander nicht mehr passt. */
		grid-template-columns: repeat(auto-fill, minmax(min(100%, max(150px, 7em)), 1fr));
		gap: var(--raum-2);
	}

	.kachel {
		position: relative;
	}

	.senden-kachel {
		display: flex;
		flex-direction: column;
		gap: 6px;
		width: 100%;
		padding: 6px;
		border: 0;
		border-radius: var(--radius);
		background: var(--flaeche);
		color: inherit;
		font: inherit;
		text-align: left;
		cursor: pointer;
		-webkit-touch-callout: none;
		user-select: none;
		-webkit-user-select: none;
		transition: transform 0.12s ease;
	}

	.senden-kachel:active:not(:disabled) {
		transform: scale(0.96);
	}

	.senden-kachel:disabled {
		cursor: default;
		opacity: 0.55;
	}

	.bez {
		font-size: var(--unterzeile);
		color: var(--text-zweit);
		padding: 0 2px 1px;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.weg {
		position: absolute;
		top: -8px;
		left: -8px;
		display: grid;
		place-items: center;
		width: 32px;
		height: 32px;
		border: 0;
		border-radius: 50%;
		background: none;
		color: var(--zerstoerend);
		cursor: pointer;
	}

	.weg :global(svg) {
		background: #fff;
		border-radius: 50%;
	}

	@media (prefers-reduced-motion: no-preference) {
		.wackelt .senden-kachel {
			animation: wackeln 0.28s ease-in-out infinite alternate;
		}
		.wackelt:nth-child(2n) .senden-kachel {
			animation-delay: -0.14s;
		}
	}

	@keyframes wackeln {
		from {
			transform: rotate(-0.8deg);
		}
		to {
			transform: rotate(0.8deg);
		}
	}

	.worum {
		margin: calc(-1 * var(--raum-2)) 0 var(--raum-4);
		font-size: var(--unterzeile);
		color: var(--text-zweit);
		max-width: 40rem;
	}

	.leer {
		margin: 0;
		padding: 0 var(--raum-4);
		font-size: var(--unterzeile);
		color: var(--text-zweit);
	}

	.senden.neu {
		margin: 0 0 var(--raum-5);
	}

	.aktionen {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 8em), 1fr));
		gap: var(--raum-2);
	}

	.aktionen button {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: var(--raum-2);
		min-height: var(--treffflaeche);
		padding: var(--raum-2) var(--raum-3);
		border: 0;
		border-radius: var(--radius);
		background: var(--flaeche);
		color: var(--akzent);
		font: inherit;
		cursor: pointer;
	}

	.aktionen button.rot {
		color: var(--zerstoerend);
	}

	.aktionen button:disabled {
		color: var(--ruhend-inhalt);
		cursor: default;
	}

	.aktionen button:not(:disabled):active {
		background: var(--flaeche-gedrueckt);
	}

	.senden {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: var(--raum-2);
		width: 100%;
		min-height: 50px;
		border: 0;
		border-radius: var(--radius-rund);
		background: var(--akzent-voll);
		color: var(--text-auf-voll);
		font: inherit;
		font-weight: 600;
		cursor: pointer;
	}

	.senden:disabled {
		background: var(--ruhend);
		color: var(--ruhend-inhalt);
		cursor: default;
	}

	.kuerzel {
		font-weight: 400;
		opacity: 0.6;
		font-size: var(--unterzeile);
	}

	.blatt-vorschau {
		position: sticky;
		top: 0;
		z-index: 2;
		margin: 0 calc(-1 * var(--raum-4)) var(--raum-4);
		padding: var(--raum-2) var(--raum-4) var(--raum-2);
		background: var(--flaeche-tief);
	}

	.blatt-hinweis,
	.blatt-fehler {
		margin: var(--raum-2) var(--raum-1) 0;
		font-size: var(--fussnote);
		color: var(--text-zweit);
	}

	.blatt-fehler {
		color: var(--schwere-kritisch);
	}

	/* iPad und Mac: Schreiben links, Schnelltexte rechts. */
	.spalten.breit {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(250px, 0.8fr);
		gap: 0 var(--raum-6);
		align-items: start;
	}

	.schreiben > h2 {
		margin-bottom: var(--raum-2);
	}

	@media (min-width: 768px) and (min-height: 500px) {
		.spalten.breit .kacheln {
			grid-template-columns: repeat(auto-fill, minmax(130px, 1fr));
		}
	}
</style>
