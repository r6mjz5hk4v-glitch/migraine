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
//   Parameter (optional): whose "days since" to show. Default is Dad.
// Shows headaches per month for the last 6 months (stacked by person, same
// colors as the app) and days since that person's last headache.

const FILE = 'migraine-widget.json';
const STALE_DAYS = 7;
const DEFAULT_PERSON = 'Dad';
const C = {
  bg: '#0e1014', card: '#171a21', text: '#e6e8ed', muted: '#8b92a1', faint: '#5a6170', accent: '#8aa4ff',
  orange: '#f5a524', good: '#5fd3a6', grid: '#242832', ink: '#14151c', red: '#ff6b6b',
};
const DAY = 86400000;

const fm = FileManager.local();
const path = fm.joinPath(fm.documentsDirectory(), FILE);

// ---------- data ----------
function loadData() {
  try { return fm.fileExists(path) ? JSON.parse(fm.readString(path)) : null; } catch (e) { return null; }
}
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const daysBetween = (a, b) => Math.round((startOfDay(b) - startOfDay(a)) / DAY);
const monthLabel = (k, opts = { month: 'short' }) => { const [y, m] = k.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('en-US', opts); };
const hasMonths = (data) => Array.isArray(data.months) && data.months.length === 6 && data.profiles.every((p) => Array.isArray(p.monthly));

function pickPerson(data) {
  const want = String(args.widgetParameter || DEFAULT_PERSON).trim().toLowerCase();
  return data.profiles.find((p) => p.name.toLowerCase() === want)
    || data.profiles.find((p) => p.name.toLowerCase() === DEFAULT_PERSON.toLowerCase())
    || data.profiles[0];
}
const sinceOf = (p) => (p.lastEnd ? daysBetween(new Date(p.lastEnd), new Date()) : null);

function syncStatus(data) {
  const at = new Date(data.at);
  const due = new Date(at.getTime() + STALE_DAYS * DAY);
  const ageDays = Math.floor((Date.now() - at) / DAY);
  const lateDays = Math.floor((Date.now() - due) / DAY);
  return { at, due, ageDays, overdue: Date.now() > due, lateDays: Math.max(0, lateDays) };
}
const fmtDay = (d) => d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const fmtAgo = (days) => (days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days}d ago`);

// ---------- chart ----------
// Stacked bars per month, first person at the bottom, counts inside each block (like the app).
function barChart(data, o) {
  const people = data.profiles.slice(0, 4);
  const months = data.months;
  const W = o.width, H = o.height, labelH = 13, gap = o.gap;
  const dc = new DrawContext();
  dc.size = new Size(W, H); dc.opaque = false; dc.respectScreenScale = true;
  const totals = months.map((_, i) => people.reduce((s, p) => s + (p.monthly[i] || 0), 0));
  const max = Math.max(1, ...totals);
  const plotH = H - labelH - 2;
  const colW = (W - gap * (months.length - 1)) / months.length;
  const segGap = 2, minSeg = o.minSeg;
  const scale = (plotH - segGap * (people.length - 1)) / max;
  months.forEach((k, i) => {
    const x = i * (colW + gap);
    let y = plotH;
    people.forEach((p) => {
      const n = p.monthly[i] || 0;
      if (!n) return;
      const h = Math.max(minSeg, n * scale);
      y -= h;
      const path = new Path();
      path.addRoundedRect(new Rect(x, y, colW, h), o.radius, o.radius);
      dc.addPath(path); dc.setFillColor(new Color(p.color)); dc.fillPath();
      if (h >= o.font + 2) {
        dc.setFont(Font.boldSystemFont(o.font)); dc.setTextColor(new Color(C.ink)); dc.setTextAlignedCenter();
        dc.drawTextInRect(String(n), new Rect(x, y + h / 2 - o.font * 0.62, colW, o.font * 1.4));
      }
      y -= segGap;
    });
    dc.setFont(Font.systemFont(o.labelFont)); dc.setTextColor(new Color(C.muted)); dc.setTextAlignedCenter();
    dc.drawTextInRect(monthLabel(k), new Rect(x - 4, plotH + 3, colW + 8, labelH));
  });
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
function syncLine(stack, st, size, twoLines) {
  if (!st.overdue) { txt(stack, `Synced ${fmtAgo(st.ageDays)}`, size, C.faint); return; }
  if (twoLines) { txt(stack, `Synced ${fmtAgo(st.ageDays)}`, size, C.orange, true); txt(stack, 'update in app', size, C.orange, true); return; }
  txt(stack, `Synced ${fmtAgo(st.ageDays)} · update in app`, size, C.orange, true);
}
function sinceBig(stack, p, size) {
  const since = sinceOf(p);
  const row = stack.addStack(); row.bottomAlignContent();
  txt(row, since == null ? '—' : since, size, C.text, true);
  row.addSpacer(3);
  txt(row, since === 1 ? 'day' : 'days', size * 0.42, C.muted, true);
}
function legend(stack, data, size) {
  const row = stack.addStack(); row.centerAlignContent();
  data.profiles.slice(0, 4).forEach((p, i) => {
    txt(row, '●', size, p.color); row.addSpacer(3); txt(row, p.name, size, C.muted);
    if (i < Math.min(4, data.profiles.length) - 1) row.addSpacer(8);
  });
  return row;
}

function messageWidget(w, title, msg, color) {
  txt(w, '⚡ Migraine', 13, C.accent, true);
  w.addSpacer(6);
  txt(w, title, 14, color || C.text, true).lineLimit = 2;
  w.addSpacer(4);
  const t = txt(w, msg, 10.5, C.muted);
  t.lineLimit = 6;
}

function smallWidget(w, data, st) {
  const p = pickPerson(data);
  const since = sinceOf(p);
  // "0  days since / Dad's last" read as one unit
  const head = w.addStack(); head.centerAlignContent();
  txt(head, since == null ? '—' : since, 30, C.text, true);
  head.addSpacer(5);
  const lbl = head.addStack(); lbl.layoutVertically();
  txt(lbl, since === 1 ? 'day since' : 'days since', 10, C.muted, true);
  txt(lbl, `${p.name}'s last`, 10, p.color, true);
  head.addSpacer();
  w.addSpacer(6);
  // Small widgets are 148–170 pt tall depending on the iPhone; size the chart to fill it.
  const sh = Device.screenSize().height;
  const chartH = sh >= 900 ? 96 : sh >= 840 ? 84 : 74;
  addChart(w, barChart(data, { width: 134, height: chartH, gap: 4, radius: 3, font: 8.5, labelFont: 8, minSeg: 11 }));
  w.addSpacer();
  const foot = w.addStack(); foot.centerAlignContent();
  data.profiles.slice(0, 3).forEach((x, i) => {
    txt(foot, '●', 8, x.color); foot.addSpacer(2); txt(foot, x.name, 8.5, C.muted);
    foot.addSpacer(i < Math.min(3, data.profiles.length) - 1 ? 6 : 0);
  });
  foot.addSpacer();
  txt(foot, st.overdue ? `Sync ${fmtAgo(st.ageDays)}` : `Synced ${fmtAgo(st.ageDays)}`, 8, st.overdue ? C.orange : C.faint, st.overdue);
}

