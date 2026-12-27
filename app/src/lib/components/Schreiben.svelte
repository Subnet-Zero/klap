<script lang="ts">
	/**
	 * Eine Nachricht für die Tafel verfassen: Text in ein oder zwei Zeilen
	 * mit Ausrichtung und Symbol, oder mit dem Finger bzw. dem Apple Pencil
	 * zeichnen. Dazu die Anzeigedauer und „Als Schnelltext sichern“.
	 *
	 * Steht am iPhone im Blatt „Neue Nachricht“ (mit eigener Vorschau
	 * darüber), am iPad und Mac neben den Schnelltexten (die große Tafel
	 * oben zeigt dann den Entwurf). Der Entwurf lebt in `lib/klap.svelte.ts`,
	 * deshalb bleibt er beim Schließen des Blatts erhalten.
	 */
	import { untrack } from 'svelte';
	import Symbol from './Symbol.svelte';
	import { DAUERN, aktuell, entwurf, entwurf_sichern, klap, merken, text_entwurf } from '#lib/klap.svelte';
	import { H, ICONS, SYMBOL_NAMEN, W, hat_punkte, leeres_raster, linie, setzen, symbol_raster, type Ausrichtung } from '#lib/tafel/raster';
	import { malen } from '#lib/tafel/malen';

	let { erstes_feld = $bindable() }: { erstes_feld?: HTMLInputElement } = $props();

	const a = $derived(aktuell());

	function geaendert() {
		entwurf.veraendert = true;
		klap.fehler = null;
	}

	/** Das Kreuz in einer Zeile: Wer darin schrieb, schreibt danach weiter. Sonst nähme ihm der Klick den Fokus. */
	function leeren(e: MouseEvent & { currentTarget: HTMLElement }, zeile: 'zeile1' | 'zeile2') {
		entwurf[zeile] = '';
		geaendert();
		if (matchMedia('(pointer: fine)').matches) e.currentTarget.parentElement?.querySelector('input')?.focus();
	}

	const AUSRICHTUNGEN: { wert: Ausrichtung; text: string }[] = [
		{ wert: 'links', text: 'Links' },
		{ wert: 'mitte', text: 'Mitte' },
		{ wert: 'rechts', text: 'Rechts' }
	];

	/* --- Symbole als kleine Klappenbilder ------------------------------ */
	/* `gewaehlt` gehört zum Argument, damit die Klappen beim Wählen in der
	   neuen Farbe neu gemalt werden (sonst schwarz auf schwarz). */
	function symbol_bild(knoten: HTMLCanvasElement, arg: { name: string; gewaehlt: boolean }) {
		const { raster, w, h } = symbol_raster(arg.name);
		const farbe = () => getComputedStyle(knoten).color;
		const neu = () => malen(knoten, raster, { w, h, an: farbe(), aus: null });
		neu();
		const b = new ResizeObserver(neu);
		b.observe(knoten);
		const m = matchMedia('(prefers-color-scheme: dark)');
		m.addEventListener('change', neu);
		return {
			update: () => requestAnimationFrame(neu),
			destroy() {
				b.disconnect();
				m.removeEventListener('change', neu);
			}
		};
	}

	/* --- Zeichnen ----------------------------------------------------- */
	const MIN_SCHRITT = 13; // CSS-Pixel je Klappe, damit ein Finger trifft
	let flaeche: HTMLDivElement | undefined = $state();
	let leinwand: HTMLCanvasElement | undefined = $state();
	let flaechen_breite = $state(0);
	const schritt = $derived(Math.max(MIN_SCHRITT, flaechen_breite / W));

	$effect(() => {
		const f = flaeche;
		if (!f) return;
		// Zurück von „Text“: eine neue Fläche, aber derselbe Ausschnitt.
		f.scrollLeft = untrack(() => links);
		const b = new ResizeObserver(() => (flaechen_breite = f.clientWidth));
		b.observe(f);
		return () => {
			b.disconnect();
			// Liegt beim Wechsel noch ein Finger darauf, hebt er sich woanders ab.
			finger.clear();
			strich = null;
			schiebt = false;
		};
	});

	$effect(() => {
		void schritt;
		if (leinwand && entwurf.art === 'zeichnung') malen(leinwand, entwurf.zeichnung);
	});

	/*
	 * In Fingergröße passt am iPhone nur ein Viertel der Tafel ins Bild. Ein
	 * Finger zeichnet, also schieben zwei, oder die Leiste darunter. Bis
	 * 1.0.0 ging beides nicht, und rechts war nicht zu erreichen.
	 */
	const laenge = $derived(Math.round(schritt * W));
	const weg = $derived(Math.max(0, laenge - flaechen_breite));
	let links = $state(0);

	function rollen(wohin: number) {
		flaeche!.scrollLeft = links = Math.min(weg, Math.max(0, wohin));
	}

	/** Ist von der Zeichnung gerade nichts zu sehen, ihren Anfang ins Bild holen: Ein Text in der Mitte läge sonst außerhalb. */
	function hinrollen() {
		const von = links / schritt;
		const bis = (links + flaechen_breite) / schritt;
		let erste = W;
		for (let i = 0; i < entwurf.zeichnung.length; i++) {
			if (!entwurf.zeichnung[i]) continue;
			const x = i % W;
			if (x >= von && x < bis - 1) return;
			erste = Math.min(erste, x);
		}
		if (erste < W) rollen((erste - 2) * schritt);
	}
	$effect(() => {
		void entwurf.geladen;
		if (flaeche && flaechen_breite) untrack(hinrollen);
	});

	/** `draussen`: Er ist über den Rand und zeichnet erst wieder, wenn er zurückkommt. */
	type Strich = { id: number; stift: boolean; wert: 0 | 1; x: number; y: number; seit: number; vorher: Uint8Array; veraendert: boolean; draussen?: boolean };
	let strich: Strich | null = null;
	/** Finger auf der Fläche mit ihrer letzten Stelle. */
	const finger = new Map<number, number>();
	let schiebt = false;
	/** Ungerundet. Der Browser rundet die Lage, und die Fläche bliebe beim langsamen Schieben hinter den Fingern zurück. */
	let lage = 0;
	/** Landet der zweite Finger so schnell nach dem ersten, war kein Strich gemeint. */
	const GEMEINSAM_MS = 400;

	function zelle(e: PointerEvent) {
		const r = leinwand!.getBoundingClientRect();
		const p = r.width / W;
		return {
			x: Math.min(W - 1, Math.max(0, Math.floor((e.clientX - r.left) / p))),
			y: Math.min(H - 1, Math.max(0, Math.floor((e.clientY - r.top) / p))),
			draussen: e.clientX < r.left || e.clientX >= r.right || e.clientY < r.top || e.clientY >= r.bottom
		};
	}

	function zurueckstellen() {
		entwurf.rueckschritte = [...entwurf.rueckschritte.slice(-39), entwurf.zeichnung];
	}

	/** Den Strich beenden; war er nur der Anfang einer Geste, ganz zurück. */
	function strich_endet(nur_geste: boolean) {
		if (strich && nur_geste) {
			entwurf.zeichnung = strich.vorher;
			entwurf.rueckschritte = entwurf.rueckschritte.slice(0, -1);
			entwurf.veraendert = strich.veraendert;
		}
		strich = null;
	}

	function zug_beginnt(e: PointerEvent) {
		// ⌃-Klick ist am Mac die rechte Taste.
		if (e.button !== 0 || (e.ctrlKey && e.pointerType === 'mouse')) return;
		e.preventDefault();
		const stift = e.pointerType === 'pen';
		// Der Stift zeichnet, der Handballen daneben nicht.
		if (strich?.stift && !stift) return;
		try {
			leinwand!.setPointerCapture(e.pointerId);
		} catch {
			/* Schon wieder abgehoben. */
		}
		if (e.pointerType === 'touch') finger.set(e.pointerId, e.clientX);
		if (stift) strich_endet(true);
		else if (finger.size > 1) {
			if (strich) strich_endet(performance.now() - strich.seit < GEMEINSAM_MS);
			schiebt = true;
			lage = links;
		}
		if (strich || (schiebt && !stift)) return;
		const { x, y } = zelle(e);
		const vorher = entwurf.zeichnung;
		const veraendert = entwurf.veraendert;
		zurueckstellen();
		const neu = vorher.slice();
		strich = { id: e.pointerId, stift, wert: neu[y * W + x] ? 0 : 1, x, y, seit: performance.now(), vorher, veraendert };
		linie(neu, x, y, x, y, strich.wert);
		entwurf.zeichnung = neu;
		geaendert();
	}

	function zug_bewegt(e: PointerEvent) {
		const davor = finger.get(e.pointerId);
		if (davor !== undefined) finger.set(e.pointerId, e.clientX);
		if (strich?.id !== e.pointerId) {
			// Jeder Finger trägt seinen Teil bei, dann folgt die Fläche ihrer Mitte.
			if (schiebt && !strich && davor !== undefined) rollen((lage = Math.min(weg, Math.max(0, lage - (e.clientX - davor) / finger.size))));
			return;
		}
		// Woanders losgelassen, das sagt der Fläche niemand.
		if (e.pointerType === 'mouse' && !e.buttons) return zug_endet(e);
		const { x, y, draussen } = zelle(e);
		const kam = strich.draussen;
		strich.draussen = draussen;
		if (draussen && kam) return;
		// Bis an den Rand und danach vom Rand aus weiter, aber nicht an ihm entlang.
		if (kam) [strich.x, strich.y] = [x, y];
		else if (x === strich.x && y === strich.y) return;
		const neu = entwurf.zeichnung.slice();
		linie(neu, strich.x, strich.y, x, y, strich.wert);
		strich.x = x;
		strich.y = y;
		entwurf.zeichnung = neu;
	}

	function zug_endet(e: PointerEvent) {
		finger.delete(e.pointerId);
		if (!finger.size) schiebt = false;
		if (strich?.id === e.pointerId) strich = null;
	}

	function widerrufen() {
		const vorher = entwurf.rueckschritte.at(-1);
		if (!vorher) return;
		entwurf.rueckschritte = entwurf.rueckschritte.slice(0, -1);
		entwurf.zeichnung = vorher;
		geaendert();
	}

	function zeichnung_aendern(neu: Uint8Array) {
		zurueckstellen();
		entwurf.zeichnung = neu;
		geaendert();
		hinrollen();
	}

	const text_bereit = $derived(!setzen(text_entwurf()).leer);

	let sichert = $state(false);
	async function sichern() {
		sichert = true;
		await entwurf_sichern();
		sichert = false;
	}
