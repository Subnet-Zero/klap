<script lang="ts">
	/**
	 * Ein Bild der Tafel: schwarzer Rahmen, darin 115 × 16 Klappen. Groß
	 * oben auf der Seite und im Blatt, klein in Schnelltexten und im Verlauf.
	 * Malt neu, wenn sich Raster oder Breite ändern.
	 */
	import { onMount } from 'svelte';
	import { aus_zeilen, type Raster } from '#lib/tafel/raster';
	import { malen } from '#lib/tafel/malen';

	let {
		zeilen = null,
		raster = null,
		klein = false,
		beschriftung,
		gedimmt = false
	}: {
		zeilen?: readonly string[] | null;
		raster?: Raster | null;
		klein?: boolean;
		/** Für VoiceOver: was auf dem Bild steht. */
		beschriftung: string;
		/** Tafel nicht erreichbar: aus-Klappen ohne Inhalt, blasser. */
		gedimmt?: boolean;
	} = $props();

	let canvas: HTMLCanvasElement | undefined = $state();
	/** Null, bis es das erste Mal ausgemessen ist. Vorher zu malen, hieße doppelt malen. */
	let breite = $state(0);
	/** Im Verlauf sind es bis zu 200 Bilder, zu sehen ist davon eine Handvoll. */
	let in_sicht = $state(false);
	const bild = $derived(raster ?? (zeilen ? aus_zeilen(zeilen) : null));

	$effect(() => {
		if (canvas && breite && in_sicht) malen(canvas, bild, { css: breite });
	});

	onMount(() => {
		if (!canvas) return;
		const mass = new ResizeObserver(([e]) => (breite = e.contentRect.width));
		mass.observe(canvas);
		// Mit Vorlauf, damit beim Rollen nichts leer hereinkommt.
		const sicht = new IntersectionObserver((e) => (in_sicht = e.at(-1)!.isIntersecting), { rootMargin: '600px 0px' });
		sicht.observe(canvas);
		return () => {
			mass.disconnect();
			sicht.disconnect();
		};
	});
</script>

<div class="tafel" class:klein class:gedimmt>
	<div role="img" aria-label={beschriftung}><canvas bind:this={canvas} aria-hidden="true"></canvas></div>
</div>

<style>
	.tafel {
		background: #0b0b0c;
		border-radius: 12px;
		padding: 8px;
		box-shadow:
			inset 0 0 0 0.5px rgb(255 255 255 / 0.08),
			0 1px 2px rgb(0 0 0 / 0.12);
	}

	.tafel.klein {
		padding: 4px;
		border-radius: 7px;
		box-shadow: inset 0 0 0 0.5px rgb(255 255 255 / 0.08);
	}

	canvas {
		display: block;
		width: 100%;
		/* 115 : 16, damit vor dem ersten Malen nichts springt. */
		aspect-ratio: 115 / 16;
	}

	.gedimmt canvas {
		opacity: 0.45;
	}
</style>