function mediumWidget(w, data, st) {
  const p = pickPerson(data);
  const body = w.addStack(); body.topAlignContent();
  const left = body.addStack(); left.layoutVertically(); left.size = new Size(82, 134);
  txt(left, '⚡ Migraine', 11, C.accent, true);
  left.addSpacer();
  sinceBig(left, p, 34);
  txt(left, `since ${p.name}'s`, 9.5, C.muted);
  txt(left, 'last headache', 9.5, C.muted);
  left.addSpacer();
  syncLine(left, st, 8.5, true);
  body.addSpacer(10);
  const right = body.addStack(); right.layoutVertically();
  addChart(right, barChart(data, { width: 222, height: 116, gap: 6, radius: 4, font: 9.5, labelFont: 9, minSeg: 13 }));
  right.addSpacer(4);
  legend(right, data, 9);
}

function largeWidget(w, data, st) {
  const p = pickPerson(data);
  const head = w.addStack(); head.centerAlignContent();
  txt(head, '⚡ Migraine', 14, C.accent, true);
  head.addSpacer();
  syncLine(head, st, 10);
  w.addSpacer(10);
  const hero = w.addStack(); hero.bottomAlignContent();
  sinceBig(hero, p, 44);
  hero.addSpacer(8);
  const lbl = hero.addStack(); lbl.layoutVertically();
  txt(lbl, `since ${p.name}'s`, 11, C.muted);
  txt(lbl, 'last headache', 11, C.muted);
  w.addSpacer(12);
  txt(w, 'Headaches per month', 11, C.muted, true);
  w.addSpacer(6);
  addChart(w, barChart(data, { width: 314, height: 188, gap: 10, radius: 6, font: 12, labelFont: 10, minSeg: 16 }));
  w.addSpacer();
  legend(w, data, 10.5);
}

async function buildWidget(data) {
  const w = new ListWidget();
  w.backgroundColor = new Color(C.bg);
  w.setPadding(12, 12, 12, 12);
  w.refreshAfterDate = new Date(Date.now() + 3600 * 1000); // hourly, so "days since" rolls over
  try {
    if (!data || !data.profiles || !data.profiles.length) {
      w.refreshAfterDate = new Date(Date.now() + 5 * 60 * 1000);
      messageWidget(w, 'No data yet', 'In the Migraine app: Settings → Update widget now');
      return w;
    }
    if (!hasMonths(data)) {
      messageWidget(w, 'Needs one more sync', 'Close and reopen the Migraine app, then Settings → Update widget now.');
      return w;
    }
    const st = syncStatus(data);
    const fam = config.widgetFamily || 'medium';
    if (fam === 'small') smallWidget(w, data, st);
    else if (fam === 'large') largeWidget(w, data, st);
    else mediumWidget(w, data, st);
    return w;
  } catch (e) {
    // Show the problem instead of a blank widget.
    const err = new ListWidget();
    err.backgroundColor = new Color(C.bg);
    err.setPadding(12, 12, 12, 12);
    messageWidget(err, 'Widget error', `${e && e.message ? e.message : e}${e && e.line ? ` (line ${e.line})` : ''}`, C.red);
    return err;
  }
}

