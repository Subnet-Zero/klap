<script lang="ts">
	/**
	 * Rundes Profilbild mit Rückfall auf die Initiale, wie in Styr. Das
	 * Bild kommt direkt vom Anmeldedienst (`picture`), die Farbe der Initiale aus
	 * PROFIL_FARBEN.
	 * Lädt es nicht, zeigt die Plakette still die Initiale statt eines
	 * kaputten Bildes.
	 */
	let {
		anzeigename,
		bildUrl = null,
		farbe = null,
		groesse = 32
	}: { anzeigename?: string; bildUrl?: string | null; farbe?: string | null; groesse?: number } = $props();

	/** Helle oder dunkle Initiale, wie in Styr: relative Leuchtdichte über 0,205 trägt dunkle Schrift. */
	function schrift(hex: string | null) {
		const m = /^#?([0-9a-f]{6})$/i.exec(hex ?? '');
		if (!m) return null;
		const k = (i: number) => {
			const c = parseInt(m[1].slice(i, i + 2), 16) / 255;
			return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
		};
		return 0.2126 * k(0) + 0.7152 * k(2) + 0.0722 * k(4) > 0.205 ? '#1c1c1e' : '#ffffff';
	}

	let gescheitert = $state<string | null>(null);
	const initiale = $derived((anzeigename ?? '?').trim().charAt(0).toUpperCase() || '?');
	const zeige_bild = $derived(Boolean(bildUrl) && gescheitert !== bildUrl);
</script>

<span class="plakette" style:--mass="{groesse}px" style:--plakette-grund={farbe} style:--plakette-schrift={schrift(farbe)}>
	{#if zeige_bild}
		<img src={bildUrl} alt="" onerror={() => (gescheitert = bildUrl ?? null)} />
	{:else}
		<!-- Die Initiale steht für das fehlende Foto, deshalb aus CSS
		     statt als Text (Styr #UX-2, WCAG 2.5.3). -->
		<span class="initiale" aria-hidden="true" data-initiale={initiale}></span>
	{/if}
</span>

<style>
	.plakette {
		display: grid;
		place-items: center;
		flex: none;
		width: var(--mass);
		height: var(--mass);
		border-radius: var(--radius-rund);
		background: var(--plakette-grund, var(--akzent));
		overflow: hidden;
		box-shadow: inset 0 0 0 0.5px rgb(0 0 0 / 0.08);
	}

	img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
	}

	.initiale {
		color: var(--plakette-schrift, var(--text-auf-akzent, #fff));
		font-size: calc(var(--mass) * 0.42);
		font-weight: 600;
		line-height: 1;
	}

	.initiale::before {
		content: attr(data-initiale);
		content: attr(data-initiale) / '';
	}
</style>
