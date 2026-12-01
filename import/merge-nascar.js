/* Merge the generated NASCAR Cup set (output/drivers.generated.json from
   `node run.js`) into ../data.js, replacing the DRIVERS list.

   The build is self-contained — nothing is carried over from the existing
   data.js. Wikipedia's season pages only cover 1970+ cleanly, so two small
   hardcoded tables fill what those pages can't:
   - LEGENDS: the 36 drivers who debuted before 1970. Their career Cup wins
     and real debut year (counting from 1970 would cut Petty to 99 wins and
     a 1970 debut). Values come from per-race Cup records.
   - TEAM_FALLBACK: older privateers with no team in their own article or the
     season "Teams and drivers" table. Used only when the build found none.
   - TEAM_ALIASES: one spelling per team, so the Team clue matches drivers of
     the same team (it compares names exactly).

   Usage: node merge-nascar.js   (then review `git diff ../data.js`)
*/

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { buildPages } from "./build-pages.js";

const __dir = dirname(fileURLToPath(import.meta.url));
const DATA_JS = join(__dir, "..", "data.js");
const strip = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[.'\-]/g, " ").replace(/\s+/g, " ").trim();

/* Pre-1970 debutants: [career Cup wins, Cup debut year]. These drivers are
   all long retired, so the values are final. */
const LEGENDS = {
  "Richard Petty": [200, 1958],
  "David Pearson": [105, 1960],
  "Bobby Allison": [85, 1961],
  "Cale Yarborough": [83, 1957],
  "Bobby Isaac": [37, 1961],
  "Benny Parsons": [21, 1964],
  "Buddy Baker": [19, 1959],
  "Donnie Allison": [10, 1966],
  "Dave Marcis": [5, 1968],
  "Elmo Langley": [2, 1954],
  "James Hylton": [2, 1964],
  "Dick Brooks": [1, 1969],
  "Lennie Pond": [1, 1969],
  "Wendell Scott": [1, 1961],
  "Ben Arnold": [0, 1968],
  "Bill Champion": [0, 1951],
  "Bill Seifert": [0, 1966],
  "Bill Shirey": [0, 1969],
  "Bob Burcham": [0, 1968],
  "Bobby Wawak": [0, 1965],
  "Buddy Arrington": [0, 1964],
  "Cecil Gordon": [0, 1968],
  "Coo Coo Marlin": [0, 1966],
  "Earl Brooks": [0, 1962],
  "Ed Negre": [0, 1955],
  "Frank Warren": [0, 1963],
  "Friday Hassler": [0, 1960],
  "Henley Gray": [0, 1964],
  "J.D. McDuffie": [0, 1963],
  "Jabe Thomas": [0, 1965],
  "Joe Ruttman": [0, 1963],
  "John Sears": [0, 1964],
  "Neil Castles": [0, 1957],
  "Richard Childress": [0, 1969],
  "Tommy Gale": [0, 1968],
  "Walter Ballard": [0, 1966],
};

/* Last team for privateers whose article has no Cup results table and whose
   season entry tables list no team. */
const TEAM_FALLBACK = {
  "Ben Arnold": "Arnold Racing",
  "Bill Champion": "Champion Racing",
  "Bill Seifert": "Oswald Racing",
  "Carl Adams": "Adams Racing",
  "Charlie Roberts": "Roberts Racing",
  "Friday Hassler": "Friday Hassler",
  "John Sears": "Sears Racing",
  "Larry Smith": "Harley Smith",
  "Neil Castles": "Neil Castles",
  "Raymond Williams": "Bobby Reeves",
  "Richie Panch": "Puro Racing",
  "Ron Keselowski": "Lubinski Racing",
  "Vic Parsons": "Strong Racing",
};

/* Same team, different spelling across driver articles (or the owner's name
   in one place and the team name in another). Canonical name on the right. */
const TEAM_ALIASES = {
  "Go FAS Racing": "Go Fas Racing",
  "Frank Warren": "Warren Racing",          // Frank Warren's own team
  "Don Robertson": "Robertson Racing",      // Don Robertson's team (Jabe Thomas, Terry Bivins)
  "NASCAR operations of Team Penske": "Team Penske",
};

/* Current teams that must come out exactly like this (catches a regression
   back to article titles such as "NASCAR operations of Team Penske"). */
const TEAM_ANCHORS = [
  ["Joey Logano", "Team Penske"], ["Ryan Blaney", "Team Penske"], ["Denny Hamlin", "Joe Gibbs Racing"],
  ["Kyle Larson", "Hendrick Motorsports"], ["Kyle Busch", "Richard Childress Racing"],
];

/* Cup champions since 1970 — all must survive the full-time filter and carry
   >= 1 career title. */
const CHAMPIONS_1970_PLUS = [
  "Bobby Isaac", "Richard Petty", "Benny Parsons", "Cale Yarborough", "Darrell Waltrip",
  "Terry Labonte", "Bobby Allison", "Dale Earnhardt", "Rusty Wallace", "Alan Kulwicki",
  "Jeff Gordon", "Dale Jarrett", "Bobby Labonte", "Tony Stewart", "Matt Kenseth",
  "Kurt Busch", "Kevin Harvick", "Jimmie Johnson", "Brad Keselowski", "Kyle Busch",
  "Martin Truex Jr.", "Joey Logano", "Chase Elliott", "Kyle Larson", "Ryan Blaney",
];

/* Rock-solid (titles, career wins, debut) anchors. */
const ANCHORS = [
  ["Richard Petty", 7, 200, 1958], ["David Pearson", 3, 105, 1960], ["Cale Yarborough", 3, 83, 1957],
  ["Jeff Gordon", 4, 93, 1992], ["Jimmie Johnson", 7, 83, 2001], ["Dale Earnhardt", 7, 76, 1975],
];

function fail(m) {
  process.stderr.write(`GOLDEN TEST FAILED: ${m}\n`);
  process.exit(1);
}

const gen = JSON.parse(readFileSync(join(__dir, "output", "drivers.generated.json"), "utf8"))
  .filter((r) => r.series === "NASCAR Cup");
let src = readFileSync(DATA_JS, "utf8").replace(/\r\n/g, "\n");

// ---------- apply hardcoded tables ----------
const legends = new Map(Object.entries(LEGENDS).map(([n, v]) => [strip(n), v]));
const teams = new Map(Object.entries(TEAM_FALLBACK).map(([n, t]) => [strip(n), t]));
const genKeys = new Set(gen.map((r) => strip(r.name)));
for (const n of [...Object.keys(LEGENDS), ...Object.keys(TEAM_FALLBACK)]) {
  if (!genKeys.has(strip(n))) fail(`hardcoded driver not in the generated pool (renamed or dropped?): ${n}`);
}

const emit = [], dropped = [];
for (const orig of gen) {
  const key = strip(orig.name);
  const rec = { ...orig };
  const legend = legends.get(key);
  if (legend) {
    const [wins, debut] = legend;
    if (rec.wins > wins) fail(`${rec.name}: counted ${rec.wins} wins since 1970 but LEGENDS says ${wins} career`);
    rec.wins = wins;
    rec.debut = debut;
  }
  if (!rec.team && teams.has(key)) rec.team = teams.get(key);
  if (rec.team && TEAM_ALIASES[rec.team]) rec.team = TEAM_ALIASES[rec.team];
  rec._complete = Boolean(rec.team && Number.isFinite(rec.titles) && Number.isFinite(rec.wins) && rec.status && Number.isFinite(rec.debut));
  if (!rec._complete) { dropped.push(rec); continue; }
  emit.push(rec);
}

// ---------- golden tests ----------
if (emit.length < 240 || emit.length > 290) fail(`pool size ${emit.length} outside expected 240-290`);
const byStrip = new Map(emit.map((r) => [strip(r.name), r]));
for (const c of CHAMPIONS_1970_PLUS) {
  const r = byStrip.get(strip(c));
  if (!r) fail(`champion missing from pool: ${c}`);
  if (!(r.titles >= 1)) fail(`champion ${c} has ${r.titles} titles`);
}
for (const [name, t, w, d] of ANCHORS) {
  const r = byStrip.get(strip(name));
  if (!r || r.titles !== t || r.wins !== w || r.debut !== d) {
    fail(`anchor ${name}: expected ${t}t/${w}w/${d}, got ${r?.titles}t/${r?.wins}w/${r?.debut}`);
  }
}
// Career Cup wins must match Wikipedia's all-time Cup winners list (an
// independent source that counts Cup points races only — no Xfinity/Busch,
// Truck, ARCA, Duel or Clash wins). Catches standings-parse slips like a
// footnote row read as a driver's results.
{
  if (emit.some((r) => typeof r._cupWinsList !== "number")) fail("no all-time Cup winners list in the build — can't verify wins (rerun node run.js)");
  const off = emit.filter((r) => r.wins !== r._cupWinsList);
  if (off.length) {
    fail(`${off.length} driver(s) disagree with the all-time Cup winners list:\n  ` +
      off.map((r) => `${r.name}: counted ${r.wins}, list says ${r._cupWinsList}`).join("\n  ") +
      `\nIf a race just ran, the list may not be updated yet — rerun later. Otherwise fix the parser.`);
  }
}
// Team names: page text, not article titles, and one spelling per team —
// the Team clue compares names exactly, so "Go Fas"/"Go FAS" would read as
// two different teams.
{
  for (const r of emit) {
    if (/[()]|NASCAR operations|\[|\]/.test(r.team)) fail(`${r.name}: team looks like an article title or footnote: "${r.team}" (add a TEAM_ALIASES entry)`);
  }
  const spell = new Map();
  for (const r of emit) {
    const k = r.team.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (spell.has(k) && spell.get(k) !== r.team) fail(`one team, two spellings: "${spell.get(k)}" vs "${r.team}" (add a TEAM_ALIASES entry)`);
    spell.set(k, r.team);
  }
  for (const [name, team] of TEAM_ANCHORS) {
    const r = byStrip.get(strip(name));
    if (!r || r.team !== team) fail(`team anchor ${name}: expected "${team}", got "${r?.team}"`);
  }
}
if (!byStrip.has(strip("Steve Park"))) fail("Steve Park (full-time 1999-2001) missing — venue filter regression?");
for (const junk of ["Infineon Raceway", "Sonoma Raceway"]) if (byStrip.has(strip(junk))) fail(`venue leaked into pool: ${junk}`);
{
  const seen = new Map();
  for (const r of emit) { const k = strip(r.name); if (seen.has(k)) fail(`duplicate in pool: ${r.name} vs ${seen.get(k)}`); seen.set(k, r.name); }
}

// ---------- frozen answer calendar (../answers.js) ----------
// Every answer scheduled for today or later must still be in its mode's pool,
// or the game would silently fall back to a different driver that day.
// Today's answer breaking is fatal (players are mid-puzzle). Later days are
// re-picked by build-calendar.js --repair, which reads the pool from data.js
// — so data.js is written first and the merge then stops with the command.
const ANSWERS_JS = join(__dir, "..", "answers.js");
let calendarRepair = null;
if (existsSync(ANSWERS_JS)) {
  const ANSWERS = Function(`${readFileSync(ANSWERS_JS, "utf8")}\n;return ANSWERS;`)();
  const GENRES = Function(`${src}\n;return GENRES;`)();
  const EPOCH_UTC = Date.UTC(2026, 6, 5); // must match game.js
  const now = new Date();
  const today = Math.floor((Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - EPOCH_UTC) / 86400000) + 1;
  const byName = new Map(emit.map((r) => [r.name, r]));
  const broken = [];
  for (const [n, row] of Object.entries(ANSWERS)) {
    if (Number(n) < today) continue;
    for (const g of GENRES) {
      const d = byName.get(row[g.id]);
      const inPool = d && (!g.decades || g.decades.includes(Math.floor(d.debut / 10) * 10));
      if (!inPool) broken.push({ n: Number(n), text: `#${n} ${row.date} ${g.label}: "${row[g.id]}"` });
    }
  }
  const nowBroken = broken.filter((b) => b.n === today);
  if (nowBroken.length) {
    fail(`today's answer no longer fits its mode after this refresh (data.js NOT written):\n  ` +
      nowBroken.map((b) => b.text).join("\n  ") +
      `\nPlayers are already on today's puzzle — fix the data so this driver stays in the pool.`);
  }
  if (broken.length) {
    const last = Object.values(ANSWERS).at(-1).date;
    calendarRepair = `${broken.length} scheduled answer(s) no longer fit their mode after this refresh:\n  ` +
      broken.map((b) => b.text).join("\n  ") +
      `\ndata.js is written. Re-pick just those days, then review both diffs:\n  cd import && node build-calendar.js --until=${last} --repair`;
  }
  const lastN = Math.max(...Object.keys(ANSWERS).map(Number));
  if (lastN - today < 30) console.log(`NOTE: the answer calendar ends in ${lastN - today} day(s) (${ANSWERS[lastN].date}) — extend it with build-calendar.js.`);
}

// ---------- rebuild the DRIVERS list ----------
const q = (s) => JSON.stringify(s);
const row = (r) =>
  `  { name: ${q(r.name)}, series: SERIES.NASCAR, ` +
  `team: ${q(r.team)}, titles: ${r.titles}, wins: ${r.wins}, status: ${q(r.status)}, debut: ${r.debut} },`;

const today = new Date().toISOString().slice(0, 10);
const block =
  `  // ================= NASCAR CUP =================\n` +
  `  // Generated ${today} from Wikipedia (1970+): roster/status from the season points\n` +
  `  // standings (Starts >= 60% of races = full-time); team = the team each driver made the most\n` +
  `  // starts for in their final Cup season (their own article's Cup results table); wins counted\n` +
  `  // from the standings (Cup points races only, checked against the all-time Cup winners list);\n` +
  `  // titles from the champions list.\n` +
  `  // Pre-1970 debutants' career wins/debut are hardcoded in merge-nascar.js (LEGENDS).\n` +
  `  // Regenerate: cd import && node run.js && node merge-nascar.js\n` +
  emit.slice().sort((a, b) => a.name.localeCompare(b.name)).map(row).join("\n") + "\n";

const s = src.indexOf("  // ================= NASCAR CUP =================\n");
const e = s === -1 ? -1 : src.indexOf("\n];", s) + 1;
if (s === -1 || e <= s) fail("could not locate the NASCAR section / end of DRIVERS");
src = src.slice(0, s) + block + src.slice(e);

writeFileSync(DATA_JS, src);

// ---------- post-write verification ----------
const OUT = Function(`${src}\n;return DRIVERS;`)();
const dupAll = new Set();
for (const d of OUT) { const k = strip(d.name); if (dupAll.has(k)) fail(`post-merge duplicate: ${d.name}`); dupAll.add(k); }
console.log(`merged: ${OUT.length} NASCAR drivers (${legends.size} pre-1970 legends hardcoded, ${emit.filter((r) => teams.has(strip(r.name))).length} team fallbacks)`);
console.log(`dropped ${dropped.length} still-incomplete: ${dropped.map((r) => r.name).join(", ") || "(none)"}`);
buildPages(); // drivers.html / past-answers.html follow data.js
if (calendarRepair) {
  process.stderr.write(`\nCALENDAR NEEDS REPAIR: ${calendarRepair}\n`);
  process.exit(1);
}
console.log(`\nAll golden tests passed. Review with: git diff ../data.js`);
