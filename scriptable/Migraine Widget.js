// Migraine Widget for Scriptable
// The script MUST be named exactly: Migraine Widget
//
// How data gets here: in the Migraine app, tap "Update widget". That opens
// Scriptable with a small summary, which this script saves on the phone.
// Nothing goes through a server. Notes, meds and triggers are never sent.
//
// Widget setup: long-press the widget > Edit Widget
//   Script: Migraine Widget
//   When Interacting: Run Script   (opens the full-screen summary)
//   Parameter (optional, small size): a person's name to show
// Small shows one person. Medium and large show up to 3.

const FILE = 'migraine-widget.json';
const STALE_DAYS = 7;
const C = {
  bg: '#0e1014', card: '#171a21', text: '#e6e8ed', muted: '#8b92a1', accent: '#8aa4ff',
  orange: '#f5a524', empty: '#232832', unknown: '#3a4150', live: '#ff8a8a',
};
// Same 10-step pain colors as the app. Strip digits are 1-9, 'a' = 10.
const SEV = ['#5b8a72', '#6e9168', '#84985c', '#9c9b50', '#b29a47', '#c08f41', '#c97d3d', '#ce663c', '#cd4b3f', '#c52f45'];
const sevNum = (ch) => (ch === 'a' ? 10 : Number(ch));
const sevColor = (n) => SEV[Math.min(10, Math.max(1, n)) - 1];
const DAY = 86400000;

const fm = FileManager.local();
const path = fm.joinPath(fm.documentsDirectory(), FILE);

// ---------- data ----------
function loadData() {
  try { return fm.fileExists(path) ? JSON.parse(fm.readString(path)) : null; } catch (e) { return null; }
}
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const daysBetween = (a, b) => Math.round((startOfDay(b) - startOfDay(a)) / DAY);

function personView(p, syncedAt) {
  const now = new Date();
  const since = p.ongoing ? 0 : p.lastEnd ? daysBetween(new Date(p.lastEnd), now) : null;
  // The strip was captured at sync time. Slide it forward; days since then are unknown ('?').
  const gap = Math.max(0, Math.min(35, daysBetween(new Date(syncedAt), now)));
  const heat = (p.heat || '').padStart(35, '0').slice(gap) + '?'.repeat(gap);
  return { ...p, since, heat };
}

function syncStatus(data) {
  const at = new Date(data.at);
  const due = new Date(at.getTime() + STALE_DAYS * DAY);
  const ageDays = Math.floor((Date.now() - at) / DAY);
  const lateDays = Math.floor((Date.now() - due) / DAY);
  return { at, due, ageDays, overdue: Date.now() > due, lateDays: Math.max(0, lateDays) };
}

