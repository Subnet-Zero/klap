<script lang="ts">
	/**
	 * Eine Seite mit großem Titel (navigation-bars.md › Large titles) und
	 * einer Leiste darüber: links „‹ …“ auf Unterseiten, rechts Knöpfe
	 * (Profilbild, Teilen).
	 *
	 * Seit 2026-12-20 klebt die Leiste oben, wie `Seitenkopf` und
	 * `ZurueckLeiste` in Styr und der Torterei (toolbars.md, großer
	 * Titel; status-bars.md: Inhalt unter der Statusleiste gehört hinter
	 * einen unscharfen Rand). Läuft Inhalt darunter, bekommt sie den Grund
	 * `.leisten-grund` (app.css). Ist der große Titel darunter
	 * verschwunden, steht er klein in der Mitte. Passt er nicht zwischen
	 * die Knöpfe, füllt er die Lücke und wird gekürzt (`anordnen()`, aus
	 * Styr). Seiten, die ihren Titel selbst setzen (Alarm, Regel), geben
	 * keinen `titel`; dann gilt die erste Überschrift `h1` der Seite.
	 *
	 * In den Bereichen steht der große Titel auf der Höhe des Profilbilds
	 * (in SwiftUI `inlineLarge`), auf Unterseiten unter „‹ …“. Passt er
	 * nicht neben die Knöpfe, rückt er auch in den Bereichen darunter.
	 */
	import type { Snippet } from 'svelte';
	import { onMount } from 'svelte';
	import Symbol from './Symbol.svelte';
	import { verlauf } from '#lib/verlauf.svelte';
	import { zurueck_per_knopf } from '#lib/uebergang';

	let {
		titel,
		zurueck,
		rechts,
		weit = false,
		children
	}: {
		titel?: string;
		/** Breiter als 720 px (Tafel am iPad: Schreiben und Schnelltexte nebeneinander). */
		weit?: boolean;
		zurueck?: { href: string; text: string };
		rechts?: Snippet;
		children: Snippet;
	} = $props();

	/** Kam man von genau dort? Dann zurück im Verlauf: Liste bleibt, wo sie war. */
	function zurueck_tippen(e: MouseEvent) {
		if (!zurueck || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
		const davor = verlauf.davor?.split('?')[0];
		if (davor !== zurueck.href.split('?')[0]) return;
		e.preventDefault();
		zurueck_per_knopf();
		history.back();
	}

	const mit_leiste = $derived(!!(titel || zurueck || rechts));

	let haupt: HTMLElement | undefined = $state();
	let leiste: HTMLElement | undefined = $state();
	let links_el: HTMLElement | undefined = $state();
	let rechts_el: HTMLElement | undefined = $state();
	let klein: HTMLElement | undefined = $state();
	let wort: HTMLElement | undefined = $state();

	/** Der Text der schmalen Leiste: `titel` oder die erste Überschrift der Seite. */
	let kurztitel = $state('');
	/** Der große Titel ist weg, der kleine da. Zurück erst mit etwas Abstand, sonst flackert es unter einem ruhigen Finger. */
	let kompakt = $state(false);
	let gescrollt = $state(false);
	/** Der große Titel steht neben den Knöpfen, nicht darunter. */
	let daneben = $state(false);
	/** So hoch ist die Zeile mit den Knöpfen, `--treffflaeche`. */
	const ZEILE = 44;

	onMount(() => {
		if (!mit_leiste) return;
		let rahmen = 0;
		const messen = () => {
			rahmen = 0;
			const h1 = haupt?.querySelector<HTMLElement>('h1');
			kurztitel = titel ?? h1?.textContent?.trim() ?? '';
			const text = (zurueck ? h1 : (wort ?? h1))?.getBoundingClientRect();
			const unten = leiste?.getBoundingClientRect().bottom ?? 0;
			daneben = !zurueck && !!wort && !!text && text.top - (haupt?.getBoundingClientRect().top ?? 0) < (leiste?.offsetHeight ?? 0);
			// Daneben geht er, sobald er halb hinter der Statusleiste ist: Bis er ganz weg wäre, liefe der Inhalt schon unter das Profilbild.
			const grenze = daneben && text ? unten - ZEILE + text.height / 2 : unten;
			kompakt = !!text && text.bottom <= grenze + (kompakt ? 8 : 2);
			gescrollt = window.scrollY > 1;
		};
		const pruefen = () => {
			if (!rahmen) rahmen = requestAnimationFrame(messen);
		};
		messen();
		window.addEventListener('scroll', pruefen, { passive: true });
		window.addEventListener('resize', pruefen);
		// Inhalt, der nachkommt (gestreamte Daten, ein anderer Alarm), ändert den Titel.
		const beobachter = new MutationObserver(pruefen);
		if (haupt) beobachter.observe(haupt, { childList: true, subtree: true, characterData: true });
		return () => {
			window.removeEventListener('scroll', pruefen);
			window.removeEventListener('resize', pruefen);
			beobachter.disconnect();
			cancelAnimationFrame(rahmen);
		};
	});

	/*
	 * Der kleine Titel steht mittig, solange er zwischen die Knöpfe passt.
	 * Sonst füllt er die Lücke zwischen links und rechts und wird dort
	 * gekürzt, statt in „‹ Speicher“ zu laufen (Styr, ZurueckLeiste).
	 */
	const ABSTAND = 8;
	let luecke: { l: number; r: number } | null = $state(null);
	/** So breit sind die Knöpfe rechts, bis zum Messen zählt das CSS sie. Es wird nie weniger: Sonst rückte der Titel hoch und die Seite mit, sobald dort weniger steht. */
	let knoepfe: number | null = $state(null);
	function anordnen() {
		if (!leiste || !klein) return;
		const l = links_el?.offsetWidth ?? 0;
		const r = rechts_el?.offsetWidth ?? 0;
		knoepfe = Math.max(knoepfe ?? 0, r);
		const frei_mittig = leiste.clientWidth - 2 * (Math.max(l, r) + ABSTAND);
		luecke = klein.scrollWidth <= frei_mittig ? null : { l: l + ABSTAND, r: r + ABSTAND };
	}
	onMount(() => {
		if (!leiste) return;
		const beobachter = new ResizeObserver(anordnen);
		for (const el of [leiste, links_el, rechts_el]) if (el) beobachter.observe(el);
		return () => beobachter.disconnect();
	});
	$effect(() => {
		void kurztitel;
		luecke = null;
		const bild = requestAnimationFrame(anordnen);
		return () => cancelAnimationFrame(bild);
	});
</script>

<main bind:this={haupt} class:weit>
	{#if mit_leiste}
		<div class="leiste" class:gescrollt class:kompakt class:daneben bind:this={leiste}>
			<span class="leisten-grund"></span>
			<!-- Nur fürs Auge; vorgelesen wird der große Titel. -->
			<span
				class="klein"
				class:sichtbar={kompakt}
				class:zwischen={luecke !== null}
				style:--l={luecke ? `${luecke.l}px` : null}
				style:--r={luecke ? `${luecke.r}px` : null}
				bind:this={klein}
				aria-hidden="true">{kurztitel}</span
			>
			{#if zurueck}
				<a class="zurueck" href={zurueck.href} onclick={zurueck_tippen} bind:this={links_el}>
					<Symbol name="winkel-links" groesse="1.3em" />
					<span class="wohin">{zurueck.text}</span>
				</a>
			{:else}
				<span></span>
			{/if}
			<div class="rechts" bind:this={rechts_el}>{#if rechts}{@render rechts()}{/if}</div>
		</div>
	{/if}
	{#if titel}<h1 class:auf-hoehe={!zurueck} style:--knoepfe={knoepfe === null ? null : `${knoepfe}px`}><span bind:this={wort}>{titel}</span></h1>{/if}
	{@render children()}
</main>

<style>
	main {
		max-width: 720px;
		margin: 0 auto;
		padding: var(--rand-oben) var(--seitenrand)
			calc(var(--kapsel-hoehe) + var(--kapsel-unten) + var(--raum-6));
		min-height: 100dvh;
		display: flex;
		flex-direction: column;
	}

	/*
	 * Klebt oben. Sie beginnt am oberen Rand der Seite; der Innenabstand
	 * der Seite wird zu ihrem eigenen, so steht alles wie vorher. In Ruhe
	 * sind nur die Knöpfe zu sehen.
	 */
	.leiste {
		--oben: var(--rand-oben);
		position: sticky;
		top: 0;
		z-index: 18;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--raum-2);
		min-height: calc(var(--oben) + var(--treffflaeche));
		margin: calc(-1 * var(--oben)) calc(-1 * var(--raum-2)) 0;
		padding: var(--oben) var(--raum-2) 0;
	}

	/*
	 * Liegt das Einstellungsblatt darüber, bleibt von der Leiste nur das Profilbild: Es
	 * gehört dann zum Kopf des Blatts und schließt es. Dafür muss die ganze Leiste hinauf.
	 * Sie ist eine eigene Ebene, allein kam das Bild nicht über das Blatt und verschwand
	 * dahinter. Hinunter geht es erst, wenn das Blatt weg ist.
	 */
	.leiste {
		transition:
			z-index 0s 0.3s,
			visibility 0s 0.3s;
	}

	:global(html.einstellungen-offen) .leiste {
		z-index: 32;
		visibility: hidden;
		transition-delay: 0s;
	}

	/* Geht es aus den Einstellungen auf eine andere Seite, wartet niemand: Der Kopf fehlte sonst im Bild und spränge am Ende hinein. */
	:global(html[data-richtung]:not(.einstellungen-offen)) .leiste {
		transition: none;
	}

	/* Immer, auch während die Leiste noch wartet: Sonst fehlte das Bild so lange, und der Fokus fände nicht zurück. */
	.leiste :global([data-avatar]) {
		visibility: visible;
	}

	.leiste > :not(.leisten-grund) {
		position: relative;
	}

	.leiste .leisten-grund {
		opacity: 0;
		transition:
			opacity 0.15s ease-out,
			bottom 0.15s ease-out;
	}

	.leiste.gescrollt .leisten-grund {
		opacity: 1;
	}

	/* Steht der große Titel noch neben den Knöpfen, bekommt nur die Statusleiste ihren Grund. Sonst läge er darunter. */
	.leiste.daneben:not(.kompakt) .leisten-grund {
		bottom: calc(var(--treffflaeche) - var(--rand-auslauf));
		box-shadow: none;
	}

	.klein {
		position: absolute !important;
		left: 50%;
		bottom: 0;
		max-width: 60%;
		transform: translate(-50%, 4px);
		line-height: var(--treffflaeche);
		font-size: var(--koerper);
		font-weight: 600;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		opacity: 0;
		pointer-events: none;
		transition:
			opacity 0.15s ease-out,
			transform 0.15s ease-out;
	}

	.klein.sichtbar {
		opacity: 1;
		transform: translate(-50%, 0);
	}

	.klein.zwischen {
		left: var(--l);
		right: var(--r);
		max-width: none;
		text-align: center;
		transform: translateY(4px);
	}

	.klein.zwischen.sichtbar {
		transform: none;
	}

	/* Steht links nichts, beginnt er dort, wo der große stand. */
	.leiste:not(:has(.zurueck)) .klein.zwischen {
		text-align: left;
	}

	@media (prefers-reduced-motion: reduce) {
		.leiste .leisten-grund,
		.klein {
			transition: none;
		}
	}

	.zurueck {
		-webkit-tap-highlight-color: transparent;
		display: inline-flex;
		align-items: center;
		gap: 2px;
		flex: 0 1 auto;
		min-width: 0;
		max-width: 60%;
		min-height: var(--treffflaeche);
		padding: 0 var(--raum-2) 0 0;
		color: var(--akzent);
		text-decoration: none;
		font-size: var(--koerper);
	}

	.wohin {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.zurueck:active {
		opacity: 0.55;
	}

	.rechts {
		display: flex;
		flex: 0 0 auto;
		gap: var(--raum-2);
	}

	h1 {
		font-size: min(var(--gross-titel), 12vw);
		font-weight: 700;
		letter-spacing: 0.01em;
		line-height: 1.2;
		margin: var(--raum-1) 0 var(--raum-4);
	}

	/*
	 * In der Zeile der Knöpfe: Der Titel rückt unter die Leiste hinauf, `::after`
	 * hält den Platz der Knöpfe frei. Reicht es für beide nicht, bricht die Zeile
	 * nach oben um, und der Titel steht darunter. Bei großer Schrift ist er höher
	 * als die Knöpfe und steht oben und unten gleich weit über, höchstens bis an
	 * den Rand des Schirms.
	 */
	.auf-hoehe {
		--hoch: max(var(--treffflaeche), 1.2em);
		display: flex;
		flex-wrap: wrap-reverse;
		align-items: center;
		gap: var(--raum-1) var(--raum-2);
		margin-top: calc(-1 * var(--treffflaeche) - min((var(--hoch) - var(--treffflaeche)) / 2, var(--rand-oben)));
	}

	.auf-hoehe::after {
		content: '';
		flex: 0 0 var(--knoepfe, 0px);
		height: var(--hoch);
	}

	.leiste:has(.rechts > :global(*)) + .auf-hoehe {
		--knoepfe: var(--treffflaeche);
	}

	.leiste:has(.rechts > :global(:nth-child(2))) + .auf-hoehe {
		--knoepfe: calc(2 * var(--treffflaeche) + var(--raum-2));
	}

	/* Auf dem Papier gibt es keine Leiste, unter die er rücken könnte. */
	@media print {
		.auf-hoehe {
			margin-top: 0;
		}

		.auf-hoehe::after {
			display: none;
		}
	}

	main.weit {
		max-width: 1080px;
	}

	/* iPad und Mac: Seitenleiste links, unten schwebt nichts. */
	@media (min-width: 768px) and (min-height: 500px) {
		main {
			padding-bottom: var(--raum-7);
		}
	}
</style>
