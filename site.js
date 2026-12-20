const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const SWING = "cubic-bezier(.45, .05, .55, .95)"; // jQuery "swing", as used by the reference

// Slide an element's height between 0 and its natural size (like jQuery slideDown/slideUp).
function slide(el, open, duration) {
  if (el._anim) el._anim.cancel();
  const start = el.getBoundingClientRect().height;
  el.style.height = "auto";
  const end = open ? el.getBoundingClientRect().height : 0;
  if (reduceMotion) { el.style.height = ""; return Promise.resolve(); }
  el.style.height = "";
  el._anim = el.animate([{ height: start + "px" }, { height: end + "px" }], { duration, easing: SWING });
  return el._anim.finished.then(() => { el._anim = null; }).catch(() => {});
}

// ---------- Fixed header shrinks on scroll (desktop) ----------
(() => {
  const header = document.querySelector(".site-header");
  if (!header) return;
  const update = () => header.classList.toggle("scrolled", window.scrollY > 0);
  update();
  window.addEventListener("scroll", update, { passive: true });
})();

// ---------- Mobile menu: slides down over 500ms ----------
(() => {
  const toggle = document.getElementById("menuToggle");
  const menu = document.getElementById("menu");
  if (!toggle || !menu) return;
  let open = false;

  function setMenu(next, { focusToggle = false } = {}) {
    if (next === open) return;
    open = next;
    toggle.setAttribute("aria-expanded", String(open));
    menu.classList.add("animating");
    if (open) { menu.classList.add("open"); if (!menu._anim) menu.style.height = "0px"; }
    else menu.classList.remove("open");
    slide(menu, open, 500).then(() => {
      if (!open) menu.classList.remove("animating");
    });
    if (focusToggle) toggle.focus();
  }

  toggle.addEventListener("click", () => setMenu(!open));
  menu.addEventListener("click", e => { if (e.target.closest("a")) setMenu(false); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && open) setMenu(false, { focusToggle: true }); });
  document.addEventListener("click", e => { if (open && !e.target.closest(".main-nav")) setMenu(false); });
  window.addEventListener("resize", () => {
    if (window.innerWidth > 980 && open) { open = false; toggle.setAttribute("aria-expanded", "false"); menu.classList.remove("open", "animating"); }
  });
})();

// ---------- FAQ accordion: one open at a time, 700ms slide ----------
(() => {
  const items = [...document.querySelectorAll(".faq details")];
  if (!items.length) return;

  function openItem(d) {
    d.open = true;
    d.classList.add("is-open");
    const panel = d.querySelector(".answer");
    panel.style.height = "0px";
    slide(panel, true, 700).then(() => { panel.style.height = ""; });
  }
  function closeItem(d) {
    d.classList.remove("is-open");
    const panel = d.querySelector(".answer");
    slide(panel, false, 700).then(() => {
      if (!d.classList.contains("is-open")) d.open = false;
      panel.style.height = "";
    });
  }

  items.forEach(d => {
    d.querySelector("summary").addEventListener("click", e => {
      e.preventDefault();
      if (d.classList.contains("is-open")) { closeItem(d); return; }
      items.filter(o => o !== d && o.classList.contains("is-open")).forEach(closeItem); // close the others at the same time
      openItem(d);
    });
  });

  // Open the matching question when linked directly, e.g. about.html#faq-licensing
  const target = location.hash && document.querySelector(`.faq details${CSS.escape(location.hash)}`);
  if (target) { target.open = true; target.classList.add("is-open"); }
})();

