<script lang="ts">
	/** Der Hinweis aus lib/hinweis.svelte.ts, am iPhone über der Tab-Kapsel (aus Styr). */
	import { fly } from 'svelte/transition';
	import { hinweis, hinweis_halten, hinweis_weg, type Hinweis } from '#lib/hinweis.svelte';
	import { stelle_halten } from '#lib/stelle';

	const ruhig =
		typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

	/** Der Hinweis, auf den der Finger kam. Löst ihn bis zum Loslassen ein neuer ab, gilt der Tipp trotzdem ihm. */
	let gemeint: Hinweis | null = null;
	async function rueckgaengig(e: MouseEvent) {
		const h = (e.detail && gemeint) || hinweis.aktuell;
		gemeint = null;
		if (h === hinweis.aktuell) hinweis_weg();
		await h?.rueckgaengig?.();
	}

	/* Geht der Knopf, gilt an seiner Stelle einen Augenblick lang kein Tipp: Der zweite eines Doppeltipps schickte sonst den Schnelltext darunter auf die Tafel. */
	let knopf: HTMLButtonElement | undefined = $state();
	$effect.pre(() => {
		if (!hinweis.aktuell) return;
		return () => stelle_halten(knopf, platz);
	});

	/*
	 * Als Popover liegt der Hinweis in der obersten Ebene, auch über einem
	 * offenen Aktionsblatt (`showModal()`), wie in Styr (#41).
	 */
	let platz: HTMLDivElement | undefined = $state();
	const nach_vorn = () => {
		if (typeof platz?.showPopover !== 'function') return;
		if (platz.matches(':popover-open')) platz.hidePopover();
		platz.showPopover();
	};
	$effect(() => {
		if (platz && hinweis.aktuell) nach_vorn();
	});

	/*
	 * Neben einem offenen Blatt ist für Finger und Maus alles tot, auch was davor
	 * liegt: Man sah „Rückgängig“ und tippte ins Leere (aus Styr, 2026-12-27). Deshalb
	 * zieht der Hinweis in das oberste Blatt um, noch bevor er erscheint, und
	 * wieder hinaus, sobald es zugeht: Bliebe er bis zum Schluss, verschwände er
	 * mit ihm und blinkte.
	 */
	/** Sein Platz sonst, zwischen Inhalt und Leiste. Am Ende der Seite fände Tab ihn erst nach allen Bereichen. */
	let heim: Comment | undefined;
	/** Unterwegs hinaus (lib/dialog.ts). */
	const geht = (d: HTMLDialogElement) => !d.open || d.classList.contains('schliesst');
	function oberstes(): HTMLDialogElement | null {
		const offen = [...document.querySelectorAll<HTMLDialogElement>('dialog:modal')].filter((d) => !geht(d));
		const oben = document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest('dialog');
		return (oben && offen.includes(oben) ? oben : offen.at(-1)) ?? null;
	}
	function umziehen() {
		if (!platz) return false;
		if (!heim) platz.before((heim = document.createComment('')));
		const ziel = oberstes();
		if (platz.isConnected && platz.closest('dialog') === ziel) return false;
		if (ziel) ziel.append(platz);
		else heim.after(platz);
		return true;
	}
	$effect.pre(() => {
		if (!hinweis.aktuell || !platz) return;
		umziehen();
		const hier = platz;
		// Manche Blätter verschwinden samt Inhalt, ohne sich zu melden. Deshalb nachsehen.
		const uhr = setInterval(() => {
			const blatt = hier.closest('dialog');
			if ((!hier.isConnected || (blatt && geht(blatt))) && umziehen()) nach_vorn();
			// Ging erst nach ihm ein Blatt auf, liegt er darunter und wartet. Darüber verdeckte er dessen Knöpfe.
			hinweis_halten(!!knopf?.matches(':hover') || oberstes() !== hier.closest('dialog'));
		}, 100);
		return () => clearInterval(uhr);
	});
</script>

<div class="platz" aria-live="polite" popover="manual" bind:this={platz}>
	{#if hinweis.aktuell}
		<div
			class="hinweis"
			role="status"
			transition:fly={{ y: ruhig ? 0 : 24, duration: ruhig ? 0 : 200 }}
		>
			<span>{hinweis.aktuell.text}</span>
			{#if hinweis.aktuell.rueckgaengig}
				<button type="button" bind:this={knopf} onpointerdown={() => ((gemeint = hinweis.aktuell), hinweis_halten(true))} onclick={rueckgaengig}>Rückgängig</button>
			{/if}
		</div>
	{/if}
</div>

<style>
	.platz {
		position: fixed;
		/* Rechts neben der Seitenleiste (ab 768 px), sonst über die ganze Breite. */
		inset: auto 0 calc(var(--raum-5) + env(safe-area-inset-bottom)) var(--seitenleiste-platz, 0px);
		/* Was der Browser einem Popover mitgibt, gilt hier nicht. */
		width: auto;
		height: auto;
		margin: 0;
		border: 0;
		background: transparent;
		color: inherit;
		overflow: visible;
		z-index: 30;
		display: flex;
		justify-content: center;
		pointer-events: none;
		padding: 0 var(--raum-4);
	}

	@media (max-width: 767.98px), (max-height: 499.98px) {
		.platz {
			/* Über der Tab-Kapsel. */
			bottom: calc(var(--kapsel-unten) + var(--kapsel-hoehe) + var(--raum-3));
		}
	}

	/* Immer dunkel, in beiden Erscheinungen – wie die Hinweise von iOS.
	   Rückgängig im hellen Graphit des Akzents, fett, 10,6:1 auf #2c2c2e. */
	.hinweis {
		pointer-events: auto;
		display: flex;
		align-items: center;
		gap: var(--raum-4);
		max-width: 30rem;
		padding: var(--raum-2) var(--raum-2) var(--raum-2) var(--raum-4);
		border-radius: var(--radius-gross);
		background: #2c2c2e;
		color: #fff;
		/* Er soll auch bei großer Schrift nicht die halbe Seite verdecken; „Rückgängig“ rückt dann unter den Text. */
		flex-wrap: wrap;
		row-gap: 0;
		font-size: min(var(--unterzeile), 28px);
		box-shadow: 0 4px 16px rgb(0 0 0 / 0.25);
	}

	.hinweis span {
		flex: 1 1 min-content;
		min-width: 0;
		overflow-wrap: break-word;
	}

	button {
		margin-left: auto;
		min-height: var(--treffflaeche);
		padding: 0 var(--raum-2);
		background: none;
		border: none;
		color: #d1d1d6;
		font: inherit;
		font-weight: 600;
		cursor: pointer;
	}
</style>
