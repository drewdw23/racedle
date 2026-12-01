# Racedle data import pipeline (NASCAR Cup)

> **Source details:** see [DATA_SOURCES.md](DATA_SOURCES.md).

Builds the game's NASCAR Cup driver list from **license-clean, reuse-friendly public data**
(Wikipedia, CC BY-SA). It deliberately does **not** use racing-reference.info: that site blocks
automated access and its Terms of Use forbid scraping and building tools on its data. Copying it
would also undermine Racedle's own legal footing (the "public facts" defense).

## Requirements

- **Node.js 18+** (uses built-in `fetch`; no npm dependencies).

## Run

```bash
cd import
node run.js           # build the pool: every Cup season 1970 → current year
node merge-nascar.js  # golden-tested merge into ../data.js
```

Run from inside `import/` so the request cache lands in `import/.cache/`.

`run.js` writes to `import/output/` (git-ignored) and **never touches `../data.js`**:

- `drivers.generated.json` — every record with provenance.
- `data.generated.js` — the same rows in `DRIVERS` syntax; rows still missing a team are
  commented out with `// TODO(review):`.
- `report.md` — rows missing a team, plus drivers gained/lost versus the current `../data.js`.

`merge-nascar.js` then applies the two hardcoded tables (pre-1970 legends' career wins/debut,
and team fallbacks for old privateers), runs the golden tests, and rewrites the `DRIVERS` list
in `../data.js`. If any test fails, nothing is written.

Requests are throttled (~1/sec per host) and cached on disk (`.cache/`), so reruns are fast and
polite. Delete `.cache/` (or run `npm run clean`) to force a fresh pull, e.g. to pick up the
latest season.

### Rate limits & resuming

If Wikipedia rate-limits a run, it **does not crash**: a per-host circuit breaker trips, the run
finishes with whatever it has, and successful fetches stay cached — **just run `node run.js`
again** later and it resumes where it left off.

## Golden tests (merge-nascar.js)

The merge refuses to write unless:

- Every Cup champion since 1970 is present with at least one title.
- Anchors match (titles / wins / debut): Petty 7/200/1958, Pearson 3/105/1960,
  Yarborough 3/83/1957, Gordon 4/93/1992, Johnson 7/83/2001, Earnhardt 7/76/1975.
- Every driver's career wins equal Wikipedia's "List of all-time NASCAR Cup Series winners"
  (Cup points races only, so no Xfinity/Busch, Truck, ARCA, Duel or Clash wins). Names the
  list spells differently go in `LIST_ALIASES` in `sources/nascar.js`. Right after a race the
  list can lag a day or two; rerun later if only that race's winner disagrees.
- Team names are page text, not article titles (no "NASCAR operations of Team Penske" or
  "(NASCAR team)"), each team is spelled one way (else add a `TEAM_ALIASES` entry), and the
  current-team anchors hold (Logano/Blaney → Team Penske, Hamlin → Joe Gibbs Racing, Larson →
  Hendrick Motorsports, Kyle Busch → Richard Childress Racing).
- Every hardcoded legend / team-fallback name is still in the generated pool.
- No legend's 1970+ win count exceeds its hardcoded career total.
- Steve Park is present, and no racetrack names leaked in.
- No duplicates, and the pool is 240–290 drivers.

## Answer calendar (build-calendar.js)

The game's daily answers come from `../answers.js`, a frozen calendar of named answers per
puzzle and mode. `build-calendar.js` creates or extends it:

```bash
node build-calendar.js --until=2027-05-01                    # extend; existing days unchanged
node build-calendar.js --until=2027-05-01 --repair           # re-pick only answers that left their pool
node build-calendar.js --until=2027-05-01 --rebuild-from=150 # regenerate #150 onward, every mode
```

- Weighting: star (a Cup title or 10+ wins) = 8, known (1–9 wins, or Active) = 3, deep cut = 1.
- Cooldown: a driver can't repeat in a mode until half that mode's pool has passed (max 90 days).
- Ultimate never repeats one of that day's decade answers.
- Today and earlier are never generated or rebuilt; missing ones are filled with the game's
  seeded pick, so publishing never changes a live answer.

If a refresh would leave **today's** answer outside its mode's pool, `merge-nascar.js` refuses
to write. If only later days break, it writes `data.js` and then stops with the `--repair`
command to run, which re-picks just those entries using the same rules. It also warns when
the calendar has under 30 days left.

## Reference pages (build-pages.js)

`build-pages.js` fills the generated parts of two site pages:

- `../drivers.html`: the quick facts, the drivers-by-mode table and the full driver table, from `../data.js`.
- `../past-answers.html`: every daily answer before today from puzzle #133 on, from `../answers.js`.
  The browser re-renders this table from `answers.js` (`../past-answers.js`), so new days
  appear without a rebuild; the built copy is what crawlers and no-JS visitors see.

Only the regions between `<!-- build:NAME -->` and `<!-- /build:NAME -->` are rewritten; the rest
of each page is hand-written. `merge-nascar.js` and `build-calendar.js` run it automatically, or
run `node build-pages.js` on its own.

## Architecture

```
import/
├── config.js            # year range + full-time rule (60% of a season's races)
├── run.js               # orchestrator: collect → emit output/
├── merge-nascar.js      # hardcoded legends + team fallbacks, golden tests, write ../data.js
├── build-calendar.js    # frozen daily-answer calendar → ../answers.js
├── build-pages.js       # driver list + past answers → ../drivers.html, ../past-answers.html
├── sources/
│   └── nascar.js        # season standings + "Teams and drivers" + champions list
├── lib/
│   ├── http.js          # throttle + retry + disk cache (built-in fetch)
│   ├── wikipedia.js     # MediaWiki API + tolerant HTML table parser
│   └── normalize.js     # status rule, data.js emitter
└── output/              # generated artifacts (git-ignored)
```
