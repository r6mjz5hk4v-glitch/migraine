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
//   Parameter (optional): a person's name. Default is Dad.
// Chart: headaches per week for the last 13 weeks (solid, colored by that
// week's worst pain) over the prior 13 weeks (dotted).

const FILE = 'migraine-widget.json';
const STALE_DAYS = 7;
const DEFAULT_PERSON = 'Dad';
const C = {
  bg: '#0e1014', card: '#171a21', text: '#e6e8ed', muted: '#8b92a1', faint: '#5a6170', accent: '#8aa4ff',
  orange: '#f5a524', good: '#5fd3a6', grid: '#242832', zero: '#4a5160',
};
// Same 10-step pain colors as the app.
const SEV = ['#5b8a72', '#6e9168', '#84985c', '#9c9b50', '#b29a47', '#c08f41', '#c97d3d', '#ce663c', '#cd4b3f', '#c52f45'];
const sevColor = (n) => (n ? SEV[Math.min(10, Math.max(1, n)) - 1] : C.zero);
const DAY = 86400000;

const fm = FileManager.local();
const path = fm.joinPath(fm.documentsDirectory(), FILE);

// ---------- data ----------
function loadData() {
  try { return fm.fileExists(path) ? JSON.parse(fm.readString(path)) : null; } catch (e) { return null; }
}
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const daysBetween = (a, b) => Math.round((startOfDay(b) - startOfDay(a)) / DAY);

function pickPerson(data) {
  const want = String(args.widgetParameter || DEFAULT_PERSON).trim().toLowerCase();
  return data.profiles.find((p) => p.name.toLowerCase() === want)
    || data.profiles.find((p) => p.name.toLowerCase() === DEFAULT_PERSON.toLowerCase())
    || data.profiles[0];
}

function personView(p) {
  const since = p.lastEnd ? daysBetween(new Date(p.lastEnd), new Date()) : null;
  const weeks = Array.isArray(p.weeks) && p.weeks.length === 26 ? p.weeks : null;
  const cur = p.cur90 ?? 0, prev = p.prev90 ?? 0;
  const change = prev ? Math.round(((cur - prev) / prev) * 100) : null;
  return { ...p, since, weeks, cur, prev, change };
}

function syncStatus(data) {
  const at = new Date(data.at);
  const due = new Date(at.getTime() + STALE_DAYS * DAY);
  const ageDays = Math.floor((Date.now() - at) / DAY);
  const lateDays = Math.floor((Date.now() - due) / DAY);
  return { at, due, ageDays, overdue: Date.now() > due, lateDays: Math.max(0, lateDays) };
}

