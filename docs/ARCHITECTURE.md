# Architecture

Accesify is a Manifest V3 extension with three runtime contexts and one rule: **settings flow through storage, actions flow through messages.**

```mermaid
flowchart LR
  subgraph Panel["Side panel (Preact)"]
    UI[Views & controls]
    AI[On-device AI<br/>Gemini Nano]
  end
  subgraph Worker["Service worker"]
    CMD[Shortcuts &<br/>context menu]
  end
  subgraph Page["Content script (every tab)"]
    ENG[Engine] --> F[Features<br/>vision · type · motion · …]
    R[Router] --> A[Actions<br/>reader · speech · hints · voice · audit]
    O[(Shadow-root<br/>overlay)]
    F --> O
    A --> O
  end
  S[(chrome.storage)]

  UI -- write settings --> S
  S -- onChanged --> ENG
  UI -- typed requests --> R
  CMD -- typed requests --> R
  A -- live state broadcast --> UI
  AI -. page text .- R
```

## Contexts

| Context | Entry | Job |
| --- | --- | --- |
| Content script | `src/content/index.ts` | Runs at `document_start` in every http(s)/file page. Renders the page from settings (no flash of unadjusted content) and serves one-shot actions. |
| Side panel | `src/panel/main.tsx` | The UI. Edits settings, sends actions, runs on-device AI. Follows the active tab of its window. |
| Service worker | `src/background/index.ts` | Wires shortcuts and the context menu to the other two. Holds no state, because MV3 kills idle workers. |

## Settings: storage is the only source of truth

`src/shared/settings.ts` defines one flat `Settings` object. `normalize()` clamps numbers, validates enums and drops unknown keys, so anything read back from storage is safe to render.

Storage holds `global` settings and `sites[hostname]` forks. A site fork **replaces** the global settings instead of layering over them, so what the panel shows is exactly what the page gets. Writes are read-modify-write, so they run on a single promise queue. Without it, two quick changes can interleave and one is lost. (The e2e suite caught exactly that race.)

The panel writes and every content script reacts through `storage.onChanged`. There is no message plumbing for settings, and a change made in one window shows up in every tab of that site.

## The engine

`Engine.render(settings)` diffs against what it last rendered and calls only the features whose keys changed:

```ts
interface Feature {
  keys: readonly (keyof Settings)[];
  apply(next: Settings, prev: Settings | null): void; // idempotent, self-reverting
  destroy?(): void;
}
```

Features have no "disable" hook: `apply` with default values must fully undo the feature. Pausing renders `DEFAULTS` and keeps the stored settings.

| Feature | Technique |
| --- | --- |
| `vision` | One composed `filter` on `<html>` (a root filter doesn't create a containing block, so `position: fixed` survives). Daltonisation runs through an in-document SVG `feColorMatrix` in linear RGB. |
| `textsize` | Pins each text element to `original × scale`. It reads every size first and then writes, so it never measures its own output, and it preserves line-height ratios. Re-measures after `load` once late CSS and fonts have landed. |
| `typography` | Bundled `@font-face` from `chrome-extension://` URLs, which most page CSPs allow. Icon fonts and code are excluded. |
| `fixation` | Wraps text nodes in `<span data-afx>` and keeps the original string, so turning it off restores text byte-for-byte. Work is chunked into `requestIdleCallback`. |
| `motion` | Collapses animation durations, so content lands on its end state instead of sticking at a frame. Freezes GIFs onto a canvas. Pauses media that starts without a user gesture. |
| `clutter` | Ad and consent selectors, plus geometry rules for sticky bars: unpin the top, hide the bottom, leave modals alone. |
| `ruler`, `lens`, `spotlight` | rAF-driven overlays in the shadow root. They follow the pointer and keyboard focus. |

## The overlay

All on-page UI renders in one open shadow root on a fixed, max-z-index host, so site CSS can't touch it and it can't leak styles out.

A cascade detail that cost a bug: an `!important` rule on `:host` *inside* the shadow tree beats the host element's own inline `!important` styles. A `:host { all: initial !important }` reset silently removed the host's positioning, and the overlay painted under sticky headers. The host's styles now live only inline, and an e2e test asserts its stacking.

## Read aloud

`textmap.ts` flattens a block's text nodes into one speakable string with collapsed whitespace and records, for every character, which node and offset it came from. `SpeechSynthesisUtterance` boundary events report character offsets into that string. The map turns them back into DOM `Range`s, which are painted with the **CSS Custom Highlight API**. Nothing is wrapped and the page DOM never changes. Speech goes one sentence (`Intl.Segmenter`) per utterance, which also avoids Chrome stalling on long utterances.

## The audit

`src/content/audit/rules.ts` holds 14 rules. Each rule receives a `Ctx` with injectable `visible`, `rendered`, `track` and `ours` functions, so the logic is unit-tested in jsdom and the layout-dependent parts are tested in real Chromium. While a run is in progress, Accesify switches off its own stylesheets so the audit measures the site, not the user's adjustments. Contrast composites translucent backgrounds up the ancestor chain and gives up honestly when a background image is involved.

## Lifecycle and hand-over

After an extension update, the old content script keeps running but can no longer reach the extension. A new copy dispatches `accesify:takeover` on `document`. DOM events cross isolated worlds, so the old copy tears down its features and listeners, and anything left over is purged by its `data-accesify` tag.

## On-device AI

`src/ai/index.ts` wraps Chrome's built-in **Summarizer** and **Prompt** APIs (Gemini Nano). It feature-detects them, reports download progress, supports aborting, and fits input to the model's quota. Streams are handled in both the old cumulative format and the new delta format. Page text is extracted by the content script and processed in the panel, and it never leaves the device. When no model is available, `src/ai/fallback.ts` provides an extractive summariser and a Flesch–Kincaid grade meter. The meter is also used to show how much easier a rewrite reads.
