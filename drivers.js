/* ============================================================
   RACEDLE — Drivers page: search, filters and column sorting.
   The table rows are already in drivers.html (written by
   import/build-pages.js from data.js), so the page works and is
   readable without this script; it only adds the tools.
   ============================================================ */
(function () {
  const table = document.getElementById("drivers-table");
  if (!table) return;

  const tbody = table.tBodies[0];
  const rows = Array.from(tbody.rows); // original (alphabetical) order
  const heads = Array.from(table.tHead.rows[0].cells);
  const search = document.getElementById("driver-search");
  const mode = document.getElementById("driver-mode");
  const status = document.getElementById("driver-status");
  const count = document.getElementById("driver-count");
  const empty = document.getElementById("driver-empty");
  document.getElementById("driver-tools").hidden = false;

  const norm = (s) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").trim();
  const haystack = rows.map((r) => norm(`${r.cells[0].textContent} ${r.cells[1].textContent}`));

  function applyFilters() {
    const q = norm(search.value);
    let shown = 0;
    rows.forEach((r, i) => {
      const ok =
        (!q || haystack[i].includes(q)) &&
        (!mode.value || r.dataset.decade === mode.value) &&
        (!status.value || r.cells[4].textContent === status.value);
      r.hidden = !ok;
      if (ok) shown++;
    });
    count.textContent = shown === rows.length ? `${rows.length} drivers` : `${shown} of ${rows.length} drivers`;
    empty.hidden = shown > 0;
  }

  // Sorting: text columns start A→Z, number columns start highest-first.
  let sortCol = 0;
  let sortDir = 1;
  function sortRows() {
    const num = heads[sortCol].dataset.type === "num";
    const key = (r) => (num ? Number(r.cells[sortCol].textContent) : norm(r.cells[sortCol].textContent));
    const byName = (a, b) => norm(a.cells[0].textContent).localeCompare(norm(b.cells[0].textContent));
    const sorted = rows.slice().sort((a, b) => {
      const ka = key(a);
      const kb = key(b);
      return (num ? ka - kb : ka.localeCompare(kb)) * sortDir || byName(a, b);
    });
    tbody.append(...sorted);
    heads.forEach((th, i) =>
      th.setAttribute("aria-sort", i === sortCol ? (sortDir === 1 ? "ascending" : "descending") : "none")
    );
  }

  heads.forEach((th, col) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "sort-btn";
    btn.textContent = th.textContent;
    th.textContent = "";
    th.appendChild(btn);
    btn.addEventListener("click", () => {
      if (sortCol === col) sortDir = -sortDir;
      else {
        sortCol = col;
        sortDir = th.dataset.type === "num" ? -1 : 1;
      }
      sortRows();
    });
  });

  search.addEventListener("input", applyFilters);
  mode.addEventListener("change", applyFilters);
  status.addEventListener("change", applyFilters);
  sortRows();
  applyFilters();
})();
