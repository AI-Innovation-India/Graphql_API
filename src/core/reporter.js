/**
 * HTML Report Generator
 * Builds a self-contained, detailed HTML report from test results.
 */

const fs   = require("fs");
const path = require("path");

function buildReport({ results, env, startTime, endTime, schemaOps }) {
    const duration  = ((endTime - startTime) / 1000).toFixed(1);
    const timestamp = new Date(startTime).toLocaleString();
    const total     = results.length;
    const passed    = results.filter(r => r.passed).length;
    const failed    = total - passed;

    // Group by operation
    const groups = {};
    for (const r of results) {
        const key = r.operation || "Unknown";
        if (!groups[key]) groups[key] = [];
        groups[key].push(r);
    }

    const groupsHtml = Object.entries(groups).map(([op, cases]) => {
        const opPassed = cases.filter(c => c.passed).length;
        const opFailed = cases.length - opPassed;
        const opClass  = opFailed > 0 ? "op-has-failures" : "op-all-passed";

        const casesHtml = cases.map(c => {
            const statusClass = c.passed ? "case-pass" : "case-fail";
            const icon        = c.passed ? "✓" : "✗";

            const errorsHtml = !c.passed && c.errors?.length
                ? `<div class="failure-block">
                    ${c.errors.map(e => `
                        <div class="failure-row">
                          <span class="fail-label">REASON</span>
                          <span class="fail-msg">${escHtml(e)}</span>
                        </div>`).join("")}
                   </div>`
                : "";

            const tenantBadge = c.tenant
                ? `<span class="tenant-badge">${escHtml(c.tenant)}</span>`
                : "";

            const groupBadge = c.group
                ? `<span class="group-badge">${escHtml(c.group)}</span>`
                : "";

            return `
            <div class="case ${statusClass}" data-status="${c.passed ? "pass" : "fail"}">
              <div class="case-header">
                <span class="case-icon">${icon}</span>
                <span class="case-name">${escHtml(c.name)}</span>
                <div class="case-meta">
                  ${groupBadge}
                  ${tenantBadge}
                  <span class="case-time">${c.responseTime ?? "—"}ms</span>
                </div>
              </div>
              ${errorsHtml}
            </div>`;
        }).join("");

        return `
        <div class="op-block ${opClass}">
          <div class="op-header" onclick="toggleOp(this)">
            <span class="op-toggle">▼</span>
            <span class="op-name">${escHtml(op)}</span>
            <div class="op-stats">
              <span class="badge badge-pass">${opPassed} passed</span>
              ${opFailed > 0 ? `<span class="badge badge-fail">${opFailed} failed</span>` : ""}
              <span class="badge badge-total">${cases.length} total</span>
            </div>
          </div>
          <div class="op-cases">${casesHtml}</div>
        </div>`;
    }).join("");

    const schemaInfo = schemaOps?.length
        ? `<div class="schema-info">Schema: ${schemaOps.length} operations discovered</div>`
        : "";

    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>TracKing API Test Report — ${env.toUpperCase()}</title>
<style>
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
         background: #f0f2f5; color: #1a1a2e; min-height: 100vh; }

  /* ── Header ── */
  .header { background: linear-gradient(135deg, #1a1a2e 0%, #16213e 60%, #0f3460 100%);
             color: #fff; padding: 28px 40px; }
  .header h1 { font-size: 1.7rem; font-weight: 700; letter-spacing: -0.5px; }
  .header-meta { display: flex; gap: 24px; margin-top: 8px; font-size: 0.82rem;
                 color: rgba(255,255,255,0.7); flex-wrap: wrap; }
  .header-meta span { display: flex; align-items: center; gap: 5px; }
  .env-pill { background: rgba(255,255,255,0.15); border-radius: 20px;
              padding: 3px 12px; font-weight: 600; font-size: 0.8rem;
              letter-spacing: 0.5px; color: #fff; }

  /* ── Summary ── */
  .summary { display: flex; gap: 0; margin: 24px 40px 0;
             border-radius: 12px; overflow: hidden; box-shadow: 0 2px 12px rgba(0,0,0,0.1); }
  .summary-card { flex: 1; padding: 20px 24px; display: flex; flex-direction: column;
                  align-items: center; justify-content: center; }
  .summary-card.s-total  { background: #fff; }
  .summary-card.s-pass   { background: #f0fff4; }
  .summary-card.s-fail   { background: #fff5f5; }
  .summary-card .count { font-size: 2.4rem; font-weight: 800; line-height: 1; }
  .summary-card .label { font-size: 0.78rem; font-weight: 600; letter-spacing: 0.8px;
                          text-transform: uppercase; margin-top: 4px; opacity: 0.7; }
  .s-total .count { color: #1a1a2e; }
  .s-pass  .count { color: #22863a; }
  .s-fail  .count { color: #d73a49; }

  /* ── Progress bar ── */
  .progress-bar { margin: 16px 40px 0; height: 8px; background: #e2e8f0;
                  border-radius: 4px; overflow: hidden; }
  .progress-fill { height: 100%; background: linear-gradient(90deg, #22863a, #34d058);
                   border-radius: 4px; transition: width 0.6s ease; }
  ${failed > 0 ? `.progress-fill { background: linear-gradient(90deg, #22863a ${Math.round(passed/total*100)}%, #d73a49 ${Math.round(passed/total*100)}%); }` : ""}

  /* ── Controls ── */
  .controls { display: flex; gap: 10px; align-items: center; padding: 20px 40px 0; flex-wrap: wrap; }
  .filter-btn { padding: 7px 18px; border-radius: 20px; border: 2px solid #e2e8f0;
                background: #fff; cursor: pointer; font-size: 0.83rem; font-weight: 600;
                transition: all 0.15s; color: #555; }
  .filter-btn:hover, .filter-btn.active { border-color: #0f3460; color: #0f3460; background: #eef2ff; }
  .filter-btn.active-fail { border-color: #d73a49; color: #d73a49; background: #fff5f5; }
  .search-box { padding: 7px 14px; border-radius: 20px; border: 2px solid #e2e8f0;
                font-size: 0.83rem; outline: none; min-width: 220px; }
  .search-box:focus { border-color: #0f3460; }

  /* ── Operations ── */
  .results { padding: 20px 40px 40px; display: flex; flex-direction: column; gap: 12px; }
  .op-block { background: #fff; border-radius: 12px; overflow: hidden;
              box-shadow: 0 1px 6px rgba(0,0,0,0.07); border-left: 4px solid #e2e8f0; }
  .op-has-failures { border-left-color: #d73a49; }
  .op-all-passed   { border-left-color: #22863a; }
  .op-header { display: flex; align-items: center; gap: 12px; padding: 14px 18px;
               cursor: pointer; user-select: none; background: #fafafa;
               border-bottom: 1px solid #f0f0f0; }
  .op-header:hover { background: #f5f5f5; }
  .op-toggle { font-size: 0.75rem; color: #888; transition: transform 0.2s; }
  .op-toggle.collapsed { transform: rotate(-90deg); }
  .op-name { font-weight: 700; font-size: 0.95rem; flex: 1; color: #1a1a2e; font-family: monospace; }
  .op-stats { display: flex; gap: 6px; }

  /* ── Badges ── */
  .badge { padding: 3px 10px; border-radius: 12px; font-size: 0.72rem; font-weight: 700; }
  .badge-pass  { background: #dcffe4; color: #1a7f37; }
  .badge-fail  { background: #ffebe9; color: #d1242f; }
  .badge-total { background: #f0f0f0; color: #555; }

  /* ── Cases ── */
  .op-cases { padding: 0; }
  .case { padding: 11px 18px 11px 30px; border-bottom: 1px solid #f5f5f5;
          transition: background 0.1s; }
  .case:last-child { border-bottom: none; }
  .case-header { display: flex; align-items: center; gap: 10px; }
  .case-icon { width: 20px; height: 20px; border-radius: 50%; display: flex;
               align-items: center; justify-content: center; font-size: 0.7rem;
               font-weight: 800; flex-shrink: 0; }
  .case-pass .case-icon { background: #dcffe4; color: #1a7f37; }
  .case-fail .case-icon { background: #ffebe9; color: #d1242f; }
  .case-name { flex: 1; font-size: 0.855rem; color: #24292e; }
  .case-fail .case-name { font-weight: 600; }
  .case-meta { display: flex; align-items: center; gap: 8px; }
  .case-time { font-size: 0.75rem; color: #888; white-space: nowrap; }
  .tenant-badge { font-size: 0.7rem; background: #e8f4fd; color: #0969da;
                  padding: 2px 8px; border-radius: 10px; font-weight: 600; white-space: nowrap; }
  .group-badge  { font-size: 0.7rem; background: #f0f0f0; color: #555;
                  padding: 2px 8px; border-radius: 10px; font-weight: 500; white-space: nowrap; }

  /* ── Failure detail ── */
  .failure-block { margin-top: 8px; margin-left: 30px; background: #fff8f8;
                   border: 1px solid #ffcdd2; border-radius: 8px; overflow: hidden; }
  .failure-row { display: flex; gap: 12px; padding: 8px 14px;
                 border-bottom: 1px solid #ffe4e4; align-items: flex-start; }
  .failure-row:last-child { border-bottom: none; }
  .fail-label { font-size: 0.68rem; font-weight: 800; color: #d73a49; letter-spacing: 0.5px;
                text-transform: uppercase; white-space: nowrap; margin-top: 2px; min-width: 60px; }
  .fail-msg { font-size: 0.82rem; color: #3d1515; font-family: 'Consolas', monospace;
              white-space: pre-wrap; word-break: break-word; line-height: 1.5; }

  /* ── Footer ── */
  .footer { text-align: center; padding: 24px; font-size: 0.78rem; color: #aaa; }

  /* ── Hide/show logic ── */
  .op-block[data-hidden="true"] { display: none; }
  .case[data-hidden="true"]     { display: none; }
  .op-cases.collapsed           { display: none; }
</style>
</head>
<body>

<div class="header">
  <h1>TracKing — GraphQL API Test Report</h1>
  <div class="header-meta">
    <span><span class="env-pill">${env.toUpperCase()}</span></span>
    <span>🕐 ${timestamp}</span>
    <span>⏱ ${duration}s total</span>
    ${schemaInfo ? `<span>📋 ${schemaOps?.length || 0} schema operations</span>` : ""}
  </div>
</div>

<div class="summary">
  <div class="summary-card s-total">
    <div class="count">${total}</div>
    <div class="label">Total Tests</div>
  </div>
  <div class="summary-card s-pass">
    <div class="count">${passed}</div>
    <div class="label">Passed</div>
  </div>
  <div class="summary-card s-fail">
    <div class="count">${failed}</div>
    <div class="label">Failed</div>
  </div>
</div>

<div class="progress-bar">
  <div class="progress-fill" style="width:${total > 0 ? Math.round(passed/total*100) : 0}%"></div>
</div>

<div class="controls">
  <button class="filter-btn active" onclick="setFilter('all', this)">All (${total})</button>
  <button class="filter-btn" onclick="setFilter('pass', this)">✓ Passed (${passed})</button>
  <button class="filter-btn" onclick="setFilter('fail', this)">✗ Failed (${failed})</button>
  <input class="search-box" type="text" placeholder="Search test name..." oninput="searchTests(this.value)"/>
</div>

<div class="results" id="results">
  ${groupsHtml}
</div>

<div class="footer">
  Generated by TracKing GraphQL Test Automation · ${timestamp}
</div>

<script>
  let currentFilter = 'all';

  function setFilter(filter, btn) {
    currentFilter = filter;
    document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active','active-fail'));
    btn.classList.add(filter === 'fail' ? 'active-fail' : 'active');
    applyFilters();
  }

  function searchTests(q) {
    applyFilters(q.toLowerCase());
  }

  function applyFilters(search = '') {
    document.querySelectorAll('.op-block').forEach(op => {
      let anyVisible = false;
      op.querySelectorAll('.case').forEach(c => {
        const status  = c.dataset.status;
        const name    = c.querySelector('.case-name')?.textContent.toLowerCase() || '';
        const matchF  = currentFilter === 'all' || status === currentFilter;
        const matchS  = !search || name.includes(search);
        const show    = matchF && matchS;
        c.dataset.hidden = !show;
        if (show) anyVisible = true;
      });
      op.dataset.hidden = !anyVisible;
    });
  }

  function toggleOp(header) {
    const cases  = header.nextElementSibling;
    const toggle = header.querySelector('.op-toggle');
    const isOpen = !cases.classList.contains('collapsed');
    cases.classList.toggle('collapsed', isOpen);
    toggle.classList.toggle('collapsed', isOpen);
  }

  // Expand failed ops by default, collapse passed ones
  document.querySelectorAll('.op-block').forEach(op => {
    if (op.classList.contains('op-all-passed')) {
      const cases  = op.querySelector('.op-cases');
      const toggle = op.querySelector('.op-toggle');
      if (cases && toggle) {
        cases.classList.add('collapsed');
        toggle.classList.add('collapsed');
      }
    }
  });
</script>
</body>
</html>`;
}

function escHtml(str) {
    return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function saveReport(html, outputDir) {
    if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });
    const filename = `report-${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}.html`;
    const latest   = path.join(outputDir, "latest.html");
    const dated    = path.join(outputDir, filename);
    fs.writeFileSync(dated,  html);
    fs.writeFileSync(latest, html);
    return { dated, latest };
}

module.exports = { buildReport, saveReport };
