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
	let breite = $state(0);
	const bild = $derived(raster ?? (zeilen ? aus_zeilen(zeilen) : null));

	$effect(() => {
		void breite;
		if (canvas) malen(canvas, bild);
	});

	onMount(() => {
		if (!canvas) return;
		const b = new ResizeObserver(() => (breite = canvas!.clientWidth));
		b.observe(canvas);
		return () => b.disconnect();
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
