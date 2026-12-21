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
	import { onMount } from 'svelte';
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

	onMount(() => {
		if (!flaeche) return;
		const b = new ResizeObserver(() => (flaechen_breite = flaeche!.clientWidth));
		b.observe(flaeche);
		return () => b.disconnect();
	});

	$effect(() => {
		void schritt;
		if (leinwand && entwurf.art === 'zeichnung') malen(leinwand, entwurf.zeichnung);
	});

	let strich: { wert: 0 | 1; x: number; y: number } | null = null;

	function zelle(e: PointerEvent) {
		const r = leinwand!.getBoundingClientRect();
		const p = r.width / W;
		return {
			x: Math.min(W - 1, Math.max(0, Math.floor((e.clientX - r.left) / p))),
			y: Math.min(H - 1, Math.max(0, Math.floor((e.clientY - r.top) / p)))
		};
	}

	function zurueckstellen() {
		entwurf.rueckschritte = [...entwurf.rueckschritte.slice(-39), entwurf.zeichnung];
	}

	function zug_beginnt(e: PointerEvent) {
		if (e.button !== 0) return;
		e.preventDefault();
		leinwand!.setPointerCapture(e.pointerId);
		const { x, y } = zelle(e);
		zurueckstellen();
		const neu = entwurf.zeichnung.slice();
		strich = { wert: neu[y * W + x] ? 0 : 1, x, y };
		linie(neu, x, y, x, y, strich.wert);
		entwurf.zeichnung = neu;
		geaendert();
	}

	function zug_bewegt(e: PointerEvent) {
		if (!strich || !leinwand!.hasPointerCapture(e.pointerId)) return;
		const { x, y } = zelle(e);
		if (x === strich.x && y === strich.y) return;
		const neu = entwurf.zeichnung.slice();
		linie(neu, strich.x, strich.y, x, y, strich.wert);
		strich.x = x;
		strich.y = y;
		entwurf.zeichnung = neu;
	}

	function zug_endet() {
		strich = null;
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
						<button type="button" class="leeren" aria-label="Zeile 1 löschen" onclick={() => ((entwurf.zeile1 = ''), geaendert())}>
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
						<button type="button" class="leeren" aria-label="Zeile 2 löschen" onclick={() => ((entwurf.zeile2 = ''), geaendert())}>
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
					<span class="haupt" id="symbol">Symbol</span>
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
		<div class="zeichenflaeche" bind:this={flaeche}>
			<canvas
				bind:this={leinwand}
				style:width="{Math.round(schritt * W)}px"
				role="img"
				aria-label="Zeichenfläche, 115 mal 16 Klappen"
				onpointerdown={zug_beginnt}
				onpointermove={zug_bewegt}
				onpointerup={zug_endet}
				onpointercancel={zug_endet}
			></canvas>
		</div>
		<p class="fuss">Tippen oder ziehen setzt Klappen. Auf einer gesetzten beginnen, um zu löschen.</p>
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
	}

	.beschr {
		flex: none;
		width: 4.2em;
	}

	.feld input {
		flex: 1;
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
		width: 28px;
		height: 28px;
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

	.zeichenflaeche {
		overflow-x: auto;
		background: #0b0b0c;
		border-radius: var(--radius);
		padding: 8px;
		touch-action: pan-x;
		overscroll-behavior-x: contain;
	}

	.zeichenflaeche canvas {
		display: block;
		aspect-ratio: 115 / 16;
		touch-action: none;
		cursor: crosshair;
	}

	.werkzeuge {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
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
