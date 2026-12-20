import { test } from "node:test";
import assert from "node:assert/strict";
import { pick, respell, parseSheet, transpositionTable, compileCatalog, renderDiscography, releaseLabel, sitePath } from "../scripts/lib.mjs";

test("pick falls back to the other locale, then top level", () => {
  assert.equal(pick({ rw: { t: "Muraho" }, en: { t: "" } }, "en", "t"), "Muraho");
  assert.equal(pick({ rw: {}, en: { t: "Hi" } }, "rw", "t"), "Hi");
  assert.equal(pick({ t: "top" }, "rw", "t"), "top");
  assert.equal(pick({}, "rw", "t"), "");
});

test("respell turns theory spellings into what players read", () => {
  assert.equal(respell("Cb"), "B");
  assert.equal(respell("E#m7"), "Fm7");
  assert.equal(respell("Gb/Cb"), "Gb/B");
  assert.equal(respell("Bb"), "Bb");
});

test("parseSheet keeps chord/lyric pairs, sections and labels", () => {
  const { paragraphs, chords } = parseSheet("{c: Chorus}\n[G]Christ, whose [C/E]glory\nplain\n\n{start_of_chorus}\n[D]Sing\n{end_of_chorus}", "t");
  assert.deepEqual([...chords], ["G", "C/E", "D"]);
  assert.deepEqual(paragraphs[0].lines[0], { label: "Chorus" });
  assert.deepEqual(paragraphs[0].lines[1], [["G", "Christ, whose "], ["C/E", "glory"]]);
  assert.deepEqual(paragraphs[0].lines[2], [["", "plain"]]);
  assert.equal(paragraphs[1].type, "chorus");
});

test("parseSheet reports an unclosed bracket in plain words with the line", () => {
  assert.throws(() => parseSheet("ok\n[G unclosed", "Song X"), /Song X \(line 2, column \d+\): a chord is missing its closing \] bracket/);
});

test("parseSheet rejects things that are not chords", () => {
  assert.throws(() => parseSheet("[Hallelujah]praise", "Song X"), /"Hallelujah" is not a chord/);
});

test("transposition uses sensible spellings in every key", () => {
  const p = parseSheet("[G]a [C/E]b [Bb]c [F#m]d [D7sus4]e [Em]f", "t");
  const t = transpositionTable([p], "G");
  assert.equal(Object.keys(t).length, 12);
  assert.deepEqual(t.G, { G: "G", "C/E": "C/E", Bb: "Bb", "F#m": "F#m", D7sus4: "D7sus4", Em: "Em" });
  assert.deepEqual(t.D, { G: "D", "C/E": "G/B", Bb: "F", "F#m": "C#m", D7sus4: "A7sus4", Em: "Bm" });
  assert.equal(t.Db.Bb, "E"); // ChordSheetJS says Fb
  for (const map of Object.values(t)) for (const c of Object.values(map)) assert.doesNotMatch(c, /(^|\/)(Cb|Fb|E#|B#)/);
});

test("minor-key songs move between minor keys", () => {
  const t = transpositionTable([parseSheet("[Em]a [C]b [D/F#]c [B7]d", "t")], "Em");
  assert.ok(t.Am && !t.C);
  assert.deepEqual(t.Am, { Em: "Am", C: "F", "D/F#": "G/B", B7: "E7" });
});

test("release labels in both languages", () => {
  const r = { rw: { title: "Morning Star (Live)", type: "album", year: 2026 } };
  assert.equal(releaseLabel(r, "rw"), "Morning Star (Live) (Alubumu 2026)");
  assert.equal(releaseLabel(r, "en"), "Morning Star (Live) (2026 Album)");
  assert.equal(sitePath("/assets/covers/a.svg"), "assets/covers/a.svg");
});

const song = (title, lyrics, key = "G") => ({ rw: { title, key, lyrics, credit: "Amagambo" }, en: { title, key, credit: "Words" } });
const rel = (title, year, songs, type = "single") => ({ rw: { title, type, year, cover: "/assets/covers/x.svg", songs } });

test("compileCatalog: original release is the oldest one, English falls back to Kinyarwanda lyrics", () => {
  const c = compileCatalog(
    [{ slug: "a", data: song("A", "[G]Hi") }, { slug: "b", data: song("B", "") }],
    [{ slug: "new", data: rel("New", 2026, ["a", "b"], "album") }, { slug: "old", data: rel("Old", 2020, ["a"]) }],
  );
  assert.deepEqual(c.errors, []);
  assert.equal(c.songs.a.release.en, "Old (2020 Single)");
  assert.deepEqual(c.songs.a.sheet.en, c.songs.a.sheet.rw);
  assert.equal(c.songs.b.sheet.rw, null);
  assert.equal(c.songs.b.keys, null);
  assert.deepEqual(c.releases.map(r => r.slug), ["new", "old"]);
});

test("compileCatalog collects every problem instead of stopping at the first", () => {
  const c = compileCatalog(
    [{ slug: "a", data: song("A", "[G unclosed") }, { slug: "b", data: song("B", "[G]x", "") }, { slug: "Bad Name", data: song("C", "") }],
    [{ slug: "r", data: rel("R", 2024, ["a", "missing"]) }],
    { coverExists: () => false },
  );
  const all = c.errors.join("\n");
  assert.match(all, /closing \] bracket/);
  assert.match(all, /key must be set/);
  assert.match(all, /lists song "missing"/);
  assert.match(all, /cover image .* is missing/);
  assert.match(all, /Bad Name: file names must be lowercase/);
});

test("renderDiscography escapes text, lists loose songs, lazy-loads all but the first cover", () => {
  const c = compileCatalog(
    [{ slug: "a", data: song("A <b>", "") }, { slug: "z", data: song("Zed", "") }, { slug: "y", data: song("Why", "") }],
    [{ slug: "r1", data: rel("R1", 2025, ["a"]) }, { slug: "r2", data: rel("R2", 2024, ["y"]) }],
  );
  const html = renderDiscography(c, "rw", "../");
  assert.match(html, /A &lt;b&gt;/);
  assert.match(html, /src="..\/assets\/covers\/x.svg"/);
  assert.match(html, /Izindi ndirimbo[\s\S]*song.html\?s=z/);
  assert.equal((html.match(/loading="lazy"/g) || []).length, 1);
});
