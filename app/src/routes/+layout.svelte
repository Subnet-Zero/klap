<script lang="ts">
	/**
	 * Rahmen: zwei Bereiche in einer Tab-Leiste (tab-bars.md) – Tafel und
	 * Verlauf. Einstellungen hängen am Profilbild oben rechts der Seiten
	 * (am iPhone als Blatt), nicht als Tab. Aus Pleje übernommen
	 * (2026-12-20), dort aus Vink und Styr.
	 *
	 * Aus Vink übernommen (2026-12-20): am iPhone die schwebende Kapsel,
	 * ab 768 × 500 px eine feste Seitenleiste, bis 1099 px schmal, darüber
	 * 240 px mit Namen, einklappbar (ctrl ⌘ S, Cookie `klap_seitenleiste`).
	 * Tab springt beim Tippen um, Daten laden beim Aufsetzen, Geräte
	 * schieben sich von rechts herein (lib/uebergang.ts), die Kapsel
	 * schrumpft beim Runterscrollen.
	 *
	 * Live wie in Vink: Das Bild der Tafel kommt über `/live` (SSE,
	 * lib/klap.svelte.ts), solange die App vorn ist.
	 */
	import '../app.css';
	import { flushSync, onMount, untrack } from 'svelte';
	import { browser } from '$app/env';
	import { navigating, page, updated } from '$app/state';
	import { afterNavigate, goto, onNavigate, preloadCode } from '$app/navigation';
	import Symbol from '#lib/components/Symbol.svelte';
	import Aktualisieren from '#lib/components/Aktualisieren.svelte';
	import Hinweis from '#lib/components/Hinweis.svelte';
	import EinstellungenBlatt from '#lib/components/EinstellungenBlatt.svelte';
	import Plakette from '#lib/components/Plakette.svelte';
	import { aufgesetzt, doppelklick, gehalten } from '#lib/doppelklick';
	import { nicht_oeffnen } from '#lib/fallen';
	import { uebergang } from '#lib/uebergang';
	import { umschalter_taste } from '#lib/umschalter';
	import { merken } from '#lib/verlauf.svelte';
	import { kapsel_gross, kapsel_rollen } from '#lib/kapsel';
	import type { Symbolname } from '#lib/symbole';
	import { entwurf, live_starten, stand_uebernehmen } from '#lib/klap.svelte';

	let { data, children } = $props();

	// Was mit der Seite kam. Danach hält `lib/klap.svelte.ts` es frisch.
	untrack(() => {
		if (browser && data.stand) stand_uebernehmen(data.stand);
	});

	const TABS: { href: string; text: string; symbol: Symbolname }[] = [
		{ href: '/tafel', text: 'Tafel', symbol: 'tafel' },
		{ href: '/verlauf', text: 'Verlauf', symbol: 'verlauf' }
	];

	const ohne_leiste = $derived(['/abgemeldet'].includes(page.url.pathname) || !data.benutzer);

	/** Zu welchem Tab gehört eine Adresse? */
	function tab_von(url: { pathname: string }): string | undefined {
		return TABS.find((t) => url.pathname.startsWith(t.href))?.href;
	}
	// Schon während des Ladens das Ziel zeigen: Der Finger soll sofort sehen,
	// dass der Tipp ankam.
	const aktiver_tab = $derived(tab_von(navigating.to?.url ?? page.url));
	const stelle = $derived(TABS.findIndex((t) => t.href === aktiver_tab));

	/*
	 * Seitenleiste ab 1100 px offen oder eingeklappt; das Gerät merkt es
	 * sich im Cookie, damit die Seite gleich richtig erscheint (aus Styr).
	 */
	let seitenleiste = $state<'auf' | 'zu'>(untrack(() => data.seitenleiste) === 'zu' ? 'zu' : 'auf');
	const breit = () => matchMedia('(min-width: 1100px) and (min-height: 500px)').matches;

	function seitenleiste_umschalten() {
		const neu = seitenleiste === 'auf' ? 'zu' : 'auf';
		const sicher = location.protocol === 'https:' ? '; secure' : '';
		document.cookie = `klap_seitenleiste=${neu}; path=/; max-age=31536000; samesite=lax${sicher}`;
		const doc = document as Document & { startViewTransition?: (f: () => void) => unknown };
		if (!doc.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) {
			seitenleiste = neu;
			return;
		}
		doc.startViewTransition(() => flushSync(() => (seitenleiste = neu)));
	}

	const in_einstellungen = $derived(page.url.pathname.startsWith('/einstellungen'));

	onNavigate(uebergang);
	afterNavigate(({ from, to }) => {
		if (to) merken(from?.url ?? null);
		if (from?.url.pathname !== to?.url.pathname) kapsel = kapsel_gross(window.scrollY);
	});

	/** Der gewählte Tab noch einmal: aus der Tiefe an den Anfang, oben nach oben (tab-bars.md). */
	function tab_tippen(e: MouseEvent, ziel: string) {
		if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
		if (aktiver_tab !== ziel) return;
		e.preventDefault();
		if (page.url.pathname !== ziel) {
			void goto(ziel);
			return;
		}
		const ruhig = matchMedia('(prefers-reduced-motion: reduce)').matches;
		window.scrollTo({ top: 0, behavior: ruhig ? 'auto' : 'smooth' });
	}

	/* Die Kapsel schrumpft beim Runterscrollen und wächst beim Hochscrollen. */
	let kapsel = $state.raw(kapsel_gross(0));
	onMount(() => {
		const rollen = () => {
			const seite = document.documentElement;
			kapsel = kapsel_rollen(kapsel, window.scrollY, seite.scrollHeight - window.innerHeight);
		};
		window.addEventListener('scroll', rollen, { passive: true });
		return () => window.removeEventListener('scroll', rollen);
	});

	// Code der Bereiche gleich laden, dann wartet ein Tab nur noch auf Daten.
	onMount(() => {
		if (!data.benutzer) return;
		const leise = () => {
			for (const p of ['/tafel', '/verlauf', '/einstellungen'] as const) void preloadCode(p).catch(() => {});
		};
		const ric = (window as Window & { requestIdleCallback?: (f: () => void) => void }).requestIdleCallback;
		if (ric) ric(leise);
		else setTimeout(leise, 300);
	});

	/*
	 * WebKit-Startfehler (aus Styr/Torterei): Beim Start der
	 * Home-Bildschirm-App sitzt die feste Kapsel erst nach dem ersten
	 * Scrollen richtig. Darum nach dem Start und nach jeder Rückkehr
	 * einmal unsichtbar um einen Pixel hin und zurück scrollen.
	 */
	onMount(() => {
		const anstossen = () =>
			requestAnimationFrame(() => {
				const y = window.scrollY;
				window.scrollTo(0, y + 1);
				window.scrollTo(0, y);
			});
		const sichtbar = () => document.visibilityState === 'visible' && anstossen();
		anstossen();
		const spaet = setTimeout(anstossen, 400);
		window.addEventListener('pageshow', anstossen);
		document.addEventListener('visibilitychange', sichtbar);
		return () => {
			clearTimeout(spaet);
			window.removeEventListener('pageshow', anstossen);
			document.removeEventListener('visibilitychange', sichtbar);
		};
	});

	/* Live-Bild der Tafel, solange jemand angemeldet ist. */
	onMount(() => {
		if (!data.benutzer) return;
		return live_starten();
	});

	/*
	 * Nach einem Update liefe die alte Fassung weiter, bis jemand die App
	 * wegwischt: iOS hält sie tagelang im Hintergrund. Deshalb beim
	 * Aufwachen nachsehen und neu laden, solange nichts angefangen ist.
	 */
	onMount(() => {
		const aufgewacht = async () => {
			if (document.visibilityState !== 'visible' || !(await updated.check().catch(() => false))) return;
			if (!entwurf.veraendert && !document.querySelector('dialog[open]') && !page.state.einstellungen) location.reload();
		};
		document.addEventListener('visibilitychange', aufgewacht);
		return () => document.removeEventListener('visibilitychange', aufgewacht);
	});

	/*
	 * Am Mac und am iPad mit Tastatur: 1 und 2 sowie ⌘1 und ⌘2 wechseln
	 * die Bereiche (⌘ wie in Styr), ctrl ⌘ S blendet die Seitenleiste ein
	 * und aus. ⌘N und ⌘↩ stehen auf der Tafel-Seite.
	 */
	function taste(e: KeyboardEvent) {
		umschalter_taste(e);
		if (e.altKey || e.shiftKey || e.defaultPrevented || ohne_leiste) return;
		if (document.querySelector('dialog[open]') || page.state.einstellungen) return;
		if (e.metaKey && e.ctrlKey) {
			if (e.key.toLowerCase() === 's' && breit()) {
				e.preventDefault();
				seitenleiste_umschalten();
			}
			return;
		}
		if (e.metaKey || e.ctrlKey) {
			const i = ['1', '2'].indexOf(e.key);
			if (i >= 0) {
				e.preventDefault();
				void goto(TABS[i].href);
			}
			return;
		}
		const ziel = e.target as HTMLElement;
		if (ziel.closest('input, textarea, select, [contenteditable], dialog[open]') || page.state.einstellungen) return;
		const i = ['1', '2'].indexOf(e.key);
		if (i >= 0) {
			e.preventDefault();
			void goto(TABS[i].href);
		}
	}

