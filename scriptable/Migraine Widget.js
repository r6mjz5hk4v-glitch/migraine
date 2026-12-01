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
// Every size shows a 30-day bubble chart: one row per person, a bubble on each
// headache day, bubble size = headaches that day, color = worst pain that day.
// Small shows up to 4 people (initials), medium up to 3, large up to 4.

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
  // Strings were captured at sync time. Slide them forward; days since then are unknown ('?').
  const gap = Math.max(0, Math.min(35, daysBetween(new Date(syncedAt), now)));
  const shift = (str) => (str || '').padStart(35, '0').slice(-35).slice(gap) + '?'.repeat(gap);
  const heat = shift(p.heat);
  // Older app versions sent no per-day counts: treat each headache day as 1.
  const cnt = p.cnt ? shift(p.cnt) : heat.replace(/[1-9a]/g, '1');
  return { ...p, since, heat, cnt };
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
const DAYS = 30;
function dayLabel(i) {
  const d = new Date(); d.setDate(d.getDate() - (DAYS - 1 - i));
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
const unsyncedDays = (v) => (v ? v.heat.slice(-DAYS).split('').filter((c) => c === '?').length : 0);

// One row per person across the last 30 days. Returns an image plus its size in points.
function bubbleChart(views, o) {
  const axisH = 13, top = 2;
  const plotH = views.length * o.rowH;
  const H = top + plotH + axisH;
  const dc = new DrawContext();
  dc.size = new Size(o.width, H);
  dc.opaque = false;
  dc.respectScreenScale = true;
  const x0 = o.labelW + 6, x1 = o.width - 6, step = (x1 - x0) / (DAYS - 1);
  const X = (i) => x0 + i * step;
  const line = (ax, ay, bx, by, color, w) => {
    const p = new Path(); p.move(new Point(ax, ay)); p.addLine(new Point(bx, by));
    dc.addPath(p); dc.setStrokeColor(new Color(color)); dc.setLineWidth(w); dc.strokePath();
  };
  for (let i = DAYS - 1; i >= 0; i -= 7) line(X(i), top, X(i), top + plotH, '#20242c', 1); // weekly guides, back from today
  const gap = unsyncedDays(views[0]);
  if (gap) {
    const gx = X(DAYS - gap) - step / 2;
    dc.setFillColor(new Color(C.unknown, 0.28));
    dc.fillRect(new Rect(gx, top, x1 + 4 - gx, plotH));
  }
  const maxR = Math.min(o.rowH * 0.42, Math.max(6, step * 1.3));
  views.forEach((v, r) => {
    const cy = top + r * o.rowH + o.rowH / 2;
    line(x0 - 2, cy, x1 + 2, cy, '#2a2f3a', 1);
    dc.setFont(Font.boldSystemFont(o.font)); dc.setTextColor(new Color(v.color)); dc.setTextAlignedLeft();
    dc.drawTextInRect(o.initials ? v.name.slice(0, 1).toUpperCase() : v.name, new Rect(0, cy - o.font * 0.66, o.labelW + 4, o.font * 1.5));
    const heat = v.heat.slice(-DAYS), cnt = v.cnt.slice(-DAYS);
    for (let i = 0; i < DAYS; i++) {
      const h = heat[i];
      if (h === '0' || h === '?') continue;
      const n = Math.max(1, Number(cnt[i]) || 1);
      const rr = maxR * (n >= 3 ? 1 : n === 2 ? 0.82 : 0.64);
      const rect = new Rect(X(i) - rr, cy - rr, rr * 2, rr * 2);
      dc.setFillColor(new Color(sevColor(sevNum(h)), 0.95)); dc.fillEllipse(rect);
      dc.setStrokeColor(new Color(C.bg)); dc.setLineWidth(1); dc.strokeEllipse(rect);
    }
  });
  dc.setFont(Font.systemFont(8.5)); dc.setTextColor(new Color(C.muted));
  const yA = top + plotH + 1;
  dc.setTextAlignedLeft(); dc.drawTextInRect(dayLabel(0), new Rect(x0 - 4, yA, 60, 12));
  if (o.mid) { dc.setTextAlignedCenter(); dc.drawTextInRect(dayLabel(15), new Rect(X(15) - 30, yA, 60, 12)); }
  dc.setTextAlignedRight(); dc.drawTextInRect('today', new Rect(x1 - 54, yA, 60, 12));
  return { img: dc.getImage(), w: o.width, h: H };
}

function addChart(stack, chart) {
  const wi = stack.addImage(chart.img);
  wi.imageSize = new Size(chart.w, chart.h);
  return wi;
}

function txt(stack, s, size, color, bold) {
  const t = stack.addText(String(s));
  t.font = bold ? Font.boldSystemFont(size) : Font.systemFont(size);
  t.textColor = new Color(color);
  t.lineLimit = 1;
  t.minimumScaleFactor = 0.6;
  return t;
}

function syncLine(stack, st, size) {
  const s = st.overdue ? `Synced ${fmtAgo(st.ageDays)} · update in app` : `Synced ${fmtAgo(st.ageDays)}`;
  txt(stack, s, size, st.overdue ? C.orange : C.muted, st.overdue);
}

// "● Dad 4 · ● Caleb 0  days this month"
function monthCounts(stack, views, size, initials) {
  const row = stack.addStack(); row.centerAlignContent();
  views.forEach((v, i) => {
    txt(row, '●', size - 1, v.color); row.addSpacer(2);
    if (!initials) { txt(row, v.name, size, C.muted); row.addSpacer(3); }
    txt(row, v.monthDays, size, C.text, true);
    if (i < views.length - 1) row.addSpacer(initials ? 6 : 10);
  });
  row.addSpacer();
  txt(row, initials ? 'days this mo' : 'days this month', size - 1, C.muted);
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
  const views = data.profiles.slice(0, 4).map((p) => personView(p, data.at));
  txt(w, '⚡ Migraine', 11, C.accent, true);
  w.addSpacer(4);
  const rowH = views.length <= 1 ? 52 : views.length === 2 ? 34 : views.length === 3 ? 25 : 19;
  addChart(w, bubbleChart(views, { width: 132, rowH, labelW: 9, font: 10, initials: true, mid: false }));
  w.addSpacer();
  monthCounts(w, views, 10, true);
  w.addSpacer(3);
  syncLine(w, st, 8.5);
}

function multiWidget(w, data, st, large) {
  const views = data.profiles.slice(0, large ? 4 : 3).map((p) => personView(p, data.at));
  const head = w.addStack(); head.centerAlignContent();
  txt(head, '⚡ Migraine', 13, C.accent, true);
  head.addSpacer();
  syncLine(head, st, 10);
  w.addSpacer(large ? 10 : 6);
  const rowH = large ? Math.min(90, Math.floor(250 / views.length)) : (views.length <= 1 ? 64 : views.length === 2 ? 38 : 28);
  const labelW = Math.min(52, 6 * Math.max(...views.map((v) => v.name.length)) + 4);
  addChart(w, bubbleChart(views, { width: 314, rowH, labelW, font: 11, initials: false, mid: true }));
  w.addSpacer();
  monthCounts(w, views, 11, false);
  if (large) {
    w.addSpacer(6);
    txt(w, 'Bubble size = headaches that day · color = worst pain', 9, C.muted);
  }
  const hidden = data.profiles.length - views.length;
  if (hidden > 0) { w.addSpacer(2); txt(w, `+${hidden} more in the app`, 9, C.muted); }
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
  const views = data.profiles.map((p) => personView(p, data.at));
  const chart = `<div class="card"><div class="label">Last 30 days</div>${svgChart(views)}
    <div class="legend"><span><i style="background:${sevColor(2)}"></i>Mild</span><span><i style="background:${sevColor(5)}"></i>Moderate</span><span><i style="background:${sevColor(9)}"></i>Severe</span>${unsyncedDays(views[0]) ? '<span><i class="unk"></i>Since last sync</span>' : ''}</div>
    <div class="muted small">Bubble size = headaches that day. Color = worst pain that day.</div></div>`;
  const people = views.map((v) => {
    const big = v.since == null ? `<div class="big">—</div>` : `<div class="big">${v.since}<span> day${v.since === 1 ? '' : 's'}</span></div><div class="muted">since last headache</div>`;
    return `<div class="card">
      <div class="who"><b style="color:${esc(v.color)}">●</b> ${esc(v.name)}</div>
      ${big}
      <div class="stats"><div><b>${v.monthDays}</b><span>headache days this month</span></div><div><b>${v.monthCount}</b><span>headaches this month</span></div></div>
    </div>`;
  }).join('');
  const legend = '';
  return page(`<h1>⚡ Migraine</h1>${banner ? `<div class="done">✓ ${esc(banner)}</div>` : ''}${schedule}${chart}${people}`);
}

function svgChart(views) {
  const W = 340, rowH = 46, top = 4, axisH = 16, plotH = views.length * rowH, H = top + plotH + axisH;
  const labelW = Math.min(60, 7 * Math.max(...views.map((v) => v.name.length)) + 6);
  const x0 = labelW + 8, x1 = W - 8, step = (x1 - x0) / (DAYS - 1), X = (i) => x0 + i * step;
  let out = '';
  for (let i = DAYS - 1; i >= 0; i -= 7) out += `<line x1="${X(i)}" x2="${X(i)}" y1="${top}" y2="${top + plotH}" stroke="#20242c"/>`;
  const gap = unsyncedDays(views[0]);
  if (gap) { const gx = X(DAYS - gap) - step / 2; out += `<rect x="${gx}" y="${top}" width="${x1 + 6 - gx}" height="${plotH}" fill="${C.unknown}" opacity=".3"/>`; }
  const maxR = Math.min(rowH * 0.4, step * 1.3);
  views.forEach((v, r) => {
    const cy = top + r * rowH + rowH / 2;
    out += `<line x1="${x0 - 3}" x2="${x1 + 3}" y1="${cy}" y2="${cy}" stroke="#2a2f3a"/>`;
    out += `<text x="0" y="${cy + 4}" font-size="12" font-weight="700" fill="${esc(v.color)}">${esc(v.name)}</text>`;
    const heat = v.heat.slice(-DAYS), cnt = v.cnt.slice(-DAYS);
    for (let i = 0; i < DAYS; i++) {
      const h = heat[i]; if (h === '0' || h === '?') continue;
      const n = Math.max(1, Number(cnt[i]) || 1), rr = maxR * (n >= 3 ? 1 : n === 2 ? 0.82 : 0.64);
      out += `<circle cx="${X(i)}" cy="${cy}" r="${rr.toFixed(1)}" fill="${sevColor(sevNum(h))}" stroke="${C.bg}" stroke-width="1"><title>${dayLabel(i)}: ${n} headache${n === 1 ? '' : 's'}, worst pain ${sevNum(h)}</title></circle>`;
    }
  });
  const yA = top + plotH + 12;
  out += `<text x="${x0 - 4}" y="${yA}" font-size="10" fill="${C.muted}">${dayLabel(0)}</text>`;
  out += `<text x="${X(15)}" y="${yA}" font-size="10" fill="${C.muted}" text-anchor="middle">${dayLabel(15)}</text>`;
  out += `<text x="${x1 + 4}" y="${yA}" font-size="10" fill="${C.muted}" text-anchor="end">today</text>`;
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" style="display:block;margin:2px 0 10px">${out}</svg>`;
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
  .small{font-size:12px;margin-top:6px}.who{font-weight:700;font-size:17px}.big{font-size:44px;font-weight:800;letter-spacing:-1px}.big span{font-size:20px;color:${C.muted};font-weight:600;letter-spacing:0}.big.live{font-size:26px;color:${C.live}}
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
