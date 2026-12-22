<div align="center">

<img src="public/icons/icon.svg" width="72" height="72" alt="Accesify logo: an eye-chart letter E">

# Accesify

**Reshape any website around the way you see, read and move.**

A private, on-device accessibility layer for Chrome: vision, reading, focus and motor adjustments,<br>
a WCAG 2.2 audit, and built-in AI that never sends a word off your computer.

</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/hero-dark.png">
  <img src="docs/images/hero.png" alt="A news article with Accesify's Dyslexia and Focus profiles applied: Lexend typeface with wide spacing, a reading ruler across the headline, and everything except the headline dimmed. The Accesify side panel on the right lists the active adjustments in its Rx strip.">
</picture>

<p align="center"><sub>The Dyslexia and Focus profiles stacked on a cluttered article: a readable typeface, a reading ruler, a spotlight on the line you're on, and the ads and cookie wall gone.</sub></p>

---

Most of the web is still built for one kind of reader. Accesify lets you change any page to suit how you see, read and move, without waiting for the site to fix itself. The panel's **Rx** strip always spells out what's been changed (`TEXT 150% · DARK · DEUTAN CORR`), one switch puts the page back, and every setting can apply to one site or to all of them.

## What it does

<table>
<tr><td width="140"><b>See</b></td><td>

**Text-only scaling** up to 250% with a minimum size, so layouts don't spill sideways like they do with browser zoom · **smart dark mode** that leaves dark sites alone and keeps photos natural · yellow-on-black and black-on-white **high contrast** · saturation · night light · **colour-vision correction** · large cursor · a two-tone focus ring that's visible on any background · link highlighting · a **text lens** that shows whatever you hover in large type

</td></tr>
<tr><td><b>Read</b></td><td>

**Reader view** (Mozilla Readability) in paper, sepia or night · **read aloud with live word highlighting** · Atkinson Hyperlegible, Lexend and OpenDyslexic, **bundled** so they load even on sites whose security policy blocks web fonts · one-tap **WCAG 1.4.12 spacing** · ragged-right text · **fixation anchors** (bold word starts) · reading ruler and mask

</td></tr>
<tr><td><b>Focus</b></td><td>

**Stop motion**: finishes animations, freezes GIFs, stops autoplaying video · **declutter**: ads, cookie walls and sticky bars gone · **spotlight** on the paragraph you're on · numbered **click hints** for keyboard and switch users · natural-language **voice control** ("scroll down a bit", "click sign in", "next heading")

</td></tr>
<tr><td><b>Check</b></td><td>

A **14-rule WCAG 2.2 audit**: alt text, contrast with real background compositing, labels, names, headings, zoom, target size, ARIA references and more. You get a score, plain-language *why it matters* and *how to fix* for each problem, and **click-to-locate** on the page. The report exports as Markdown.

</td></tr>
<tr><td><b>Assist</b></td><td>