</script>

<svelte:window
	onkeydown={taste}
	onclickcapture={doppelklick}
	ondragover={nicht_oeffnen}
	ondrop={nicht_oeffnen}
	onpointerdowncapture={(e) => {
		aufgesetzt(e);
		document.documentElement.classList.add('zeiger');
	}}
	onkeydowncapture={(e) => {
		gehalten(e);
		// Fokusrahmen nur für die Tastatur (app.css, `html.zeiger`, aus Styr).
		if (e.key === 'Tab' || e.key.startsWith('Arrow')) document.documentElement.classList.remove('zeiger');
	}}
/>

<div class="geruest" class:ohne-navigation={ohne_leiste} data-seitenleiste={seitenleiste}>
	{#if !ohne_leiste}
		<!-- Weicher Rand unten hinter der Kapsel: Inhalt blendet aus, statt
		     hart an sie zu stoßen (scroll-views.md › Scroll edge effects). -->
		<div class="rand-unten" aria-hidden="true"></div>
		<nav
			class="navigation glas"
			class:klein={kapsel.klein}
			class:ohne-linse={stelle < 0}
			style:--i={Math.max(stelle, 0)}
			aria-label="Bereiche"
		>
			<div class="kopf">
				<!-- Nur in der offenen Seitenleiste: der Name der App oben, wie
				     in Mail am iPad (sidebars.md). -->
				<p class="app-name" aria-hidden="true">Klap</p>
				<button
					type="button"
					class="umschalter"
					aria-label={seitenleiste === 'auf' ? 'Seitenleiste ausblenden' : 'Seitenleiste einblenden'}
					aria-expanded={seitenleiste === 'auf'}
					title={seitenleiste === 'auf' ? 'Seitenleiste ausblenden (ctrl ⌘ S)' : 'Seitenleiste einblenden (ctrl ⌘ S)'}
					onclick={seitenleiste_umschalten}
				>
					<Symbol name="seitenleiste" groesse="1.35em" />
				</button>
			</div>
			<div class="tabs">
				<!-- Die Linse gleitet hinter den gewählten Tab (tab-bars.md). -->
				<span class="linse" aria-hidden="true"></span>
				{#each TABS as t (t.href)}
					{@const gewaehlt = aktiver_tab === t.href}
					<a
						href={t.href}
						aria-current={gewaehlt ? 'page' : undefined}
						class:gewaehlt
						onclick={(e) => tab_tippen(e, t.href)}
					>
						<span class="symbol">
							<Symbol name={t.symbol} gefuellt={gewaehlt} groesse="1.5em" />
						</span>
						<span class="text">{t.text}</span>
					</a>
				{/each}
			</div>
			<!-- Ab 768 px das Profil unten; am iPhone steht es oben rechts auf der Seite. -->
			{#if data.benutzer}
				<a
					class="profil"
					class:gewaehlt={in_einstellungen}
					href="/einstellungen"
					aria-label="Angemeldet als {data.benutzer.anzeigename}. Einstellungen"
					aria-current={in_einstellungen ? 'page' : undefined}
				>
					<Plakette anzeigename={data.benutzer.anzeigename} bildUrl={data.benutzer.bild ?? null} farbe={data.benutzer.farbe} groesse={28} />
					<span class="text">{data.benutzer.anzeigename}</span>
				</a>
			{/if}
		</nav>
	{/if}

	{#if data.benutzer}
		<Aktualisieren />
		<Hinweis />
		<EinstellungenBlatt />
	{/if}

	<div class="inhalt">
		{@render children()}
	</div>
</div>

<style>
	.geruest {
		min-height: 100dvh;
		display: grid;
		/* Platz, den die Seitenleiste links belegt; Blätter, Hinweis und
		   Aktualisieren rechnen damit. */
		--seitenleiste-platz: 0px;
	}

	.inhalt {
		min-width: 0;
		/* Der Grund der Titelleiste reicht über die Spalte hinaus;
		   `clip` schneidet ihn am Rand ab, ohne einen eigenen
		   Scrollbereich zu öffnen, an dem `sticky` hängen bliebe. */
		overflow-x: clip;
	}

	.navigation a {
		position: relative;
		display: flex;
		align-items: center;
		color: var(--text);
		text-decoration: none;
		min-width: var(--treffflaeche);
		-webkit-tap-highlight-color: transparent;
		transition: color 0.2s ease;
	}

	.navigation a.gewaehlt {
		color: var(--akzent);
	}

	.tabs {
		position: relative;
	}

	/* Die Linse: neutral, gleitet mit leichtem Nachfedern zum neuen Tab. */
	.linse {
		position: absolute;
		pointer-events: none;
		border-radius: var(--radius-rund);
		background: var(--linse);
		transition:
			left 0.42s cubic-bezier(0.3, 1.45, 0.5, 1),
			opacity 0.2s ease;
	}

	.ohne-linse .linse {
		opacity: 0;
	}

	.kopf {
		display: contents;
	}

	.app-name,
	.umschalter,
	.navigation .profil {
		display: none;
	}

	.umschalter {
		place-items: center;
		flex: 0 0 auto;
		width: var(--treffflaeche);
		height: var(--treffflaeche);
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: none;
		color: var(--text-zweit);
		cursor: pointer;
		-webkit-tap-highlight-color: transparent;
	}

	.umschalter:active {
		opacity: 0.6;
	}

	/* Beschriftung nur für VoiceOver, wo nur Symbole stehen (iPhone). */
	.navigation .text {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}

	.symbol {
		position: relative;
		display: inline-flex;
		transition: transform 0.12s ease;
	}

	@media (prefers-reduced-motion: reduce) {
		.navigation,
		.linse {
			transition: none;
		}
	}

	/* ---------- Kompakt: Tab-Kapsel unten (iPhone, auch quer) ---------- */
	@media (max-width: 767.98px), (max-height: 499.98px) {
		.navigation {
			position: fixed;
			z-index: 20;
			/* Mit Rändern in die Mitte, nicht mit `transform`: Auf einem iPhone wirkte das einmal doppelt, und die halbe Leiste lag neben dem Schirm. */
			left: 0;
			right: 0;
			margin-inline: auto;
			bottom: var(--kapsel-unten);
			height: var(--kapsel-hoehe);
			width: min(calc(100vw - 2 * var(--seitenrand)), 200px);
			padding: 4px;
			border-radius: var(--radius-rund);
			box-sizing: border-box;
			transform-origin: 50% 100%;
			transition: transform 0.28s cubic-bezier(0.3, 0.9, 0.4, 1);
		}

		/* Beim Runterscrollen kleiner, als Ganzes skaliert (aus Styr). */
		.navigation.klein {
			transform: scale(0.84);
		}

		@media (prefers-reduced-motion: reduce) {
			.navigation.klein {
				transform: none;
			}
		}

		.tabs {
			display: grid;
			grid-template-columns: repeat(2, 1fr);
			height: 100%;
		}

		.linse {
			top: 0;
			bottom: 0;
			left: calc(var(--i) * 100% / 2);
			width: 50%;
		}

		.tabs a {
			flex-direction: column;
			justify-content: center;
			gap: 1px;
			border-radius: var(--radius-rund);
		}

		/* Trefffläche über die ganze Höhe der Kapsel, auch wenn sie klein ist. */
		.tabs a::before {
			content: '';
			position: absolute;
			inset: -4px 0;
		}

		.tabs a:focus-visible {
			outline-offset: -2px;
		}

		.tabs a:active .symbol {
			transform: scale(0.9);
		}

		/* Ohne Wort größer, etwa wie Styr (rund 26 px). */
		.symbol {
			font-size: 17px;
		}



		.rand-unten {
			position: fixed;
			left: 0;
			right: 0;
			bottom: 0;
			height: calc(var(--kapsel-unten) + var(--kapsel-hoehe) + 3rem);
			z-index: 19;
			pointer-events: none;
			background: linear-gradient(
				to top,
				color-mix(in srgb, var(--flaeche-tief) 70%, transparent) 20%,
				transparent 85%
			);
		}

		.rand-unten::before,
		.rand-unten::after {
			content: '';
			position: absolute;
			inset: 0;
		}

		.rand-unten::before {
			-webkit-backdrop-filter: blur(3px);
			backdrop-filter: blur(3px);
			-webkit-mask-image: linear-gradient(to bottom, transparent, #000 30%);
			mask-image: linear-gradient(to bottom, transparent, #000 30%);
		}

		.rand-unten::after {
			-webkit-backdrop-filter: blur(12px);
			backdrop-filter: blur(12px);
			-webkit-mask-image: linear-gradient(to bottom, transparent 18%, #000 60%);
			mask-image: linear-gradient(to bottom, transparent 18%, #000 60%);
		}

	}

	@media (prefers-color-scheme: dark) {
	}

	@media (hover: hover) and (pointer: fine) {
		.tabs a:not(.gewaehlt):hover {
			color: var(--akzent);
		}
	}

	/* ---------- Weit: feste Seitenleiste (iPad, Mac), seit 2026-12-20 ---------- */
	/* Deckend und ohne Glas wie in Styr und der Torterei: Hinter ihr läuft
	   nichts durch. Bis 1099 px schmal (Symbol, kleiner Name, Zahl), darüber
	   oder eingeklappt 240 px mit Namen. */
	@media (min-width: 768px) and (min-height: 500px) {
		.geruest:not(.ohne-navigation) {
			--seitenleiste-platz: calc(84px + env(safe-area-inset-left));
			grid-template-columns: var(--seitenleiste-platz) minmax(0, 1fr);
		}

		.navigation {
			position: sticky;
			top: 0;
			align-self: start;
			display: flex;
			flex-direction: column;
			height: 100dvh;
			overflow-y: auto;
			padding: max(var(--raum-4), env(safe-area-inset-top)) var(--raum-2) var(--raum-4);
			padding-left: calc(var(--raum-2) + env(safe-area-inset-left));
			background: var(--seitengrund);
			border-right: 0.5px solid var(--linie);
			border-radius: 0;
			box-shadow: none;
		}

		/* `.glas` bringt Lichtkante und Schatten mit; hier nicht. */
		.navigation::before,
		.navigation::after {
			display: none;
		}

		.linse,
		.rand-unten {
			display: none;
		}

		.tabs {
			display: flex;
			flex-direction: column;
			gap: var(--raum-2);
		}

		.navigation a {
			flex-direction: column;
			justify-content: center;
			gap: 3px;
			min-height: 58px;
			border-radius: 12px;
			color: var(--text-zweit);
		}

		/* Schmal trägt nur das Symbol die Farbe, in einer flachen Kapsel;
		   der Name steht darunter im Akzent (aus Styr). */
		.tabs a :global(svg) {
			box-sizing: content-box;
			padding: 3px 15px;
			border-radius: var(--radius-rund);
		}

		.navigation a.gewaehlt {
			color: var(--akzent);
		}

		.tabs a.gewaehlt :global(svg) {
			background: var(--akzent-voll);
			color: var(--text-auf-voll);
		}

		.symbol {
			font-size: 15px;
		}

		.navigation .text {
			position: static;
			width: auto;
			height: auto;
			overflow: visible;
			clip-path: none;
			font-size: 0.6875rem;
			font-weight: 500;
		}

		.navigation a.gewaehlt .text {
			font-weight: 650;
		}

		/* Schmal: die Zahl klein neben dem Symbol, ohne eigenen Grund. */

		/* Das Profil sitzt unten (sidebars.md: dort nichts Wichtiges; die
		   Einstellungen braucht man selten). */
		.navigation .profil {
			display: flex;
			flex: 0 0 auto;
			margin-top: auto;
		}

		.navigation .profil .text {
			max-width: 100%;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}

		/* Das Bild bekommt statt der Kapsel einen Ring. */
		.navigation .profil.gewaehlt > :global(:first-child) {
			border-radius: 50%;
			box-shadow:
				0 0 0 2px var(--seitengrund),
				0 0 0 4px var(--akzent-voll);
		}

		@media (hover: hover) and (pointer: fine) {
			.tabs a:not(.gewaehlt):hover {
				color: var(--text-zweit);
			}

			.tabs a:not(.gewaehlt):hover :global(svg) {
				background: var(--linse);
			}
		}

	}

	@media (min-width: 1100px) and (min-height: 500px) {
		.kopf {
			display: flex;
			align-items: center;
			justify-content: center;
			min-height: var(--treffflaeche);
			margin-bottom: var(--raum-2);
		}

		.umschalter {
			display: grid;
		}

		@media (hover: hover) and (pointer: fine) {
			.umschalter:hover {
				background: var(--linse);
			}
		}

		.geruest:not(.ohne-navigation):not([data-seitenleiste='zu']) {
			--seitenleiste-platz: calc(240px + env(safe-area-inset-left));
		}

		.geruest:not([data-seitenleiste='zu']) .navigation {
			padding-left: calc(var(--raum-3) + env(safe-area-inset-left));
			padding-right: var(--raum-3);
		}

		.geruest:not([data-seitenleiste='zu']) .kopf {
			justify-content: space-between;
			padding-left: var(--raum-3);
		}

		.geruest:not([data-seitenleiste='zu']) .app-name {
			display: block;
			margin: 0;
			font-size: var(--titel-1, 1.65em);
			font-weight: 700;
			letter-spacing: -0.01em;
			color: var(--text);
		}

		.geruest:not([data-seitenleiste='zu']) .tabs {
			gap: 2px;
		}

		.geruest:not([data-seitenleiste='zu']) .navigation a {
			flex-direction: row;
			justify-content: flex-start;
			gap: var(--raum-3);
			min-height: var(--treffflaeche);
			padding: var(--raum-2) var(--raum-3);
			border-radius: 10px;
			color: var(--text);
		}

		/* Offen ist der Eintrag eine flache Zeile, da trägt sie die Farbe ganz. */
		.geruest:not([data-seitenleiste='zu']) .navigation a.gewaehlt {
			background: var(--akzent-voll);
			color: var(--text-auf-voll);
		}

		.geruest:not([data-seitenleiste='zu']) .tabs a :global(svg) {
			padding: 0;
			border-radius: 0;
			background: none;
		}

		.geruest:not([data-seitenleiste='zu']) .tabs a:not(.gewaehlt) :global(svg) {
			color: var(--text-zweit);
		}

		.geruest:not([data-seitenleiste='zu']) .navigation .profil.gewaehlt > :global(:first-child) {
			box-shadow: 0 0 0 1.5px var(--text-auf-voll);
		}

		.geruest:not([data-seitenleiste='zu']) .navigation .text {
			font-size: var(--koerper);
			font-weight: 500;
		}



		@media (hover: hover) and (pointer: fine) {
			.geruest:not([data-seitenleiste='zu']) .tabs a:not(.gewaehlt):hover,
			.geruest:not([data-seitenleiste='zu']) .profil:not(.gewaehlt):hover {
				background: var(--linse);
			}

			.geruest:not([data-seitenleiste='zu']) .tabs a:not(.gewaehlt):hover :global(svg) {
				background: none;
			}
		}
	}

	/* Ohne Transparenz: Die Linse bekommt einen Rand im Akzent, damit der
	   gewählte Tab nicht nur an der Farbe hängt. */
	@media (prefers-reduced-transparency: reduce), (prefers-contrast: more) {
		.linse {
			box-shadow: inset 0 0 0 1.5px var(--akzent);
		}

		.rand-unten {
			background: none;
		}

		.rand-unten::before,
		.rand-unten::after {
			display: none;
		}
	}
</style>
