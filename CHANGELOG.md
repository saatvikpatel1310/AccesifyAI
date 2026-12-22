# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [2.0.0] - 2026-12-21

A ground-up rewrite. Nothing from 1.x was carried over.

### Added

- **Side panel** with a live "Rx" summary of active adjustments, six stackable profiles, and per-site or global settings.
- **See:** text-only scaling with a minimum size; smart dark mode that keeps photos natural; yellow-on-black and black-on-white high contrast; saturation; night light. **Colour-vision correction (daltonisation)** for protan, deutan and tritan, plus designer simulations and greyscale. Large cursor, two-tone focus ring, link highlighting, hover text lens.
- **Read:** Atkinson Hyperlegible, Lexend and OpenDyslexic bundled with the extension; WCAG 1.4.12 spacing; ragged-right text; fixation anchors; reading ruler and mask. Reader view built on Mozilla Readability. **Read aloud with live word highlighting** via the CSS Custom Highlight API.
- **Focus:** stop motion (animations, GIFs, autoplay), declutter (ads, consent walls, sticky bars), spotlight.
- **Hands-free:** numbered click hints and natural-language voice control.
- **Check:** a 14-rule WCAG 2.2 audit with a score, plain-language guidance, locate-on-page, and a Markdown export.
- **Assist:** on-device AI (Gemini Nano) for key points, short summaries, plain-language rewrites with a reading-grade meter, explain-selection, ask-the-page, and alt-text generation. Model-free fallbacks.
- Keyboard shortcuts and context-menu actions.
- TypeScript + esbuild build, 200+ unit tests, an end-to-end suite in real Chromium, and CI.

### Removed

- The 1.x popup and every legacy script.

## [1.0.1] - 2025

- First prototype: popup with reading mode, dyslexia font, colour filters, basic voice commands and filename-based alt text.

[2.0.0]: https://github.com/saatvikpatel1310/AccesifyAI/releases/tag/v2.0.0
