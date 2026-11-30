import { jsPDF } from 'jspdf';
import { fmtLong, fmtDur, durOf } from './lib.js';

// Standard PDF fonts only cover Latin-1, so tidy up smart quotes / emoji.
const clean = (s) => String(s ?? '')
  .replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
  .replace(/[–—]/g, '-').replace(/…/g, '...')
  .replace(/[^\x00-\xFF]/g, '');

const pct = (x) => `${Math.round(x * 100)}%`;
const monthName = (k) => { const [y, m] = k.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'short', year: 'numeric' }); };

export function buildReport({ profile, stats, from, to, includeNotes }) {
  const doc = new jsPDF({ unit: 'pt', format: 'letter' });
  const W = 612, H = 792, M = 48, CW = W - M * 2;
  let y = M;
  const ensure = (h) => { if (y + h > H - M - 18) { doc.addPage(); y = M; return true; } return false; };
  const ink = (g) => doc.setTextColor(g, g, g);

  // Title block
  doc.setFont('helvetica', 'bold'); doc.setFontSize(20); ink(20);
  doc.text('Migraine Report', M, y + 8); y += 30;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10.5); ink(70);
  doc.text(clean(`Patient: ${profile.name}`), M, y); y += 14;
  doc.text(`Period: ${fmtLong(from)} - ${fmtLong(to)}`, M, y); y += 14;
  doc.text(`Generated: ${fmtLong(Date.now())}`, M, y); y += 20;

  // Summary tiles
  const tiles = [
    ['Migraines', String(stats.n)],
    ['Migraine days', String(stats.migraineDays)],
    ['Days / month', stats.perMonth.toFixed(1)],
    ['Avg severity', stats.avgSev == null ? '-' : `${stats.avgSev.toFixed(1)} / 10`],
    ['Avg duration', fmtDur(stats.avgDur)],
    ['Severe (7+)', String(stats.severe)],
  ];
  const tw = CW / 3, th = 46;
  tiles.forEach(([label, val], i) => {
    const tx = M + (i % 3) * tw, ty = y + Math.floor(i / 3) * (th + 6);
    doc.setFillColor(244, 245, 248); doc.roundedRect(tx, ty, tw - 6, th, 4, 4, 'F');
    doc.setFontSize(8.5); ink(110); doc.text(label.toUpperCase(), tx + 10, ty + 15);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(15); ink(25); doc.text(val, tx + 10, ty + 35);
    doc.setFont('helvetica', 'normal');
  });
  y += th * 2 + 18;

  const section = (title, minH = 60) => {
    ensure(minH); y += 8;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12.5); ink(25); doc.text(title, M, y);
    y += 6; doc.setDrawColor(210); doc.setLineWidth(0.6); doc.line(M, y, M + CW, y); y += 14;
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
      const lines = Math.max(...cells.map((c) => c.length));
      const rh = lines * (fs + 2.5) + 5;
      if (ensure(rh + 4)) head();
      ink(35);
      let x = M; cells.forEach((c, i) => { doc.text(c, x + 4, y + 1); x += cols[i].w * CW; });
      y += rh;
      doc.setDrawColor(228); doc.setLineWidth(0.4); doc.line(M, y - 9, M + CW, y - 9);
    });
    y += 6;
  };

  section('By month');
  table(
    [{ h: 'Month', w: 0.34 }, { h: 'Migraine days', w: 0.22 }, { h: 'Migraines', w: 0.22 }, { h: 'Avg severity', w: 0.22 }],
    stats.monthly.map((m) => [monthName(m.key), String(m.days), String(m.migraines), m.avgSev.toFixed(1)]),
  );

  section('Medications');
  table(
    [{ h: 'Medication', w: 0.36 }, { h: 'Times taken', w: 0.16 }, { h: 'Rated', w: 0.12 }, { h: 'Some relief', w: 0.18 }, { h: 'Full relief', w: 0.18 }],
    stats.meds.map((m) => [m.name, String(m.uses), String(m.rated),
      m.rated ? `${m.some} (${pct(m.some / m.rated)})` : '-', m.rated ? `${m.full} (${pct(m.full / m.rated)})` : '-']),
  );

  const twoCol = (title, items) => {
    section(title, Math.min(10, Math.max(1, items.length)) * 15 + 50);
    table([{ h: 'Item', w: 0.6 }, { h: 'Migraines', w: 0.2 }, { h: 'Share', w: 0.2 }],
      items.slice(0, 10).map((t) => [t.label, String(t.count), pct(t.pct)]));
  };
  twoCol('Logged triggers', stats.triggers);
  twoCol('Symptoms', stats.symptoms);
  twoCol('Pain location', stats.locations);

  section('Migraine log');
  const cols = [
    { h: 'Date', w: 0.13 }, { h: 'Start', w: 0.1 }, { h: 'Length', w: 0.1 }, { h: 'Sev', w: 0.07 },
    { h: 'Medications (relief)', w: 0.25 }, { h: 'Triggers / symptoms', w: 0.35 },
  ];
  const sorted = [...stats.list].sort((a, b) => new Date(a.start) - new Date(b.start));
  table(cols, sorted.map((e) => {
    const meds = (e.meds || []).map((m) => `${m.name}${m.dose ? ' ' + m.dose : ''}${m.relief ? ` (${m.relief})` : ''}`).join(', ') || '-';
    const bits = [
      e.triggers?.length ? `T: ${e.triggers.join(', ')}` : '',
      e.symptoms?.length ? `S: ${e.symptoms.join(', ')}` : '',
      e.locations?.length ? `Loc: ${e.locations.join(', ')}` : '',
      includeNotes && e.notes ? `Note: ${e.notes}` : '',
    ].filter(Boolean).join('\n') || '-';
    const d = new Date(e.start);
    return [
      d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' }),
      d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }),
      e.end ? fmtDur(durOf(e)) : 'ongoing',
      String(e.severity),
      meds, bits,
    ];
  }), 8.5);

  // Footer
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i); doc.setFontSize(8); ink(140);
    doc.text('Self-reported log from the Migraine app. Severity 1-10 (1-3 mild, 4-6 moderate, 7-10 severe).', M, H - 28);
    doc.text(`Page ${i} of ${pages}`, W - M, H - 28, { align: 'right' });
  }
  return doc.output('blob');
}
