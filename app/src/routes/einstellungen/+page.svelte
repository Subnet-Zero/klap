<script lang="ts">
	/** Einstellungen als eigene Seite – am iPad und Mac und wenn jemand die Adresse öffnet. */
	import Seite from '#lib/components/Seite.svelte';
	import EinstellungenInhalt from '#lib/components/EinstellungenInhalt.svelte';
</script>

<svelte:head><title>Einstellungen – Klap</title></svelte:head>

<Seite titel="Einstellungen" zurueck={{ href: '/tafel', text: 'Tafel' }}>
	<EinstellungenInhalt />
</Seite>