</script>

<div class="segmente" role="group" aria-label="Art der Nachricht">
	<button type="button" aria-pressed={entwurf.art === 'text'} onclick={() => ((entwurf.art = 'text'), merken())}>Text</button>
	<button type="button" aria-pressed={entwurf.art === 'zeichnung'} onclick={() => ((entwurf.art = 'zeichnung'), merken())}>Zeichnen</button>
</div>

{#if entwurf.art === 'text'}
	<section class="gruppe">
		<ul class="liste">
			<li>
				<label class="zeile feld">
					<span class="beschr">Zeile 1</span>
					<input
						bind:this={erstes_feld}
						type="text"
						maxlength="30"
						placeholder="Text"
						enterkeyhint="next"
						autocomplete="off"
						autocapitalize="sentences"
						bind:value={entwurf.zeile1}
						oninput={geaendert}
						onkeydown={(e) => {
							if (e.key === 'Enter' && !e.metaKey) {
								e.preventDefault();
								(e.currentTarget.closest('ul')?.querySelectorAll('input')[1] as HTMLInputElement | undefined)?.focus();
							}
						}}
					/>
					{#if entwurf.zeile1}
						<button type="button" class="leeren" aria-label="Zeile 1 löschen" onmousedown={(e) => e.preventDefault()} onclick={(e) => leeren(e, 'zeile1')}>
							<Symbol name="leeren" groesse="1.1em" />
						</button>
					{/if}
				</label>
			</li>
			<li>
				<label class="zeile feld">
					<span class="beschr">Zeile 2</span>
					<input
						type="text"
						maxlength="30"
						placeholder="Optional"
						enterkeyhint="done"
						autocomplete="off"
						autocapitalize="sentences"
						bind:value={entwurf.zeile2}
						oninput={geaendert}
						onkeydown={(e) => e.key === 'Enter' && !e.metaKey && e.currentTarget.blur()}
					/>
					{#if entwurf.zeile2}
						<button type="button" class="leeren" aria-label="Zeile 2 löschen" onmousedown={(e) => e.preventDefault()} onclick={(e) => leeren(e, 'zeile2')}>
							<Symbol name="leeren" groesse="1.1em" />
						</button>
					{/if}
				</label>
			</li>
		</ul>
		<p class="fuss" class:warnung={a.zu_lang}>
			{a.zu_lang ? 'Zu lang für die Tafel. Der Rest wird abgeschnitten.' : 'Eine Zeile erscheint groß, zwei Zeilen kleiner.'}
		</p>
	</section>

	<section class="gruppe">
		<ul class="liste">
			<li>
				<div class="zeile">
					<span class="haupt" id="ausrichtung">Ausrichtung</span>
					<div class="segmente klein" role="group" aria-labelledby="ausrichtung">
						{#each AUSRICHTUNGEN as r (r.wert)}
							<button
								type="button"
								aria-pressed={entwurf.ausrichtung === r.wert}
								aria-label={r.text}
								title={r.text}
								onclick={() => {
									entwurf.ausrichtung = r.wert;
									merken();
									geaendert();
								}}
							>
								<Symbol name={`ausrichtung_${r.wert}`} groesse="1.15em" />
							</button>
						{/each}
					</div>
				</div>
			</li>
			<li>
				<div class="zeile symbole-zeile">
					<span id="symbol">Symbol</span>
					<div class="symbole" role="radiogroup" aria-labelledby="symbol">
						<button
							type="button"
							role="radio"
							aria-checked={entwurf.symbol === null}
							class="chip keins"
							onclick={() => ((entwurf.symbol = null), geaendert())}>Keins</button
						>
						{#each Object.keys(ICONS) as name (name)}
							<button
								type="button"
								role="radio"
								aria-checked={entwurf.symbol === name}
								aria-label={SYMBOL_NAMEN[name] ?? name}
								title={SYMBOL_NAMEN[name] ?? name}
								class="chip"
								onclick={() => ((entwurf.symbol = name), geaendert())}
							>
								<canvas use:symbol_bild={{ name, gewaehlt: entwurf.symbol === name }} aria-hidden="true"></canvas>
							</button>
						{/each}
					</div>
				</div>
			</li>
		</ul>
	</section>
{:else}
	<section class="gruppe">
		<div class="rahmen">
		<div class="zeichenflaeche" bind:this={flaeche} onscroll={(e) => (links = e.currentTarget.scrollLeft)}>
			<canvas
				bind:this={leinwand}
				style:width="{laenge}px"
				role="img"
				aria-label="Zeichenfläche, 115 mal 16 Klappen"
				onpointerdown={zug_beginnt}
				onpointermove={zug_bewegt}
				onpointerup={zug_endet}
				onpointercancel={zug_endet}
			></canvas>
		</div>
		{#if weg}
			<input
				class="schieber"
				type="range"
				min="0"
				max={weg}
				step="any"
				value={links}
				oninput={(e) => rollen(Number(e.currentTarget.value))}
				style:--griff="{Math.round((flaechen_breite * flaechen_breite) / laenge)}px"
				aria-label="Ausschnitt verschieben"
				aria-valuetext="Klappen {Math.floor(links / schritt) + 1} bis {Math.min(W, Math.floor((links + flaechen_breite) / schritt))} von {W}"
			/>
		{/if}
		</div>
		<p class="fuss">
			Tippen oder ziehen setzt Klappen. Auf einer gesetzten beginnen, um zu löschen.{weg ? ' Weiter nach rechts geht es mit der Leiste oder mit zwei Fingern.' : ''}
		</p>
		<div class="werkzeuge">
			<button type="button" disabled={!entwurf.rueckschritte.length} onclick={widerrufen}>
				<Symbol name="widerrufen" groesse="1.2em" /><span>Widerrufen</span>
			</button>
			<button
				type="button"
				disabled={!text_bereit}
				title={text_bereit ? undefined : 'Erst unter „Text“ etwas schreiben'}
				onclick={() => zeichnung_aendern(entwurf.zeichnung.map((v, i) => v | setzen(text_entwurf()).raster[i]))}
			>
				<Symbol name="text_einfuegen" groesse="1.2em" /><span>Text einfügen</span>
			</button>
			<button type="button" class="rot" disabled={!hat_punkte(entwurf.zeichnung)} onclick={() => zeichnung_aendern(leeres_raster())}>
				<Symbol name="papierkorb" groesse="1.2em" /><span>Alles löschen</span>
			</button>
		</div>
	</section>
{/if}

<section class="gruppe">
	<ul class="liste">
		<li>
			<div class="zeile">
				<span class="haupt" id="dauer">Dauer</span>
				<div class="segmente klein dauer" role="group" aria-labelledby="dauer">
					{#each DAUERN as d (d.sekunden)}
						<button type="button" aria-pressed={klap.dauer === d.sekunden} onclick={() => ((klap.dauer = d.sekunden), merken())}>{d.text}</button>
					{/each}
				</div>
			</div>
		</li>
		<li>
			<button type="button" class="zeile knopf" disabled={a.leer || sichert} onclick={sichern}>Als Schnelltext sichern</button>
		</li>
	</ul>
	<p class="fuss">Danach zeigt die Tafel wieder ihr normales Programm.</p>
</section>

<style>
	.feld {
		cursor: text;
		flex-wrap: wrap;
		row-gap: 2px;
	}

	.beschr {
		flex: none;
		width: 4.2em;
	}

	.feld input {
		flex: 1 1 5em;
		min-width: 0;
		border: 0;
		background: none;
		font: inherit;
		color: inherit;
		padding: 0;
		outline: none;
	}

	.feld input::placeholder {
		color: var(--text-dritt);
	}

	.leeren {
		display: grid;
		place-items: center;
		flex: none;
		/* Das Symbol wächst mit der Schrift, der Knopf also auch, sonst ist es angeschnitten. */
		width: max(28px, 1.3em);
		height: max(28px, 1.3em);
		margin: -6px -6px -6px 0;
		border: 0;
		background: none;
		color: var(--text-dritt);
		cursor: pointer;
	}

	.fuss.warnung {
		color: var(--schwere-warnung);
	}

	.segmente.klein {
		margin: 0;
		flex: none;
	}

	.segmente.klein > button {
		min-width: 44px;
		min-height: 30px;
		padding: 0 8px;
	}

	.segmente.klein.dauer > button {
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
		min-width: 0;
		padding: 0 7px;
	}

	.symbole-zeile {
		flex-direction: column;
		align-items: stretch;
		gap: var(--raum-2);
	}

	.symbole {
		display: flex;
		gap: 6px;
		overflow-x: auto;
		scrollbar-width: none;
		margin: 0 calc(-1 * var(--raum-4));
		padding: 2px var(--raum-4) 4px;
		scroll-padding-inline: var(--raum-4);
	}

	.symbole::-webkit-scrollbar {
		display: none;
	}

	.chip {
		flex: none;
		display: grid;
		place-items: center;
		min-width: 44px;
		height: 40px;
		padding: 0 8px;
		border: 0;
		border-radius: 10px;
		background: var(--ruhend);
		color: var(--text);
		font: inherit;
		font-size: var(--unterzeile);
		cursor: pointer;
	}

	.chip canvas {
		width: 21px;
		aspect-ratio: 1;
		color: var(--text);
	}

	.chip[aria-checked='true'] {
		background: var(--akzent-voll);
		color: var(--text-auf-voll);
		font-weight: 600;
	}

	.chip[aria-checked='true'] canvas {
		color: var(--text-auf-voll);
	}

	.rahmen {
		background: #0b0b0c;
		border-radius: var(--radius);
		padding: 8px;
	}

	.zeichenflaeche {
		overflow-x: auto;
		overscroll-behavior-x: contain;
		/* Die Leiste darunter ist zum Anfassen, der Strich des Systems nur im Weg. */
		scrollbar-width: none;
	}

	.zeichenflaeche::-webkit-scrollbar {
		display: none;
	}

	/* So breit wie das Bild darüber, der Griff so breit wie der Teil davon, der zu sehen ist. */
	.schieber {
		-webkit-appearance: none;
		appearance: none;
		display: block;
		width: 100%;
		height: 30px;
		margin: 8px 0 0;
		border-radius: var(--radius-rund);
		background: rgb(255 255 255 / 0.1);
		/* Schräg gezogen soll sie sich bewegen, nicht die Seite. */
		touch-action: none;
		cursor: grab;
	}

	.schieber::-webkit-slider-thumb {
		-webkit-appearance: none;
		appearance: none;
		width: var(--griff);
		height: 30px;
		border: 0;
		border-radius: var(--radius-rund);
		background: rgb(255 255 255 / 0.3)
			url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='34' height='12' fill='none' stroke='%23fff' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M7 1.5 2 6l5 4.5M27 1.5 32 6l-5 4.5'/%3E%3C/svg%3E")
			center no-repeat;
	}

	.schieber::-moz-range-thumb {
		width: var(--griff);
		height: 30px;
		border: 0;
		border-radius: var(--radius-rund);
		background: rgb(255 255 255 / 0.3);
	}

	.zeichenflaeche canvas {
		display: block;
		aspect-ratio: 115 / 16;
		touch-action: none;
		cursor: crosshair;
	}

	.werkzeuge {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 5.2em), 1fr));
		gap: var(--raum-2);
		margin-top: var(--raum-3);
	}

	.werkzeuge button {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 3px;
		min-height: var(--treffflaeche);
		padding: var(--raum-2) var(--raum-1);
		border: 0;
		border-radius: var(--radius);
		background: var(--flaeche);
		color: var(--akzent);
		font: inherit;
		font-size: var(--unterzeile);
		cursor: pointer;
	}

	.werkzeuge button.rot {
		color: var(--zerstoerend);
	}

	.werkzeuge button:disabled {
		color: var(--ruhend-inhalt);
		cursor: default;
	}

	.werkzeuge button:not(:disabled):active {
		background: var(--flaeche-gedrueckt);
	}
</style>
