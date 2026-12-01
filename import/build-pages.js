/* Fill the generated parts of the two reference pages from ../data.js and
   ../answers.js:

   - ../drivers.html       quick facts, drivers-by-mode table, and the full
                           driver table (search/filter/sort is drivers.js)
   - ../past-answers.html  every daily answer before today, from puzzle
                           #ARCHIVE_FIRST on. This is a snapshot for crawlers
                           and no-JS visitors; past-answers.js re-renders it in
                           the browser from answers.js, so the page stays
                           current between builds. Today's answers are never
                           included.

   Only the regions between <!-- build:NAME --> and <!-- /build:NAME --> are
   rewritten; everything else in those pages is hand-written. merge-nascar.js
   and build-calendar.js run this after writing data.js / answers.js.

   Usage: node build-pages.js
*/

import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dir = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dir, "..");

const EPOCH_UTC = Date.UTC(2026, 6, 5); // puzzle #1 — must match game.js and past-answers.js
const DAY_MS = 86400000;
// First archived puzzle: 2026-11-14, the first day of the NASCAR-only modes.
// Must match FIRST in past-answers.js.
export const ARCHIVE_FIRST = 133;

const esc = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// Row id for a driver (drivers.html#d-richard-petty). Must match slug() in past-answers.js.
const slug = (name) =>
  "d-" + name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const decadeOf = (y) => Math.floor(y / 10) * 10;
const fmtDate = (iso) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const list = (names) =>
  names.length <= 2 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

/* Replace the content between the markers, keeping the opening marker's indent. */
function fill(html, name, body, file) {
  const re = new RegExp(`^([ \\t]*)<!-- build:${name} -->[\\s\\S]*?<!-- /build:${name} -->`, "m");
  if (!re.test(html)) throw new Error(`${file}: missing <!-- build:${name} --> … <!-- /build:${name} --> markers`);
  return html.replace(re, (_, ws) => `${ws}<!-- build:${name} -->\n${body}\n${ws}<!-- /build:${name} -->`);
}

function rewrite(file, regions) {
  const path = join(ROOT, file);
  const raw = readFileSync(path, "utf8");
  const crlf = raw.includes("\r\n");
  let html = raw.replace(/\r\n/g, "\n");
  for (const [name, body] of Object.entries(regions)) html = fill(html, name, body, file);
  writeFileSync(path, crlf ? html.replace(/\n/g, "\r\n") : html);
}

function driversPage(DRIVERS, GENRES) {
  const I = "    "; // indent inside <main>
  const byWins = (a, b) => b.wins - a.wins || a.name.localeCompare(b.name);
  const champs = DRIVERS.filter((d) => d.titles > 0);
  const active = DRIVERS.filter((d) => d.status === "Active");
  const topWins = DRIVERS.slice().sort(byWins).slice(0, 5);
  const maxTitles = Math.max(...DRIVERS.map((d) => d.titles));
  const topTitles = DRIVERS.filter((d) => d.titles === maxTitles).map((d) => d.name).sort();
  const pre1970 = DRIVERS.filter((d) => d.debut < 1970);

  const facts = [
    `${I}<ul class="facts">`,
    `${I}  <li><strong>${DRIVERS.length}</strong> drivers in all, <strong>${active.length}</strong> of them currently active.</li>`,
    `${I}  <li><strong>${champs.length}</strong> Cup Series champions, with <strong>${champs.reduce((s, d) => s + d.titles, 0)}</strong> titles between them.</li>`,
    `${I}  <li>Most titles: ${esc(list(topTitles))}, with ${maxTitles} each.</li>`,
    `${I}  <li>Most career Cup wins: ${topWins.map((d) => `${esc(d.name)} (${d.wins})`).join(", ")}.</li>`,
    `${I}  <li><strong>${pre1970.length}</strong> drivers debuted before 1970 and raced full-time into the '70s. They appear in Ultimate only.</li>`,
    `${I}</ul>`,
  ].join("\n");

  const modeRows = GENRES.map((g) => {
    const pool = g.decades ? DRIVERS.filter((d) => g.decades.includes(decadeOf(d.debut))) : DRIVERS;
    const best = pool.slice().sort(byWins)[0];
    return `${I}      <tr><th scope="row">${esc(g.label)}</th><td class="num">${pool.length}</td>` +
      `<td class="num">${pool.filter((d) => d.status === "Active").length}</td>` +
      `<td class="num">${pool.filter((d) => d.titles > 0).length}</td>` +
      `<td>${best ? `${esc(best.name)} (${best.wins})` : "—"}</td></tr>`;
  });
  const modes = [
    `${I}<div class="table-scroll">`,
    `${I}  <table class="data-table">`,
    `${I}    <thead><tr><th scope="col">Mode</th><th scope="col" class="num">Drivers</th><th scope="col" class="num">Active</th><th scope="col" class="num">Champions</th><th scope="col">Most wins</th></tr></thead>`,
    `${I}    <tbody>`,
    ...modeRows,
    `${I}    </tbody>`,
    `${I}  </table>`,
    `${I}</div>`,
  ].join("\n");

  const rows = DRIVERS.slice().sort((a, b) => a.name.localeCompare(b.name)).map((d) =>
    `${I}      <tr id="${slug(d.name)}" data-decade="${d.debut < 1970 ? "pre" : decadeOf(d.debut)}">` +
    `<td>${esc(d.name)}</td><td>${esc(d.team)}</td><td class="num">${d.titles}</td>` +
    `<td class="num">${d.wins}</td><td>${d.status}</td><td class="num">${d.debut}</td></tr>`
  ).join("\n");

  rewrite("drivers.html", { facts, modes, rows });
  return DRIVERS.length;
}

function pastAnswersPage(ANSWERS, GENRES) {
  const I = "      ";
  const now = new Date();
  const today = Math.floor((Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - EPOCH_UTC) / DAY_MS) + 1;
  const days = [];
  for (let n = today - 1; n >= ARCHIVE_FIRST; n--) if (ANSWERS[n]) days.push(n);

  const head = GENRES.map((g) => `<th scope="col" data-mode="${esc(g.id)}">${esc(g.label)}</th>`).join("");
  const rows = days.map((n) =>
    `${I}    <tr><th scope="row">#${n}<span class="sub">${fmtDate(ANSWERS[n].date)}</span></th>` +
    GENRES.map((g) => {
      const name = ANSWERS[n][g.id];
      return name ? `<td><a href="drivers.html#${slug(name)}">${esc(name)}</a></td>` : "<td>—</td>";
    }).join("") + "</tr>"
  );
  const table = [
    `${I}<table class="data-table answers-table" id="answers-table">`,
    `${I}  <thead><tr><th scope="col">Puzzle</th>${head}</tr></thead>`,
    `${I}  <tbody id="answers-body">`,
    ...rows,
    `${I}  </tbody>`,
    `${I}</table>`,
  ].join("\n");

  rewrite("past-answers.html", { table });
  return days.length;
}

export function buildPages() {
  const { DRIVERS, GENRES } = Function(`${readFileSync(join(ROOT, "data.js"), "utf8")}\n;return { DRIVERS, GENRES };`)();
  const ANSWERS = Function(`${readFileSync(join(ROOT, "answers.js"), "utf8")}\n;return ANSWERS;`)();
  const nDrivers = driversPage(DRIVERS, GENRES);
  const nDays = pastAnswersPage(ANSWERS, GENRES);
  console.log(`pages: drivers.html (${nDrivers} drivers), past-answers.html (${nDays} past days)`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) buildPages();