**On-device AI** (Chrome's built-in Gemini Nano): key points, two-sentence summaries, **plain-language rewrites with a before/after reading-grade meter**, explain a selection, ask the page a question, and **alt text for images**. No API key, no server. Without a model it falls back to extractive summaries.

</td></tr>
</table>

### Six profiles, one tap each

| Low vision | Dyslexia | Focus | Colour vision | Motor | Calm |
| --- | --- | --- | --- | --- | --- |
| 140% text, focus ring, large cursor, text lens | Lexend, WCAG spacing, ragged right, reading ruler | Declutter, stop motion, spotlight, anchors | Deutan correction | Large cursor, focus ring, stop motion, declutter | Dark, softer colour, night light, stop motion |

Profiles stack. Dyslexia + Calm is a common pairing. Tap a profile again and it undoes only the settings it changed.

## Correction, not just simulation

Most "colour-blind modes" only *simulate* colour blindness. That's useful for designers, but it doesn't help someone who is colour-blind. Accesify **daltonises**: it works out the colour information a person can't see and moves it into colours they can.

![Four copies of a red and green bar chart: the original; the same chart as someone with deuteranopia sees it, where red and green bars look identical; the chart corrected by Accesify, where red becomes pink; and the corrected chart seen with deuteranopia, where the two series are now clearly different.](docs/images/colour-vision.png)

It uses the Machado, Oliveira & Fernandes (2009) model in linear RGB. Because the simulation is linear, the whole correction `C = I + E·(I − S)` collapses into a single `feColorMatrix` that the GPU applies to the entire page. Unit tests check that greys stay neutral and that confusable pairs end up measurably further apart.

## Check any page

![The Check tab listing problems by severity. A low-contrast paragraph is outlined on the page, and the panel shows its measured ratio of 2.05 to 1 against the 4.5 to 1 it needs.](docs/images/audit.png)

<details>
<summary><b>More screenshots</b></summary>

<br>

**Reader view.** The article only, in a calm, adjustable page:

![Reader view showing the article in a clean serif layout with paper, sepia and night themes and a Listen button.](docs/images/reader.png)

**Click hints.** Every control gets a number. Type it, or say "click 3":

![Numbered yellow tags on every link, button and form field of the page.](docs/images/hints.png)

**Dark theme.** The panel follows your system theme:

![The audit view in the panel's dark theme.](docs/images/audit-dark.png)

</details>

## Install

**From a release:** download `accesify-2.0.0.zip` from [Releases](https://github.com/saatvikpatel1310/AccesifyAI/releases) and unzip it. Then open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and choose the folder.

**From source:**

```bash
git clone https://github.com/saatvikpatel1310/AccesifyAI.git
cd AccesifyAI
npm install
npm run build        # outputs dist/
```

Then **Load unpacked** → `dist/`. Click the toolbar icon (or press <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>A</kbd>) to open the panel.

> **On-device AI** needs Chrome 138 or newer on [supported hardware](https://developer.chrome.com/docs/ai/get-started#hardware). Chrome downloads the model once, on first use. Everything else works in Chrome 120+.

### Shortcuts

| Keys | Action |
| --- | --- |
| <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>A</kbd> | Open the panel |
| <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>R</kbd> | Reader view |
| <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>S</kbd> | Read aloud / pause |
| <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>H</kbd> | Click hints |

You can also right-click selected text to **read it aloud** or **explain it in plain language**. Shortcuts can be changed at `chrome://extensions/shortcuts`.

## Under the hood

Accesify has no runtime framework on the page and no backend: about 6,700 lines of strict TypeScript across three contexts.

```mermaid
flowchart LR
  P["Side panel<br/>(Preact)"] -- settings --> S[(chrome.storage)]
  S -- onChanged --> E["Content script<br/>engine + features"]
  P -- typed requests --> R["Content script<br/>actions"]
  R -- live state --> P
  W["Service worker<br/>shortcuts, menus"] -- requests --> R
```

Some of the problems solved along the way:

- **Highlighting words as they're spoken without touching the page.** A `TextMap` flattens DOM text, collapses whitespace and remembers where every character came from. Speech-engine boundary offsets map back to DOM `Range`s, which are painted with the **CSS Custom Highlight API**, so there are no wrapper elements for React or Vue to trip over.
- **Text scaling that doesn't compound.** Nested `em` sizes multiply if you scale them naively. Accesify reads every original size before writing any, pins each element to `original × scale`, keeps its line-height ratio, and re-measures after late stylesheets arrive.
- **An audit that measures the site, not your settings.** Accesify's own stylesheets are switched off while rules run. The contrast check blends translucent backgrounds up through the element's ancestors, and it skips text over background images rather than guess.
- **A shadow-DOM cascade trap.** An `!important` `:host` rule inside a shadow tree beats the host's own inline `!important` styles. A harmless-looking reset was quietly dropping the overlay under sticky headers. Screenshots caught it, and a test now guards it.
- **A storage race.** Two quick changes ("This site", then a profile) were two read-modify-write cycles on the same object, and one could be lost. Writes now run on a single queue. The end-to-end suite caught this one.
- **Surviving updates.** After an extension update, the old content script is orphaned but still running. The new copy dispatches a DOM event (events cross isolated worlds), and the old copy tears itself down.

The full tour is in **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**.

## Quality

| | |
| --- | --- |
| **203 unit tests** (Vitest) | settings, storage, colour science, daltonisation, audit rules, accessible names, voice grammar, text mapping, summariser, reading grade, image heuristics |
| **16 end-to-end tests** (Playwright) | the built extension in real Chromium, driven through its own panel against a page with planted barriers |
| **Palette test** | the panel's own colours checked against WCAG AA in light and dark (28 pairs) |
| **CI** | typecheck → unit → build and pack → e2e on every push. Tagging `v*` publishes a release zip. |

```bash
npm run check        # typecheck + unit tests + build
npm run test:e2e     # first run: npx playwright install chromium
```

## Project structure

```
src/
├─ background/        service worker: shortcuts, context menu, install-time injection
├─ content/
│  ├─ engine.ts       renders the page from settings, diffing by feature
│  ├─ features/       vision · textsize · typography · pointer · fixation · ruler · lens · motion · clutter · spotlight
│  ├─ actions/        reader · speech + textmap · hints · voice · images · article extraction
│  └─ audit/          WCAG 2.2 rules, accessible-name subset, scoring, locate
├─ panel/             Preact side panel: views, controls, design tokens
├─ ai/                built-in AI wrappers + model-free fallbacks
└─ shared/            settings model, profiles, storage, colour science, voice grammar, messages
tests/
├─ unit/              Vitest (jsdom where a DOM is needed)
├─ e2e/               Playwright: extension tests + screenshot generator
└─ fixtures/          a realistic article with planted accessibility barriers
```

## Privacy

There are no servers, accounts or analytics. AI runs on your device, and settings stay in your browser. Details, including what each permission is for, are in **[PRIVACY.md](PRIVACY.md)**.

## Roadmap

- [ ] Firefox and Edge builds
- [ ] Settings sync across devices
- [ ] Translate the page with Chrome's on-device Translator API
- [ ] Per-element contrast fixes suggested by the audit
- [ ] Chrome Web Store listing

## Contributing

Issues from people who use assistive technology are the most valuable kind. See **[CONTRIBUTING.md](CONTRIBUTING.md)**.

## License

Copyright © 2026 Saatvik Patel. All rights reserved. The source is published for viewing; see [LICENSE](LICENSE) for what is and isn't permitted. Bundled third-party components (Preact, Mozilla Readability, and the Atkinson Hyperlegible, Lexend and OpenDyslexic typefaces) keep their own licenses, listed in [NOTICE](NOTICE).

Accesify is an independent project and is not affiliated with or endorsed by Google. Chrome and Gemini are trademarks of Google LLC.