const fmtDay = (d) => d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const fmtShort = (d) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const fmtAgo = (days) => (days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days}d ago`);
const changeText = (v) => (v.change == null ? (v.cur ? 'new' : 'no change') : `${v.change > 0 ? '+' : v.change < 0 ? '−' : '±'}${Math.abs(v.change)}%`);
const changeColor = (v) => (v.change == null ? C.muted : v.change > 0 ? C.orange : v.change < 0 ? C.good : C.muted);
// Week i (0..12 in the current window) ends this many days before the sync date.
const weekEnd = (syncAt, i) => { const d = startOfDay(new Date(syncAt)); d.setDate(d.getDate() - (12 - i) * 7); return d; };

// ---------- chart ----------
// Line chart: last 13 weeks solid (segments colored by worst pain), prior 13 dotted underneath.
function lineChart(v, syncAt, o) {
  const W = o.width, H = o.height;
  const padL = o.yLabels ? 16 : 2, padR = 6, padT = 6, padB = o.xLabels ? 14 : 4;
  const dc = new DrawContext();
  dc.size = new Size(W, H); dc.opaque = false; dc.respectScreenScale = true;
  const cur = v.weeks.slice(13), prev = v.weeks.slice(0, 13);
  const top = Math.max(2, ...v.weeks.map((w) => w[0]));
  const X = (i) => padL + (i * (W - padL - padR)) / 12;
  const Y = (n) => padT + (H - padT - padB) * (1 - n / top);
  const seg = (a, b, color, width) => {
    const p = new Path(); p.move(a); p.addLine(b);
    dc.addPath(p); dc.setStrokeColor(new Color(color)); dc.setLineWidth(width); dc.strokePath();
  };
  // grid: 0, middle, top
  [0, Math.round(top / 2), top].filter((n, i, a) => a.indexOf(n) === i).forEach((n) => {
    seg(new Point(padL, Y(n)), new Point(W - padR, Y(n)), C.grid, 1);
    if (o.yLabels) { dc.setFont(Font.systemFont(8)); dc.setTextColor(new Color(C.faint)); dc.setTextAlignedRight(); dc.drawTextInRect(String(n), new Rect(0, Y(n) - 5.5, padL - 4, 11)); }
  });
  // prior 13 weeks: dotted (DrawContext has no dash style, so lay small dots along the path)
  dc.setFillColor(new Color(C.muted, 0.7));
  for (let i = 1; i < 13; i++) {
    const ax = X(i - 1), ay = Y(prev[i - 1][0]), bx = X(i), by = Y(prev[i][0]);
    const len = Math.hypot(bx - ax, by - ay), n = Math.max(2, Math.floor(len / o.dotGap));
    for (let k = 0; k < n; k++) { const t = k / n; const r = o.dot; dc.fillEllipse(new Rect(ax + (bx - ax) * t - r, ay + (by - ay) * t - r, r * 2, r * 2)); }
  }
  // last 13 weeks: each stretch takes the color of the week it ends on
  for (let i = 1; i < 13; i++) seg(new Point(X(i - 1), Y(cur[i - 1][0])), new Point(X(i), Y(cur[i][0])), sevColor(cur[i][1]), o.line);
  cur.forEach((w, i) => {
    const r = i === 12 ? o.line * 1.9 : o.line * 1.15;
    const rect = new Rect(X(i) - r, Y(w[0]) - r, r * 2, r * 2);
    dc.setFillColor(new Color(w[0] ? sevColor(w[1]) : C.bg)); dc.fillEllipse(rect);
    dc.setStrokeColor(new Color(w[0] ? C.bg : C.zero)); dc.setLineWidth(1); dc.strokeEllipse(rect);
  });
  if (o.xLabels) {
    dc.setFont(Font.systemFont(8.5)); dc.setTextColor(new Color(C.muted));
    const yA = H - padB + 3;
    dc.setTextAlignedLeft(); dc.drawTextInRect(fmtShort(weekEnd(syncAt, 0)), new Rect(X(0) - 2, yA, 60, 11));
    dc.setTextAlignedCenter(); dc.drawTextInRect(fmtShort(weekEnd(syncAt, 6)), new Rect(X(6) - 30, yA, 60, 11));
    dc.setTextAlignedRight(); dc.drawTextInRect('this week', new Rect(X(12) - 58, yA, 62, 11));
  }
  return { img: dc.getImage(), w: W, h: H };
}

function addChart(stack, chart) {
  const wi = stack.addImage(chart.img);
  wi.imageSize = new Size(chart.w, chart.h);
  return wi;
}

// ---------- widget pieces ----------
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
  txt(stack, s, size, st.overdue ? C.orange : C.faint, st.overdue);
}
function sinceBlock(stack, v, size) {
  const row = stack.addStack(); row.bottomAlignContent();
  txt(row, v.since == null ? '—' : v.since, size, C.text, true);
  row.addSpacer(3);
  txt(row, v.since === 1 ? 'day' : 'days', size * 0.4, C.muted, true);
}
function compareLine(stack, v, size) {
  const row = stack.addStack(); row.centerAlignContent();
  txt(row, `${v.cur} vs ${v.prev}`, size, C.text, true);
  row.addSpacer(4);
  txt(row, changeText(v), size, changeColor(v), true);
}
function tile(stack, value, label, color) {
  const t = stack.addStack(); t.layoutVertically();
  t.backgroundColor = new Color(C.card); t.cornerRadius = 10; t.setPadding(6, 8, 6, 8);
  txt(t, value, 17, color || C.text, true);
  txt(t, label, 8.5, C.muted);
  return t;
}
function nameTag(stack, v, size) {
  txt(stack, '●', size - 2, v.color); stack.addSpacer(3); txt(stack, v.name, size, C.text, true);
}

function emptyWidget(w, msg) {
  txt(w, '⚡ Migraine', 13, C.accent, true);
  w.addSpacer(6);
  txt(w, 'No data yet', 15, C.text, true).lineLimit = 2;
  w.addSpacer(4);
  const t = txt(w, msg || 'In the Migraine app: Settings → Update widget now', 11, C.muted);
  t.lineLimit = 3;
}

function smallWidget(w, v, st, at) {
  const top = w.addStack(); top.topAlignContent();
  const left = top.addStack(); left.layoutVertically();
  const nm = left.addStack(); nm.centerAlignContent(); nameTag(nm, v, 11);
  sinceBlock(left, v, 26);
  top.addSpacer();
  const right = top.addStack(); right.layoutVertically();
  txt(right, '90 days', 8.5, C.muted);
  txt(right, `${v.cur} vs ${v.prev}`, 11, C.text, true);
  txt(right, changeText(v), 11, changeColor(v), true);
  w.addSpacer(4);
  addChart(w, lineChart(v, at, { width: 134, height: 56, line: 2, dot: 0.8, dotGap: 3.2, yLabels: false, xLabels: false }));
  w.addSpacer();
  syncLine(w, st, 8.5);
}

function mediumWidget(w, v, st, at) {
  const head = w.addStack(); head.centerAlignContent();
  nameTag(head, v, 13);
  head.addSpacer();
  syncLine(head, st, 9.5);
  w.addSpacer(6);
  const body = w.addStack(); body.topAlignContent();
  const left = body.addStack(); left.layoutVertically(); left.size = new Size(92, 0);
  sinceBlock(left, v, 30);
  txt(left, 'since last', 9, C.muted);
  left.addSpacer(6);
  txt(left, 'Last 90 vs prior', 8.5, C.muted);
  compareLine(left, v, 12);
  left.addSpacer(5);
  txt(left, `${v.acute30 ?? 0} acute-med days`, 10, C.text, true);
  txt(left, 'last 30 days', 8.5, C.muted);
  body.addSpacer(8);
  addChart(body, lineChart(v, at, { width: 214, height: 110, line: 2.6, dot: 1, dotGap: 4, yLabels: true, xLabels: true }));
}

function largeWidget(w, v, st, at) {
  const head = w.addStack(); head.centerAlignContent();
  txt(head, '⚡', 13, C.accent, true); head.addSpacer(4); nameTag(head, v, 15);
  head.addSpacer();
  syncLine(head, st, 10);
  w.addSpacer(10);
  const tiles = w.addStack();
  tile(tiles, v.since == null ? '—' : v.since, 'days since last'); tiles.addSpacer(6);
  tile(tiles, `${v.cur} vs ${v.prev}`, 'last 90 vs prior'); tiles.addSpacer(6);
  tile(tiles, changeText(v), 'change', changeColor(v)); tiles.addSpacer(6);
  tile(tiles, v.acute30 ?? 0, 'acute-med days/30d');
  w.addSpacer(10);
  txt(w, 'Headaches per week', 10, C.muted, true);
  w.addSpacer(4);
  addChart(w, lineChart(v, at, { width: 314, height: 178, line: 3, dot: 1.1, dotGap: 4.5, yLabels: true, xLabels: true }));
  w.addSpacer();
  const key = w.addStack(); key.centerAlignContent();
  txt(key, '━ last 13 weeks', 9, C.text); key.addSpacer(8);
  txt(key, '┈ prior 13 weeks', 9, C.muted); key.addSpacer();
  [['Mild', 2], ['Mod.', 5], ['Severe', 9]].forEach(([l, s]) => { txt(key, '●', 9, sevColor(s)); key.addSpacer(2); txt(key, l, 9, C.muted); key.addSpacer(5); });
}

async function buildWidget(data) {
  const w = new ListWidget();
  w.backgroundColor = new Color(C.bg);
  w.setPadding(12, 12, 12, 12);
  w.refreshAfterDate = new Date(Date.now() + 3600 * 1000); // hourly, so "days since" rolls over
  if (!data || !data.profiles || !data.profiles.length) {
    w.refreshAfterDate = new Date(Date.now() + 5 * 60 * 1000);
    emptyWidget(w); return w;
  }
  const v = personView(pickPerson(data));
  if (!v.weeks) { emptyWidget(w, 'Update the Migraine app, then tap Settings → Update widget now'); return w; }
  const st = syncStatus(data);
  const fam = config.widgetFamily || 'medium';
  if (fam === 'small') smallWidget(w, v, st, data.at);
  else if (fam === 'large') largeWidget(w, v, st, data.at);
  else mediumWidget(w, v, st, data.at);
  return w;
}

// ---------- full screen ----------
function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

function svgLine(v, at) {
  const W = 340, H = 190, padL = 22, padR = 8, padT = 8, padB = 20;
  const cur = v.weeks.slice(13), prev = v.weeks.slice(0, 13);
  const top = Math.max(2, ...v.weeks.map((w) => w[0]));
  const X = (i) => padL + (i * (W - padL - padR)) / 12;
  const Y = (n) => padT + (H - padT - padB) * (1 - n / top);
  let s = '';
  [0, Math.round(top / 2), top].filter((n, i, a) => a.indexOf(n) === i).forEach((n) => {
    s += `<line x1="${padL}" x2="${W - padR}" y1="${Y(n)}" y2="${Y(n)}" stroke="${C.grid}"/><text x="${padL - 6}" y="${Y(n) + 3.5}" font-size="10" fill="${C.faint}" text-anchor="end">${n}</text>`;
  });
  s += `<polyline fill="none" stroke="${C.muted}" stroke-opacity=".7" stroke-width="1.6" stroke-dasharray="1.5 4" stroke-linecap="round" points="${prev.map((w, i) => `${X(i)},${Y(w[0])}`).join(' ')}"/>`;
  for (let i = 1; i < 13; i++) s += `<line x1="${X(i - 1)}" y1="${Y(cur[i - 1][0])}" x2="${X(i)}" y2="${Y(cur[i][0])}" stroke="${sevColor(cur[i][1])}" stroke-width="3" stroke-linecap="round"/>`;
  cur.forEach((w, i) => {
    const r = i === 12 ? 5 : 3.4;
    s += `<circle cx="${X(i)}" cy="${Y(w[0])}" r="${r}" fill="${w[0] ? sevColor(w[1]) : C.bg}" stroke="${w[0] ? C.bg : C.zero}"><title>Week ending ${fmtShort(weekEnd(at, i))}: ${w[0]} headache${w[0] === 1 ? '' : 's'}${w[0] ? `, worst pain ${w[1]}` : ''}</title></circle>`;
  });
  const yA = H - 5;
  s += `<text x="${X(0)}" y="${yA}" font-size="10" fill="${C.muted}">${fmtShort(weekEnd(at, 0))}</text>`;
  s += `<text x="${X(6)}" y="${yA}" font-size="10" fill="${C.muted}" text-anchor="middle">${fmtShort(weekEnd(at, 6))}</text>`;
  s += `<text x="${X(12)}" y="${yA}" font-size="10" fill="${C.muted}" text-anchor="end">this week</text>`;
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" style="display:block;margin:6px 0 8px">${s}</svg>`;
}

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
  const first = pickPerson(data);
  const ordered = [first, ...data.profiles.filter((p) => p !== first)];
  const people = ordered.map((p) => {
    const v = personView(p);
    if (!v.weeks) return `<div class="card"><div class="who"><b style="color:${esc(v.color)}">●</b> ${esc(v.name)}</div><p class="muted">Update the Migraine app and tap Update widget to see this chart.</p></div>`;
    return `<div class="card">
      <div class="who"><b style="color:${esc(v.color)}">●</b> ${esc(v.name)}</div>
      <div class="stats">
        <div><b>${v.since == null ? '—' : v.since}</b><span>days since last</span></div>
        <div><b>${v.cur} vs ${v.prev}</b><span>last 90 vs prior</span></div>
        <div><b style="color:${changeColor(v)}">${changeText(v)}</b><span>change</span></div>
        <div><b>${v.acute30 ?? 0}</b><span>acute-med days, 30d</span></div>
      </div>
      <div class="label">Headaches per week</div>
      ${svgLine(v, data.at)}
      <div class="legend"><span><i class="ln"></i>last 13 weeks</span><span><i class="dt"></i>prior 13 weeks</span><span><i style="background:${sevColor(2)}"></i>Mild</span><span><i style="background:${sevColor(5)}"></i>Moderate</span><span><i style="background:${sevColor(9)}"></i>Severe</span></div>
    </div>`;
  }).join('');
  return page(`<h1>⚡ Migraine</h1>${banner ? `<div class="done">✓ ${esc(banner)}</div>` : ''}${schedule}${people}`);
}

