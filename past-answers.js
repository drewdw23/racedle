/* ============================================================
   RACEDLE — Past answers page.
   past-answers.html ships a snapshot of the table (written by
   import/build-pages.js). This re-renders it from answers.js so
   days that ended after the last build appear too. Only puzzles
   before today (UTC) are ever shown.
   ============================================================ */
(function () {
  const EPOCH_UTC = Date.UTC(2026, 6, 5); // puzzle #1 — must match game.js
  const FIRST = 133; // first archived puzzle — must match ARCHIVE_FIRST in import/build-pages.js

  const body = document.getElementById("answers-body");
  const modes = Array.from(document.querySelectorAll("#answers-table thead th[data-mode]")).map(
    (th) => th.dataset.mode
  );
  if (!body || !modes.length || typeof ANSWERS === "undefined") return;

  const esc = (s) =>
    String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  // Must match slug() in import/build-pages.js (the row ids on drivers.html).
  const slug = (name) =>
    "d-" + name.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const fmtDate = (iso) =>
    new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

  const now = new Date();
  const today = Math.floor((Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - EPOCH_UTC) / 86400000) + 1;

  const rows = [];
  for (let n = today - 1; n >= FIRST; n--) {
    const day = ANSWERS[n];
    if (!day) continue;
    const cells = modes.map((m) =>
      day[m] ? `<td><a href="drivers.html#${slug(day[m])}">${esc(day[m])}</a></td>` : "<td>—</td>"
    );
    rows.push(`<tr><th scope="row">#${n}<span class="sub">${fmtDate(day.date)}</span></th>${cells.join("")}</tr>`);
  }
  body.innerHTML = rows.join("");
})();