const fmtDay = (d) => d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const fmtAgo = (days) => (days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days}d ago`);

// ---------- drawing ----------
function strip(heat, cell, gap) {
  const cols = 7, rows = 5;
  const dc = new DrawContext();
  dc.size = new Size(cols * cell + (cols - 1) * gap, rows * cell + (rows - 1) * gap);
  dc.opaque = false;
  dc.respectScreenScale = true;
  for (let i = 0; i < 35; i++) {
    const ch = heat[i];
    const x = (i % cols) * (cell + gap), y = Math.floor(i / cols) * (cell + gap);
    const p = new Path();
    p.addRoundedRect(new Rect(x + 0.5, y + 0.5, cell - 1, cell - 1), cell * 0.22, cell * 0.22);
    dc.addPath(p);
    if (ch === '?') {
      dc.setStrokeColor(new Color(C.unknown)); dc.setLineWidth(1); dc.strokePath();
    } else {
      dc.setFillColor(new Color(ch === '0' ? C.empty : sevColor(sevNum(ch)))); dc.fillPath();
    }
  }
  return dc.getImage();
}

function txt(stack, s, size, color, bold) {
  const t = stack.addText(String(s));
  t.font = bold ? Font.boldSystemFont(size) : Font.systemFont(size);
  t.textColor = new Color(color);
  t.lineLimit = 1;
  t.minimumScaleFactor = 0.6;
  return t;
}

function bigNumber(stack, v, size) {
  if (v.ongoing) { txt(stack, 'In progress', size * 0.5, C.live, true); return; }
  if (v.since == null) { txt(stack, '—', size, C.muted, true); return; }
  const row = stack.addStack(); row.bottomAlignContent();
  txt(row, v.since, size, C.text, true);
  row.addSpacer(3);
  const unit = txt(row, v.since === 1 ? 'day' : 'days', size * 0.38, C.muted, true);
  unit.lineLimit = 1;
}

function syncLine(stack, st, size) {
  const s = st.overdue ? `Synced ${fmtAgo(st.ageDays)} · update in app` : `Synced ${fmtAgo(st.ageDays)}`;
  txt(stack, s, size, st.overdue ? C.orange : C.muted, st.overdue);
}

function emptyWidget(w) {
  txt(w, '⚡ Migraine', 13, C.accent, true);
  w.addSpacer(6);
  txt(w, 'No data yet', 15, C.text, true).lineLimit = 2;
  w.addSpacer(4);
  const t = txt(w, 'In the Migraine app: Settings → Update widget now', 11, C.muted);
  t.lineLimit = 3;
}

function smallWidget(w, data, st) {
  const want = (args.widgetParameter || '').trim().toLowerCase();
  const p = data.profiles.find((x) => x.name.toLowerCase() === want) || data.profiles[0];
  const v = personView(p, data.at);
  const head = w.addStack(); head.centerAlignContent();
  txt(head, '●', 10, p.color);
  head.addSpacer(4);
  txt(head, p.name, 13, C.text, true);
  w.addSpacer(2);
  bigNumber(w, v, 34);
  if (!v.ongoing && v.since != null) txt(w, 'since last headache', 10, C.muted);
  w.addSpacer();
  const row = w.addStack(); row.bottomAlignContent();
  row.addImage(strip(v.heat, 9, 2.5));
  row.addSpacer();
  const right = row.addStack(); right.layoutVertically();
  txt(right, v.monthDays, 18, C.text, true);
  txt(right, 'days', 9, C.muted);
  txt(right, 'this mo', 9, C.muted);
  w.addSpacer(4);
  syncLine(w, st, 9);
}

function multiWidget(w, data, st, large) {
  const head = w.addStack(); head.centerAlignContent();
  txt(head, '⚡ Migraine', 13, C.accent, true);
  head.addSpacer();
  syncLine(head, st, 10);
  w.addSpacer(large ? 12 : 8);
  const people = data.profiles.slice(0, 3);
  const row = w.addStack();
  people.forEach((p, i) => {
    const v = personView(p, data.at);
    const col = row.addStack(); col.layoutVertically();
    col.backgroundColor = new Color(C.card); col.cornerRadius = 12; col.setPadding(8, 8, 8, 8);
    const nm = col.addStack(); nm.centerAlignContent();
    txt(nm, '●', 9, p.color); nm.addSpacer(3); txt(nm, p.name, 12, C.text, true);
    col.addSpacer(2);
    bigNumber(col, v, large ? 30 : (people.length > 2 ? 22 : 26));
    col.addSpacer(large ? 8 : 4);
    const cell = large ? 11 : (people.length > 2 ? 7 : 9);
    col.addImage(strip(v.heat, cell, cell * 0.28));
    col.addSpacer(large ? 8 : 4);
    txt(col, `${v.monthDays} day${v.monthDays === 1 ? '' : 's'} this month`, 9, C.muted);
    if (i < people.length - 1) row.addSpacer(8);
  });
  if (data.profiles.length > 3) { w.addSpacer(6); txt(w, `+${data.profiles.length - 3} more in the app`, 9, C.muted); }
}

async function buildWidget(data) {
  const w = new ListWidget();
  w.backgroundColor = new Color(C.bg);
  w.setPadding(12, 12, 12, 12);
  // Re-render hourly so "days since" rolls over at midnight.
  w.refreshAfterDate = new Date(Date.now() + 3600 * 1000);
  if (!data || !data.profiles || !data.profiles.length) {
    w.refreshAfterDate = new Date(Date.now() + 5 * 60 * 1000); // check again soon while empty
    emptyWidget(w); return w;
  }
  const st = syncStatus(data);
  const fam = config.widgetFamily || 'medium';
  if (fam === 'small') smallWidget(w, data, st);
  else multiWidget(w, data, st, fam === 'large');
  return w;
}

// ---------- full screen ----------
function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

function fullHtml(data, banner) {
  if (!data || !data.profiles || !data.profiles.length) {
    return page(`<h1>⚡ Migraine</h1><p class="muted">No data yet. Open the Migraine app, go to Settings, and tap <b>Update widget now</b>. If Scriptable opens without updating, run this script once by hand and it will pick up the copy the app left on the clipboard.</p>`);
  }
  const st = syncStatus(data);
  const statusCell = st.overdue
    ? `<span class="late">Overdue by ${st.lateDays || '<1'} day${st.lateDays === 1 ? '' : 's'}</span><div class="why">Was due ${fmtDay(st.due)}. Not in yet because this only updates when you tap <b>Update widget</b> in the Migraine app. Nothing syncs on its own.</div>`
    : `<span class="ok">On schedule</span>`;
  const schedule = `
    <div class="card">
      <div class="label">Release schedule</div>
      <table>
        <tr><th>Source</th><th>Latest data</th><th>Next update due</th></tr>
        <tr><td>Migraine app<br><small class="muted">manual sync</small></td>
            <td>${fmtDay(st.at)}<br><small class="muted">${st.at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</small></td>
            <td>${fmtDay(st.due)}<br>${statusCell}</td></tr>
      </table>
    </div>`;
  const people = data.profiles.map((p) => {
    const v = personView(p, data.at);
    const big = v.since == null ? `<div class="big">—</div>` : `<div class="big">${v.since}<span> day${v.since === 1 ? '' : 's'}</span></div><div class="muted">since last headache</div>`;
    const cells = [...v.heat].map((ch) => `<i class="${ch === '?' ? 'unk' : ''}" style="${ch === '?' ? '' : `background:${ch === '0' ? C.empty : sevColor(sevNum(ch))}`}"></i>`).join('');
    return `<div class="card">
      <div class="who"><b style="color:${esc(p.color)}">●</b> ${esc(p.name)}</div>
      ${big}
      <div class="stats"><div><b>${v.monthDays}</b><span>migraine days this month</span></div><div><b>${v.monthCount}</b><span>migraines this month</span></div></div>
      <div class="label">Last 5 weeks <small class="muted">(today is bottom right)</small></div>
      <div class="grid">${cells}</div>
    </div>`;
  }).join('');
  const legend = `<div class="legend"><span><i style="background:${C.empty}"></i>None</span><span><i style="background:${sevColor(2)}"></i>Mild</span><span><i style="background:${sevColor(5)}"></i>Moderate</span><span><i style="background:${sevColor(9)}"></i>Severe</span><span><i class="unk"></i>Since last sync</span></div>`;
  return page(`<h1>⚡ Migraine</h1>${banner ? `<div class="done">✓ ${esc(banner)}</div>` : ''}${schedule}${people}${legend}`);
}

function page(body) {
  return `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>
  body{margin:0;padding:calc(16px + env(safe-area-inset-top)) 16px calc(24px + env(safe-area-inset-bottom));background:${C.bg};color:${C.text};font:16px/1.4 -apple-system,system-ui,sans-serif}
  h1{font-size:28px;margin:8px 0 14px}.muted{color:${C.muted}}
  .card{background:${C.card};border:1px solid #272c36;border-radius:14px;padding:14px;margin-bottom:12px}
  .label{font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:${C.muted};font-weight:700;margin:4px 0 8px}
  table{width:100%;border-collapse:collapse;font-size:14px}th{text-align:left;color:${C.muted};font-weight:600;font-size:12px;padding-bottom:6px}td{vertical-align:top;padding-right:8px}
  .done{background:#16282a;border:1px solid #5fb8b066;color:#bfe9e4;border-radius:12px;padding:10px 12px;margin-bottom:12px;font-size:14px}
  .late{color:${C.orange};font-weight:700}.ok{color:#5fd3a6;font-weight:600}.why{color:${C.orange};font-size:12px;margin-top:4px}
  .who{font-weight:700;font-size:17px}.big{font-size:44px;font-weight:800;letter-spacing:-1px}.big span{font-size:20px;color:${C.muted};font-weight:600;letter-spacing:0}.big.live{font-size:26px;color:${C.live}}
  .stats{display:flex;gap:10px;margin:10px 0}.stats div{flex:1;background:#1d212a;border-radius:10px;padding:8px 10px}.stats b{font-size:22px;display:block}.stats span{font-size:12px;color:${C.muted}}
  .grid{display:grid;grid-template-columns:repeat(7,1fr);gap:5px;max-width:300px}.grid i{aspect-ratio:1;border-radius:4px;display:block}
  i.unk{border:1px solid ${C.unknown};background:transparent!important;box-sizing:border-box}
  .legend{display:flex;flex-wrap:wrap;gap:12px;font-size:12px;color:${C.muted}}.legend span{display:inline-flex;align-items:center;gap:5px}.legend i{width:11px;height:11px;border-radius:3px;display:inline-block}
  </style></head><body>${body}</body></html>`;
}

// ---------- main ----------
const CLIP_MARK = 'MIGRAINE-WIDGET:';
const valid = (p) => p && p.v === 1 && Array.isArray(p.profiles);
function parsePayload(raw) {
  if (!raw) return null;
  let s = String(raw).trim();
  if (s.startsWith(CLIP_MARK)) s = s.slice(CLIP_MARK.length);
  for (const t of [s, (() => { try { return decodeURIComponent(s); } catch (e) { return null; } })()]) {
    try { const p = JSON.parse(t); if (valid(p)) return p; } catch (e) { /* try next */ }
  }
  return null;
}
function fromClipboard() {
  try { const c = Pasteboard.paste(); return c && c.startsWith(CLIP_MARK) ? parsePayload(c) : null; } catch (e) { return null; }
}
async function showFull(data, banner) {
  const wv = new WebView();
  await wv.loadHTML(fullHtml(data, banner));
  await wv.present(true);
}

async function main() {
  const qp = args.queryParameters || {};
  // Sent from the Migraine app: the link carries the data; the clipboard holds a backup copy.
  if (qp.data || qp.sync) {
    const payload = parsePayload(qp.data) || fromClipboard();
    if (payload) {
      fm.writeString(path, JSON.stringify(payload));
      await showFull(payload, 'Widget updated. Swipe back to the Migraine app. The widget itself can take a few minutes to catch up.');
    } else {
      const a = new Alert();
      a.title = "Couldn't read the update";
      a.message = 'Nothing usable arrived from the Migraine app. Try Update widget again.';
      a.addAction('OK');
      await a.present();
    }
    return;
  }

  let data = loadData();
  if (config.runsInWidget) {
    Script.setWidget(await buildWidget(data));
    return;
  }
  // Run by hand with nothing saved yet: try the clipboard copy from the app.
  if (!data) {
    const p = fromClipboard();
    if (p) { fm.writeString(path, JSON.stringify(p)); data = p; }
  }
  await showFull(data);
}

await main();
Script.complete();