// ---------- Song page: song.html?s=<slug> ----------
// Data comes from data/songs/<slug>.json, compiled at build time by ChordSheetJS (scripts/build.mjs):
// sheet[lang] = [{ type, lines: [ {label} | [[chord, lyric], ...] ] }], keys[targetKey][chord] = new chord.
(() => {
  const root = document.getElementById("song");
  if (!root) return;
  const lang = document.documentElement.lang === "rw" ? "rw" : "en";
  const L = lang === "rw"
    ? { notFound: "Indirimbo ntiyabonetse", notFoundBody: "Ntitwabashije kubona iyo ndirimbo. Reba urutonde rwose ku rupapuro rw'Indirimbo.", offline: "Ntitwabashije gufungura iyi ndirimbo. Reba interineti yawe hanyuma wongere ugerageze.", soon: "Amagambo n'akorode by'iyi ndirimbo biraza vuba.", artwork: "ifoto ya alubumu", original: "umwimerere" }
    : { notFound: "Song not found", notFoundBody: "We couldn't find that song. Browse the full list on the Resources page.", offline: "We couldn't load this song. Check your connection and try again.", soon: "Lyrics and chord charts for this song are coming soon.", artwork: "artwork", original: "original" };
  const base = document.body.dataset.root || "";
  const slug = new URLSearchParams(location.search).get("s") || "";
  const title = document.getElementById("songTitle");
  const box = document.getElementById("lyrics");

  // Keep the song when switching language.
  if (slug) document.querySelectorAll(".lang-switch a").forEach(a => { a.href = a.getAttribute("href").split("?")[0] + location.search; });

  if (!/^[a-z0-9-]+$/.test(slug)) { title.textContent = L.notFound; box.textContent = L.notFoundBody; return; }

  fetch(`${base}data/songs/${slug}.json`)
    .then(r => { if (r.status === 404) throw new Error("404"); if (!r.ok) throw new Error("net"); return r.json(); })
    .then(show)
    .catch(err => {
      title.textContent = L.notFound;
      box.textContent = err.message === "404" ? L.notFoundBody : L.offline;
    });

  function show(song) {
    const name = song.title[lang];
    const release = song.release && song.release[lang];
    document.title = `${name} | Light of Christ Group`;
    title.textContent = name;
    if (release) {
      const rule = document.createElement("span"); rule.className = "rule"; rule.setAttribute("aria-hidden", "true");
      const em = document.createElement("em"); em.textContent = release;
      title.append(rule, " ", em);
    }
    const cover = document.getElementById("songCover");
    if (song.cover) { cover.src = base + song.cover; cover.alt = `${release || name}: ${L.artwork}`; }
    else cover.hidden = true;
    document.getElementById("songCredit").textContent = song.credit[lang] || "";

    const sheet = song.sheet[lang];
    const chordsBtn = document.getElementById("showChords");
    const lyricsBtn = document.getElementById("showLyrics");
    const keyPick = document.getElementById("keyPick");
    const keySelect = document.getElementById("keySelect");
    const hasChords = !!song.keys;
    if (!hasChords) chordsBtn.hidden = true;
    else {
      for (const k of Object.keys(song.keys)) {
        const o = document.createElement("option");
        o.value = k; o.textContent = k === song.key ? `${k} (${L.original})` : k;
        keySelect.append(o);
      }
      keySelect.value = song.key;
      keySelect.addEventListener("change", () => render(true));
    }

    function render(withChords) {
      lyricsBtn.setAttribute("aria-pressed", String(!withChords));
      chordsBtn.setAttribute("aria-pressed", String(withChords));
      keyPick.hidden = !withChords;
      box.classList.toggle("with-chords", withChords);
      box.replaceChildren();
      if (!sheet) { box.textContent = L.soon; return; }
      const map = withChords ? song.keys[keySelect.value] : null;
      for (const para of sheet) {
        const p = document.createElement("div");
        p.className = "para" + (para.type ? ` para-${para.type}` : "");
        for (const line of para.lines) {
          const row = document.createElement("div");
          if (line.label) { row.className = "line-label"; row.textContent = line.label; p.append(row); continue; }
          row.className = "line";
          // Lines without any chord stay plain text, so no empty chord row is reserved above them.
          if (!withChords || !line.some(([chord]) => chord)) row.textContent = line.map(([, lyric]) => lyric).join("");
          else for (const [chord, lyric] of line) {
            const pair = document.createElement("span"); pair.className = "pair";
            const c = document.createElement("span"); c.className = "chord"; c.textContent = chord ? map[chord] || chord : "";
            // Only the first word sits under the chord; the rest is plain text so long lines can wrap.
            const m = (lyric || "").match(/^(\s*\S+\s?)([\s\S]*)$/) || ["", lyric || "", ""];
            const l = document.createElement("span"); l.className = "lyric"; l.textContent = m[1] || "\u00a0";
            pair.append(c, l); row.append(pair);
            if (m[2]) row.append(m[2]);
          }
          p.append(row);
        }
        box.append(p);
      }
    }
    lyricsBtn.addEventListener("click", () => render(false));
    chordsBtn.addEventListener("click", () => render(true));
    document.getElementById("printSong").addEventListener("click", () => window.print());
    render(false);
  }
})();
