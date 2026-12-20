// Pure build helpers: turn CMS content (content/*.json) into what the site serves.
// ChordSheetJS runs here, at build time, so visitors never download it (≈400 KB).
import { ChordProParser, ChordLyricsPair, Chord, Tag } from "chordsheetjs";

export const LOCALES = ["rw", "en"];
export const DEFAULT_LOCALE = "rw";

export const MAJOR_KEYS = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
export const MINOR_KEYS = ["Cm", "C#m", "Dm", "Ebm", "Em", "Fm", "F#m", "Gm", "G#m", "Am", "Bbm", "Bm"];

const RELEASE_TYPES = {
  album: { rw: "Alubumu", en: "Album" },
  ep: { rw: "EP", en: "EP" },
  single: { rw: "Indirimbo imwe", en: "Single" },
};

// Strict chord shape on top of Chord.parse (which reads "Hallelujah" as an H chord): root A–G,
// optional #/b, common suffixes, optional /bass. "N.C." (no chord) is allowed too.
const CHORD_RE = /^(?:N\.?C\.?|[A-G](?:#|b)?(?:maj|min|m|dim|aug|sus|add|alt|M|Δ|ø|°|\+|-|#|b|\d|\(|\)|,)*(?:\/[A-G](?:#|b)?)?)$/;
export const isChord = c => CHORD_RE.test(c) && (/^N\.?C/.test(c) || !!Chord.parse(c));

export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** A field for one locale, falling back to the other locale, then to a top-level value. */
export function pick(entry, locale, field) {
  const order = [locale, ...LOCALES.filter(l => l !== locale)];
  for (const l of order) {
    const v = entry?.[l]?.[field];
    if (v !== undefined && v !== null && v !== "") return v;
  }
  const top = entry?.[field];
  return top === undefined || top === null ? "" : top;
}

/** Spell rare theory accidentals the way players read them: Cb→B, Fb→E, E#→F, B#→C. */
export function respell(chord) {
  const fix = { Cb: "B", Fb: "E", "E#": "F", "B#": "C" };
  return chord.replace(/(^|\/)(Cb|Fb|E#|B#)/g, (_, pre, note) => pre + fix[note]);
}

/** Keys a song can be moved to: the 12 keys of its own mode (major or minor). */
export function keysFor(key) {
  if (MAJOR_KEYS.includes(key)) return MAJOR_KEYS;
  if (MINOR_KEYS.includes(key)) return MINOR_KEYS;
  return null;
}

/** Plain-language error with the line and column ChordSheetJS reports. */
function sheetError(where, err) {
  const loc = err?.location?.start;
  const at = loc ? ` (line ${loc.line}, column ${loc.column})` : "";
  let hint = err?.message || String(err);
  if (/Expected .*\]/.test(hint)) hint = "a chord is missing its closing ] bracket";
  return `${where}${at}: ${hint}`;
}

/**
 * Parse a ChordPro sheet ([G]lyrics). Returns { song, paragraphs, chords } or throws a
 * readable error. paragraphs: [{ type, lines: [ {label} | [[chord, lyric], ...] ] }]
 */
export function parseSheet(text, where) {
  let song;
  try {
    song = new ChordProParser().parse(text.replace(/\r\n?/g, "\n"));
  } catch (err) {
    throw new Error(sheetError(where, err));
  }
  const chords = new Set();
  const paragraphs = [];
  for (const p of song.paragraphs) {
    const lines = [];
    for (const line of p.lines) {
      const pairs = [];
      for (const item of line.items) {
        if (item instanceof ChordLyricsPair) {
          const chord = (item.chords || "").trim();
          if (chord) {
            if (!isChord(chord)) throw new Error(`${where}: "${chord}" is not a chord we can read (examples: G, Em, D/F#, Cmaj7, Asus4)`);
            chords.add(chord);
          }
          // ChordSheetJS splits lyrics at word breaks; join chordless pieces back onto the previous one.
          if (!chord && pairs.length) pairs[pairs.length - 1][1] += item.lyrics || "";
          else pairs.push([chord, item.lyrics || ""]);
        } else if (item instanceof Tag && item.isRenderable() && item.value) {
          lines.push({ label: item.value });
        }
      }
      if (pairs.length) lines.push(pairs);
    }
    if (lines.length) paragraphs.push({ type: p.type === "indeterminate" || p.type === "none" ? "" : p.type, lines });
  }
  return { song, paragraphs, chords };
}

/** For each target key, a map from every chord in the sheet to its spelling in that key. */
export function transpositionTable(parsedSheets, key) {
  const targets = keysFor(key);
  const table = {};
  for (const target of targets) {
    const map = {};
    for (const parsed of parsedSheets) {
      const song = parsed.song.setKey(key);
      const moved = song.changeKey(target);
      const from = song.paragraphs.flatMap(p => p.lines.flatMap(l => l.items));
      const to = moved.paragraphs.flatMap(p => p.lines.flatMap(l => l.items));
      from.forEach((item, i) => {
        if (item instanceof ChordLyricsPair && item.chords?.trim()) map[item.chords.trim()] = respell(to[i].chords.trim());
      });
    }
    table[target] = map;
  }
  return table;
}

export function releaseLabel(release, locale) {
  const title = pick(release, locale, "title");
  const type = RELEASE_TYPES[pick(release, locale, "type")];
  const year = pick(release, locale, "year");
  if (!type || !year) return title;
  return locale === "rw" ? `${title} (${type.rw} ${year})` : `${title} (${year} ${type.en})`;
}

/** "/assets/covers/x.svg" (as the CMS stores it) → "assets/covers/x.svg" (relative to the site root). */
export function sitePath(p) {
  return String(p || "").replace(/^\.?\/+/, "");
}

/** Releases newest first; same year → alphabetical. */
export function sortReleases(releases) {
  return [...releases].sort((a, b) =>
    (Number(pick(b.data, "en", "year")) || 0) - (Number(pick(a.data, "en", "year")) || 0) ||
    String(pick(a.data, "en", "title")).localeCompare(String(pick(b.data, "en", "title"))));
}

/**
 * Validate and compile the whole catalog. songs/releases: [{ slug, data }].
 * Returns { errors, warnings, songs: {slug: compiled}, releases: [sorted] }.
 */
export function compileCatalog(songs, releases, { coverExists = () => true } = {}) {
  const errors = [];
  const warnings = [];
  const out = {};
  const sortedReleases = sortReleases(releases);

  for (const { slug, data } of [...songs, ...releases]) {
    if (!SLUG_RE.test(slug)) errors.push(`${slug}: file names must be lowercase words joined by dashes, e.g. morning-star`);
  }

  // Each song's "original release": the oldest release it appears on.
  const home = {};
  for (const r of [...sortedReleases].reverse()) {
    const list = pick(r.data, DEFAULT_LOCALE, "songs") || [];
    if (!Array.isArray(list)) { errors.push(`Release "${r.slug}": songs must be a list`); continue; }
    for (const s of list) {
      if (!songs.some(x => x.slug === s)) errors.push(`Release "${pick(r.data, "en", "title")}" lists song "${s}", but there is no such song`);
      home[s] ??= r;
    }
    const cover = pick(r.data, DEFAULT_LOCALE, "cover");
    if (!cover) warnings.push(`Release "${r.slug}" has no cover image`);
    else if (!coverExists(sitePath(cover))) errors.push(`Release "${r.slug}": cover image ${cover} is missing`);
    if (!RELEASE_TYPES[pick(r.data, DEFAULT_LOCALE, "type")]) errors.push(`Release "${r.slug}": type must be album, ep or single`);
  }

  for (const { slug, data } of songs) {
    const where = `Song "${pick(data, "en", "title") || slug}"`;
    if (!pick(data, DEFAULT_LOCALE, "title")) errors.push(`${where}: title is empty`);
    const key = pick(data, DEFAULT_LOCALE, "key");
    const sheets = {};
    const parsed = [];
    try {
      for (const l of LOCALES) {
        const own = data?.[l]?.lyrics;
        if (own && own.trim()) { const p = parseSheet(own, `${where} (${l.toUpperCase()} lyrics)`); sheets[l] = p.paragraphs; parsed.push(p); }
      }
    } catch (err) { errors.push(err.message); continue; }

    const hasChords = parsed.some(p => p.chords.size);
    let keys = null;
    if (hasChords) {
      if (!key) { errors.push(`${where}: has chords, so its key must be set (e.g. G or Em)`); continue; }
      if (!keysFor(key)) { errors.push(`${where}: key "${key}" is not one we know. Use one of ${MAJOR_KEYS.join(", ")} or a minor key like Em`); continue; }
      keys = transpositionTable(parsed, key);
    }
    if (!home[slug]) warnings.push(`${where} is not on any release; it will be listed under "other songs"`);

    const r = home[slug];
    out[slug] = {
      slug,
      key: hasChords ? key : "",
      title: Object.fromEntries(LOCALES.map(l => [l, pick(data, l, "title")])),
      credit: Object.fromEntries(LOCALES.map(l => [l, pick(data, l, "credit")])),
      release: r ? Object.fromEntries(LOCALES.map(l => [l, releaseLabel(r.data, l)])) : null,
      cover: r ? sitePath(pick(r.data, DEFAULT_LOCALE, "cover")) : "",
      // Each locale's own sheet; a locale without lyrics falls back to the other one.
      sheet: Object.fromEntries(LOCALES.map(l => [l, sheets[l] || sheets[LOCALES.find(x => sheets[x])] || null])),
      keys,
    };
  }
  return { errors, warnings, songs: out, releases: sortedReleases };
}

const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const UI = {
  rw: { artwork: "ifoto ya alubumu", other: "Izindi ndirimbo" },
  en: { artwork: "artwork", other: "Other songs" },
};

/** The discography markup on the Songs page, for one locale. root: "" or "../". */
export function renderDiscography(catalog, locale, root) {
  const songLink = slug => {
    const s = catalog.songs[slug];
    return s ? `            <li><a href="song.html?s=${esc(slug)}">${esc(s.title[locale])}</a></li>` : "";
  };
  const parts = catalog.releases.map((r, i) => {
    const id = `r-${r.slug}`;
    const title = pick(r.data, locale, "title");
    const cover = sitePath(pick(r.data, DEFAULT_LOCALE, "cover"));
    const list = (pick(r.data, DEFAULT_LOCALE, "songs") || []).map(songLink).filter(Boolean).join("\n");
    return `      <article class="release" aria-labelledby="${id}">
        ${cover ? `<img src="${esc(root + cover)}" width="258" height="258" alt="${esc(title)}: ${UI[locale].artwork}"${i ? ' loading="lazy"' : ""}>` : ""}
        <div>
          <h3 id="${id}">${esc(releaseLabel(r.data, locale))}</h3>
          <ul>
${list}
          </ul>
        </div>
      </article>`;
  });
  const onRelease = new Set(catalog.releases.flatMap(r => pick(r.data, DEFAULT_LOCALE, "songs") || []));
  const loose = Object.keys(catalog.songs).filter(s => !onRelease.has(s))
    .sort((a, b) => catalog.songs[a].title[locale].localeCompare(catalog.songs[b].title[locale]));
  if (loose.length) {
    parts.push(`      <article class="release release-other" aria-labelledby="r-other">
        <div>
          <h3 id="r-other">${UI[locale].other}</h3>
          <ul>
${loose.map(songLink).join("\n")}
          </ul>
        </div>
      </article>`);
  }
  return parts.join("\n");
}
