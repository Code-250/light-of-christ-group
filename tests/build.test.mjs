import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { build } from "../scripts/build.mjs";

test("the real content builds cleanly and every listed song has data", () => {
  const { errors, songCount } = build();
  assert.deepEqual(errors, []);
  assert.ok(songCount >= 12);
  for (const page of ["dist/resources.html", "dist/en/resources.html"]) {
    const html = readFileSync(page, "utf8");
    const slugs = [...html.matchAll(/song\.html\?s=([a-z0-9-]+)/g)].map(m => m[1]);
    assert.ok(slugs.length >= 12, `${page} lists songs`);
    for (const s of slugs) assert.ok(existsSync(`dist/data/songs/${s}.json`), `${s} has data`);
  }
  assert.ok(!existsSync("dist/content") && !existsSync("dist/ref") && !existsSync("dist/node_modules"), "only the site is published");
});