function page(body) {
  return `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>
  body{margin:0;padding:calc(16px + env(safe-area-inset-top)) 16px calc(24px + env(safe-area-inset-bottom));background:${C.bg};color:${C.text};font:16px/1.4 -apple-system,system-ui,sans-serif}
  h1{font-size:28px;margin:8px 0 14px}.muted{color:${C.muted}}
  .card{background:${C.card};border:1px solid #272c36;border-radius:14px;padding:14px;margin-bottom:12px}
  .label{font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:${C.muted};font-weight:700;margin:10px 0 2px}
  table{width:100%;border-collapse:collapse;font-size:14px}th{text-align:left;color:${C.muted};font-weight:600;font-size:12px;padding-bottom:6px}td{vertical-align:top;padding-right:8px}
  .done{background:#16282a;border:1px solid #5fb8b066;color:#bfe9e4;border-radius:12px;padding:10px 12px;margin-bottom:12px;font-size:14px}
  .late{color:${C.orange};font-weight:700}.ok{color:${C.good};font-weight:600}.why{color:${C.orange};font-size:12px;margin-top:4px}
  .who{font-weight:700;font-size:17px}
  .stats{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:10px 0 4px}.stats div{background:#1d212a;border-radius:10px;padding:8px 10px}.stats b{font-size:20px;display:block}.stats span{font-size:12px;color:${C.muted}}
  .legend{display:flex;flex-wrap:wrap;gap:12px;font-size:12px;color:${C.muted}}.legend span{display:inline-flex;align-items:center;gap:5px}.legend i{width:11px;height:11px;border-radius:50%;display:inline-block}
  .legend i.ln{width:16px;height:3px;border-radius:2px;background:${C.text}}.legend i.dt{width:16px;height:0;border-radius:0;border-top:2px dotted ${C.muted}}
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
