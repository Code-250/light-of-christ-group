# Light of Christ Group website

Bilingual static site (Kinyarwanda at `/`, English at `/en/`) for a Rwandan worship ministry.

## Editing songs and albums (no code)

1. Open **`/admin/`** on the live site and sign in with GitHub. You need write access to this repo.
2. **Indirimbo / Songs**: title, key, credit, and the lyrics with chords in `[brackets]` right before the syllable:
   `[G]Christ, whose glory [C]fills the [G]skies`. Leave a blank line between verses. `{c: Chorus}` adds a section label.
   Kinyarwanda first; if the English lyrics are empty, the English page shows the Kinyarwanda ones.
3. **Alubumu / Releases**: title, type, year, cover (square, under 400 KB) and the songs in order.
4. Save. About 3 minutes later the site is updated, **if** the checks pass. If a chord sheet has a mistake
   (e.g. a missing `]`), the site keeps the previous version and the
   [Actions tab](../../actions) shows the error in plain words.

Musicians can switch any song to any key on the website. ChordSheetJS works out the chords at build time.

## How it works

| Piece | What it does |
|---|---|
| `content/songs/*.json`, `content/releases/*.json` | The CMS data (Sveltia CMS, `admin/config.yml`) |
| `scripts/build.mjs` + `scripts/lib.mjs` | Builds `dist/`: checks every chord sheet with [ChordSheetJS](https://github.com/martijnversluis/ChordSheetJS), precomputes all 12 keys into `data/songs/<slug>.json` (~4 KB each, so visitors never download the 400 KB library), and fills the Songs page lists |
| `site.js` | Menu, FAQ, and the song viewer (chords above lyrics, key picker, print) |
| `.github/workflows/site.yml` | On every push (CMS saves included): tests, CMS config schema check, build, [lychee](https://github.com/lycheeverse/lychee) link check, [Lighthouse CI](https://github.com/GoogleChrome/lighthouse-ci) (mobile; performance ≥ 90, accessibility/best practices ≥ 95, SEO ≥ 90); deploys to GitHub Pages only if all pass. Also runs weekly to catch external links that broke. |

Fonts (Cardo, Mr Dafoe; SIL OFL) are self-hosted in `assets/fonts/` to avoid a render-blocking third-party request.

## Developing

```bash
npm ci
npm run dev          # build and serve dist/ at http://localhost:8080
npm test             # unit tests
npm run check        # tests + build + lychee + Lighthouse (needs `brew install lychee` and Chrome)
```

The Songs page lists live between `<!-- songs:start -->` markers in `resources.html`; don't edit them by hand.
Kinyarwanda copy written by AI still needs a native speaker's review.
