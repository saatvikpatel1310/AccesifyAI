# Contributing

Thanks for helping make the web easier to use. Bug reports from people who rely on assistive technology are especially valuable. If something doesn't work with your screen reader, switch, voice setup or reading needs, please open an issue.

## Setup

```bash
npm install
npm run dev          # rebuilds dist/ on change
```

Load `dist/` at `chrome://extensions` (Developer mode → **Load unpacked**). After a rebuild, press the reload icon on the Accesify card, then refresh the page you're testing.

## Before you open a pull request

```bash
npm run check        # typecheck + unit tests + build
npx playwright install chromium   # first time only
npm run test:e2e     # the real extension in real Chromium
```

- **New page feature?** Add a `Feature` in `src/content/features/`. Its `apply` must be idempotent and must undo itself when its settings return to the defaults. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
- **New audit rule?** Add it to `src/content/audit/rules.ts` with plain-language `why` and `fix` text, plus a jsdom unit test.
- **UI change?** Use the tokens in `src/panel/styles.css`. `tests/unit/palette.test.ts` checks text contrast in both themes. Every control needs a keyboard path and an accessible name.
- **Screenshots** in the README are generated with `SCREENSHOTS=1 npx playwright test screenshots`.

## Commit style

[Conventional Commits](https://www.conventionalcommits.org/): `feat(content): …`, `fix(panel): …`, `test: …`, `docs: …`. Keep each commit to one change.