// ---------- full screen ----------
function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

function svgBars(data) {
  const people = data.profiles.slice(0, 4), months = data.months;
  const W = 340, H = 200, labelH = 16, gap = 10, segGap = 2, minSeg = 16;
  const totals = months.map((_, i) => people.reduce((s, p) => s + (p.monthly[i] || 0), 0));
  const max = Math.max(1, ...totals), plotH = H - labelH - 2;
  const colW = (W - gap * (months.length - 1)) / months.length;
  const scale = (plotH - segGap * (people.length - 1)) / max;
  let s = '';
  months.forEach((k, i) => {
    const x = i * (colW + gap); let y = plotH;
    people.forEach((p) => {
      const n = p.monthly[i] || 0; if (!n) return;
      const h = Math.max(minSeg, n * scale); y -= h;
      s += `<rect x="${x}" y="${y}" width="${colW}" height="${h}" rx="6" fill="${esc(p.color)}"><title>${esc(p.name)}, ${monthLabel(k, { month: 'long' })}: ${n}</title></rect>`;
      s += `<text x="${x + colW / 2}" y="${y + h / 2 + 4.5}" font-size="13" font-weight="800" fill="${C.ink}" text-anchor="middle">${n}</text>`;
      y -= segGap;
    });
    s += `<text x="${x + colW / 2}" y="${H - 3}" font-size="11" fill="${C.muted}" text-anchor="middle">${monthLabel(k)}</text>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" style="display:block;margin:8px 0">${s}</svg>`;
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
  const p = pickPerson(data), since = sinceOf(p);
  const hero = `<div class="card"><div class="big">${since == null ? '—' : since}<span> day${since === 1 ? '' : 's'}</span></div><div class="muted">since ${esc(p.name)}'s last headache</div></div>`;
  const chart = hasMonths(data)
    ? `<div class="card"><div class="label">Headaches per month</div>${svgBars(data)}<div class="legend">${data.profiles.slice(0, 4).map((x) => `<span><i style="background:${esc(x.color)}"></i>${esc(x.name)}</span>`).join('')}</div></div>`
    : `<div class="card"><p class="muted">Close and reopen the Migraine app, then tap Update widget to see the monthly chart.</p></div>`;
  const others = data.profiles.filter((x) => x !== p).map((x) => {
    const s = sinceOf(x);
    return `<div class="row"><span><b style="color:${esc(x.color)}">●</b> ${esc(x.name)}</span><span>${s == null ? '—' : `${s} day${s === 1 ? '' : 's'}`} <span class="muted">since last</span></span></div>`;
  }).join('');
  return page(`<h1>⚡ Migraine</h1>${banner ? `<div class="done">✓ ${esc(banner)}</div>` : ''}${schedule}${hero}${chart}${others ? `<div class="card">${others}</div>` : ''}`);
}

function page(body) {
  return `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>
  body{margin:0;padding:calc(16px + env(safe-area-inset-top)) 16px calc(24px + env(safe-area-inset-bottom));background:${C.bg};color:${C.text};font:16px/1.4 -apple-system,system-ui,sans-serif}
  h1{font-size:28px;margin:8px 0 14px}.muted{color:${C.muted}}
  .card{background:${C.card};border:1px solid #272c36;border-radius:14px;padding:14px;margin-bottom:12px}
  .label{font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:${C.muted};font-weight:700;margin:2px 0 2px}
  table{width:100%;border-collapse:collapse;font-size:14px}th{text-align:left;color:${C.muted};font-weight:600;font-size:12px;padding-bottom:6px}td{vertical-align:top;padding-right:8px}
  .done{background:#16282a;border:1px solid #5fb8b066;color:#bfe9e4;border-radius:12px;padding:10px 12px;margin-bottom:12px;font-size:14px}
  .late{color:${C.orange};font-weight:700}.ok{color:${C.good};font-weight:600}.why{color:${C.orange};font-size:12px;margin-top:4px}
  .big{font-size:48px;font-weight:800;letter-spacing:-1px}.big span{font-size:20px;color:${C.muted};font-weight:600;letter-spacing:0}
  .row{display:flex;justify-content:space-between;padding:4px 0}
  .legend{display:flex;justify-content:center;flex-wrap:wrap;gap:14px;font-size:13px;color:${C.muted}}.legend span{display:inline-flex;align-items:center;gap:6px}.legend i{width:11px;height:11px;border-radius:3px;display:inline-block}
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
