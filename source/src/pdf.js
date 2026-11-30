import { jsPDF } from 'jspdf';
import { fmtLong, monthKeys, monthKey, medType } from './lib.js';

// Standard PDF fonts only cover Latin-1, so tidy up smart quotes / emoji.
const clean = (s) => String(s ?? '')
  .replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
  .replace(/[–—]/g, '-').replace(/…/g, '...')
  .replace(/[^\x00-\xFF]/g, '');
const pct = (x) => `${Math.round(x * 100)}%`;
const monthName = (k, o = { month: 'short', year: 'numeric' }) => { const [y, m] = k.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('en-US', o); };
const PRINT = ['#2e6fb0', '#b03a2e', '#6d3ab0', '#2e8a5f', '#b0822e', '#2e9a94', '#b02e83', '#8a8a8a'];
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

export function buildReport({ profile, stats, meds, from, to, includeNotes }) {
  const doc = new jsPDF({ unit: 'pt', format: 'letter' });
  const W = 612, H = 792, M = 48, CW = W - M * 2;
  let y = M;
  const ensure = (h) => { if (y + h > H - M - 18) { doc.addPage(); y = M; return true; } return false; };
  const ink = (g) => doc.setTextColor(g, g, g);

  doc.setFont('helvetica', 'bold'); doc.setFontSize(20); ink(20);
  doc.text(clean(`Headache Report - ${profile.name}`), M, y + 8); y += 30;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10.5); ink(70);
  doc.text(`Period: ${fmtLong(from)} - ${fmtLong(to)}   |   Generated ${fmtLong(Date.now())}   |   Patient-recorded log`, M, y); y += 20;

  const tiles = [
    ['Headache episodes', String(stats.n)],
    ['Avg per month', stats.perMonth.toFixed(1)],
    ['Avg severity (1-10)', stats.avgSev == null ? '-' : stats.avgSev.toFixed(1)],
    ['Max severity', stats.maxSev == null ? '-' : String(stats.maxSev)],
    ['Acute med days / month', stats.acutePerMonth.toFixed(1)],
    ['ER visits', String(stats.er)],
  ];
  const tw = CW / 3, th = 46;
  tiles.forEach(([label, val], i) => {
    const tx = M + (i % 3) * tw, ty = y + Math.floor(i / 3) * (th + 6);
    doc.setFillColor(244, 245, 248); doc.roundedRect(tx, ty, tw - 6, th, 4, 4, 'F');
    doc.setFontSize(8.5); ink(110); doc.text(label.toUpperCase(), tx + 10, ty + 15);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(15); ink(25); doc.text(val, tx + 10, ty + 35);
    doc.setFont('helvetica', 'normal');
  });
  y += th * 2 + 16;
  doc.setFontSize(10); ink(60);
  doc.text(`Severity distribution: ${stats.mild} mild (1-3), ${stats.moderate} moderate (4-6), ${stats.severe} severe (7-10).`, M, y); y += 14;
  doc.text(`Acute medications were taken on ${stats.acuteDays} distinct days in this period (${stats.acutePerMonth.toFixed(1)} days/month).`, M, y); y += 8;

  const section = (title, minH = 60) => {
    ensure(minH); y += 14;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12.5); ink(25); doc.text(title, M, y);
    y += 6; doc.setDrawColor(40); doc.setLineWidth(0.8); doc.line(M, y, M + CW, y); y += 14;
    doc.setFont('helvetica', 'normal');
  };

  const table = (cols, rows, fs = 9) => {
    const head = () => {
      doc.setFillColor(236, 238, 243); doc.rect(M, y - 10, CW, 16, 'F');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(fs); ink(60);
      let x = M; cols.forEach((c) => { doc.text(c.h, x + 4, y + 1); x += c.w * CW; });
      doc.setFont('helvetica', 'normal'); y += 16;
    };
    if (!rows.length) { doc.setFontSize(9.5); ink(120); doc.text('Nothing logged in this period.', M, y); y += 16; return; }
    ensure(40); head();
    rows.forEach((r) => {
      doc.setFontSize(fs);
      const cells = r.map((txt, i) => doc.splitTextToSize(clean(txt), cols[i].w * CW - 8));
      const rh = Math.max(...cells.map((c) => c.length)) * (fs + 2.5) + 5;
      if (ensure(rh + 4)) head();
      ink(35);
      let x = M; cells.forEach((c, i) => { doc.text(c, x + 4, y + 1); x += cols[i].w * CW; });
      y += rh;
      doc.setDrawColor(228); doc.setLineWidth(0.4); doc.line(M, y - 9, M + CW, y - 9);
    });
    y += 4;
  };

  // Horizontal bar rows: label | count | bar | extra
  const barTable = (rows, labelW = 150) => {
    const max = Math.max(1, ...rows.map((r) => r[1]));
    rows.forEach(([label, n, extra]) => {
      ensure(16);
      doc.setFontSize(9.5); ink(35);
      doc.text(clean(label), M + 4, y);
      doc.text(String(n), M + labelW, y, { align: 'right' });
      doc.setFillColor(70, 70, 70);
      const bw = (CW - labelW - 130) * (n / max);
      if (bw > 0) doc.rect(M + labelW + 10, y - 7, bw, 8, 'F');
      if (extra) { ink(110); doc.text(clean(extra), M + CW, y, { align: 'right' }); }
      y += 15;
    });
  };

  const months = monthKeys(from, to);
  const byMonth = Object.fromEntries(stats.monthly.map((m) => [m.key, m]));
  section('Frequency by month', Math.min(14, months.length) * 15 + 50);
  barTable(months.map((k) => [monthName(k), byMonth[k]?.n || 0, byMonth[k] ? `${byMonth[k].days} days, avg ${byMonth[k].avgSev.toFixed(1)}` : '']), 90);

  section('Time of onset', 110);
  barTable(Object.entries(stats.tod).map(([k, v]) => [k, v, stats.n ? pct(v / stats.n) : '']), 150);

  section('Medication use');
  table(
    [{ h: 'Medication', w: 0.26 }, { h: 'Type', w: 0.13 }, { h: 'Times', w: 0.09 }, { h: '% of episodes', w: 0.15 }, { h: 'Relief (rated doses)', w: 0.37 }],
    [
      ...stats.meds.map((m) => [m.name, m.type, String(m.uses),
        m.type === 'acute' && stats.n ? pct(m.uses / stats.n) : '-',
        m.rated ? `${m.full} full, ${m.some} some, ${m.none} none (${pct((m.full + m.some) / m.rated)} helped)` : 'not rated']),
      ...(stats.er ? [['ER visit', '-', String(stats.er), '-', '-']] : []),
    ],
  );

  // Acute meds by month, as a line chart
  const acute = stats.meds.filter((m) => m.type === 'acute').map((m) => m.name);
  if (acute.length && months.length) {
    section('Acute medication use by month', 230);
    const PL = 30, PB = 26, ch = 170, x0 = M + PL, w = CW - PL - 6, y0 = y;
    const series = acute.map((med) => ({ med, counts: months.map((k) => stats.list.filter((e) => monthKey(new Date(e.time)) === k && e.meds.some((m) => m.name === med)).length) }));
    const max = Math.max(1, ...series.flatMap((s) => s.counts));
    const step = max > 12 ? Math.ceil(max / 6) : max > 6 ? 2 : 1;
    const px = (i) => x0 + (months.length > 1 ? (i * w) / (months.length - 1) : w / 2);
    const py = (v) => y0 + ch - PB - (v / max) * (ch - PB - 6);
    doc.setFontSize(8); doc.setLineWidth(0.5);
    for (let t = 0; t <= max; t += step) { doc.setDrawColor(225); doc.line(x0, py(t), x0 + w, py(t)); ink(120); doc.text(String(t), x0 - 6, py(t) + 3, { align: 'right' }); }
    const every = Math.ceil(months.length / 12);
    months.forEach((k, i) => { if (i % every === 0) { ink(90); doc.text(monthName(k, { month: 'short' }), px(i), y0 + ch - PB + 14, { align: 'center' }); } });
    series.forEach((s, si) => {
      const [r, g, b] = rgb(PRINT[si % PRINT.length]);
      doc.setDrawColor(r, g, b); doc.setFillColor(r, g, b); doc.setLineWidth(1.6);
      s.counts.forEach((v, i) => { if (i) doc.line(px(i - 1), py(s.counts[i - 1]), px(i), py(v)); doc.circle(px(i), py(v), 2, 'F'); });
    });
    y = y0 + ch;
    let lx = M;
    doc.setFontSize(9);
    series.forEach((s, si) => {
      const [r, g, b] = rgb(PRINT[si % PRINT.length]);
      const label = clean(`${s.med} (${s.counts.reduce((a, c) => a + c, 0)})`);
      doc.setFillColor(r, g, b); doc.rect(lx, y - 4, 14, 3, 'F');
      ink(40); doc.text(label, lx + 18, y);
      lx += 30 + doc.getTextWidth(label);
    });
    y += 14; doc.setFontSize(8.5); ink(110);
    doc.text('Times each medication was recorded per month. One episode may involve several medications.', M, y); y += 6;
  }

  const counts = (title, items) => {
    if (!items.length) return;
    section(title, Math.min(10, items.length) * 15 + 50);
    barTable(items.slice(0, 10).map((t) => [t.label, t.count, `${pct(t.pct)} of episodes`]));
  };
  counts('Patient-suspected triggers', stats.triggers);
  counts('Pain location', stats.locations);
  counts('Associated symptoms', stats.symptoms);

  section('Complete episode log');
  const sorted = [...stats.list].sort((a, b) => new Date(b.time) - new Date(a.time));
  table([
    { h: 'Date', w: 0.12 }, { h: 'Time', w: 0.1 }, { h: 'Pain', w: 0.07 }, { h: 'Location', w: 0.15 },
    { h: 'Medication (relief)', w: 0.22 }, { h: 'Triggers / symptoms / notes', w: 0.34 },
  ], sorted.map((e) => {
    const d = new Date(e.time);
    const medTxt = [...e.meds.map((m) => `${m.name}${medType(meds, m.name) === 'preventive' ? ' (prev.)' : ''}${m.relief ? ` (${m.relief})` : ''}`), ...(e.er ? ['ER visit'] : [])].join(', ') || '-';
    const bits = [
      e.triggers.length ? `T: ${e.triggers.join(', ')}` : '',
      e.symptoms.length ? `S: ${e.symptoms.join(', ')}` : '',
      includeNotes && e.notes ? `Note: ${e.notes}` : '',
    ].filter(Boolean).join('\n') || '-';
    return [
      d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' }),
      d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }),
      e.severity == null ? '-' : String(e.severity),
      e.locations.join(', ') || '-', medTxt, bits,
    ];
  }), 8.5);

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i); doc.setFontSize(8); ink(140);
    doc.text('Self-reported data recorded at or near time of episode. Severity on a 1-10 patient-reported scale.', M, H - 28);
    doc.text(`Page ${i} of ${pages}`, W - M, H - 28, { align: 'right' });
  }
  return doc.output('blob');
}
