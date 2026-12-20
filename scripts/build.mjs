// Build the site into dist/: copy the static pages, compile songs from content/ with ChordSheetJS,
// and fill the Songs page lists. Exits non-zero on any content error, so a broken edit never deploys.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { compileCatalog, renderDiscography } from "./lib.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DIST = join(ROOT, "dist");
const START = "<!-- songs:start -->";
const END = "<!-- songs:end -->";
// Public address of the site; hreflang links must be absolute (Lighthouse/SEO).
const SITE_URL = (process.env.SITE_URL || "https://code-250.github.io/light-of-christ-group/").replace(/\/?$/, "/");
const BIG_IMAGE = 400 * 1024; // keep pages light on slow mobile data

function readEntries(dir) {
  const errors = [];
  const entries = [];
  for (const f of readdirSync(join(ROOT, dir)).filter(f => f.endsWith(".json")).sort()) {
    try {
      entries.push({ slug: f.replace(/\.json$/, ""), data: JSON.parse(readFileSync(join(ROOT, dir, f), "utf8")) });
    } catch (err) {
      errors.push(`${dir}/${f} is not valid JSON: ${err.message}`);
    }
  }
  return { entries, errors };
}

export function build() {
  const songs = readEntries("content/songs");
  const releases = readEntries("content/releases");
  const catalog = compileCatalog(songs.entries, releases.entries, { coverExists: p => existsSync(join(ROOT, p)) });
  const errors = [...songs.errors, ...releases.errors, ...catalog.errors];
  const warnings = [...catalog.warnings];

  for (const dir of ["assets"]) {
    const walk = d => readdirSync(d).forEach(f => {
      const p = join(d, f);
      const st = statSync(p);
      if (st.isDirectory()) walk(p);
      else if (st.size > BIG_IMAGE) warnings.push(`${p.slice(ROOT.length + 1)} is ${(st.size / 1024).toFixed(0)} KB; please upload images under ${BIG_IMAGE / 1024} KB (slow mobile data)`);
    });
    walk(join(ROOT, dir));
  }

  if (errors.length) return { errors, warnings };

  rmSync(DIST, { recursive: true, force: true });
  mkdirSync(DIST);
  const pages = readdirSync(ROOT).filter(f => f.endsWith(".html"));
  for (const f of [...pages, "styles.css", "site.js", "robots.txt", "assets", "admin", "en"]) {
    if (existsSync(join(ROOT, f))) cpSync(join(ROOT, f), join(DIST, f), { recursive: true });
  }

  mkdirSync(join(DIST, "data", "songs"), { recursive: true });
  for (const [slug, song] of Object.entries(catalog.songs)) {
    writeFileSync(join(DIST, "data", "songs", `${slug}.json`), JSON.stringify(song));
  }

  // hreflang alternates: relative in the source pages, absolute on the published site.
  for (const file of [...pages, ...readdirSync(join(DIST, "en")).filter(f => f.endsWith(".html")).map(f => `en/${f}`)]) {
    const path = join(DIST, file);
    const dir = file.includes("/") ? "en/" : "";
    const html = readFileSync(path, "utf8").replace(/(<link rel="alternate" hreflang="[^"]+" href=")([^"]+)"/g,
      (_, pre, href) => `${pre}${new URL(dir + href, SITE_URL).href}"`);
    writeFileSync(path, html);
  }

  for (const [file, locale, root] of [["resources.html", "rw", ""], ["en/resources.html", "en", "../"]]) {
    const path = join(DIST, file);
    const html = readFileSync(path, "utf8");
    const a = html.indexOf(START);
    const b = html.indexOf(END);
    if (a < 0 || b < a) { errors.push(`${file} is missing the ${START} … ${END} markers`); continue; }
    writeFileSync(path, html.slice(0, a + START.length) + "\n" + renderDiscography(catalog, locale, root) + "\n      " + html.slice(b));
  }
  return { errors, warnings, songCount: Object.keys(catalog.songs).length, releaseCount: catalog.releases.length };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { errors, warnings, songCount, releaseCount } = build();
  for (const w of warnings) console.warn(`warning: ${w}`);
  if (errors.length) {
    console.error(`\nThe site was NOT built. Please fix ${errors.length === 1 ? "this" : "these"} in the CMS:\n`);
    for (const e of errors) console.error(`  ✗ ${e}`);
    process.exit(1);
  }
  console.log(`Built dist/: ${songCount} songs, ${releaseCount} releases.`);
}
