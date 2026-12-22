# Contributing

Accesify is a personal project and its code is not open source (see
[LICENSE](LICENSE)), but bug reports and ideas are very welcome. Reports from
people who use assistive technology are especially valuable.

## Reporting a problem

Websites differ wildly, so the most useful bug report lets me see what you saw:

- **The page.** A public address where it happens. If it's a page behind a
  login, find a public page that shows the same problem rather than sharing
  anything private.
- **What's switched on.** Copy the **Rx** line from the top of the panel (for
  example `LEXEND · SPACING · DARK`). It lists every active adjustment.
- **What happened, and what you expected.**
- **Audit results you think are wrong?** Open **Check**, press **Copy report**,
  and paste the Markdown along with which finding is wrong.
- **Your setup.** Chrome version, operating system, and any assistive
  technology you use (screen reader, voice control, switch access, magnifier).

Open an issue at
[github.com/saatvikpatel1310/AccesifyAI/issues](https://github.com/saatvikpatel1310/AccesifyAI/issues).

## Working on Accesify

Requires Node 20 or newer.

```bash
npm install
npm run dev     # rebuilds dist/ on every change
```

Load `dist/` as an unpacked extension in `chrome://extensions` (Developer mode
on), then click the toolbar icon to open the panel. After a rebuild, reload
the extension and refresh the page you're testing.

Before a pull request:

```bash
npm run check                       # typecheck, unit tests, build
npx playwright install chromium     # first time only
npm run test:e2e                    # the extension in real Chromium
```

Ground rules:

- Page features live in `src/content/features` and must undo themselves
  completely when their settings return to the defaults.
- Audit rules come with plain-language "why" and "fix" text and a unit test.
- Panel colours come from the tokens in `src/panel/styles.css`; the palette
  test checks their contrast in both themes.
- Nothing leaves the device: no network requests, no analytics.
