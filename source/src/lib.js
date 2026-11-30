// Data, dates, stats — no React in here.

export const KEY = 'migraine-v1';
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export const SYMPTOMS = ['Aura', 'Nausea', 'Vomiting', 'Light sensitivity', 'Sound sensitivity', 'Smell sensitivity', 'Dizziness', 'Neck pain', 'Fatigue', 'Brain fog', 'Blurred vision'];
export const TRIGGERS = ['Poor sleep', 'Skipped meal', 'Dehydration', 'Stress', 'Weather change', 'Bright light', 'Screens', 'Alcohol', 'Caffeine', 'Strong smells', 'Hormonal', 'Exercise', 'Travel'];
export const LOCATIONS = ['Left', 'Right', 'Both sides', 'Forehead', 'Behind eyes', 'Temples', 'Back of head', 'Neck'];
export const COLORS = ['#7c9cff', '#ff8fa3', '#5fd3a6', '#ffc857', '#c39bff', '#62c7e8'];
export const RELIEF = [
  { v: null, label: 'Not yet' },
  { v: 'none', label: 'None' },
  { v: 'some', label: 'Some' },
  { v: 'full', label: 'Full' },
];

export const emptyData = () => ({
  version: 1,
  profiles: [],
  activeProfileId: null,
  entries: [],
  settings: { lastBackupAt: null, installDismissed: false, lastWidgetSyncAt: null },
});

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const d = JSON.parse(raw);
      const base = emptyData();
      return { ...base, ...d, settings: { ...base.settings, ...(d.settings || {}) } };
    }
  } catch (e) { /* fall through */ }
  return emptyData();
}

export function save(d) {
  try { localStorage.setItem(KEY, JSON.stringify(d)); return true; } catch (e) { return false; }
}

export const newProfile = (name, i) => ({
  id: uid(), name: name.trim(), color: COLORS[i % COLORS.length],
  customSymptoms: [], customTriggers: [], savedMeds: [], createdAt: new Date().toISOString(),
});

export function newEntry(profileId, ongoing) {
  const now = new Date();
  const start = ongoing ? now : new Date(now.getTime() - 3 * 3600e3);
  return {
    id: uid(), profileId,
    start: start.toISOString(), end: ongoing ? null : now.toISOString(),
    severity: 5, locations: [], symptoms: [], triggers: [], meds: [], notes: '',
    createdAt: now.toISOString(), updatedAt: now.toISOString(),
  };
}

export const uniqCI = (arr) => {
  const seen = new Set(); const out = [];
  arr.forEach((s) => { const k = s.trim().toLowerCase(); if (k && !seen.has(k)) { seen.add(k); out.push(s.trim()); } });
  return out;
};

// ---------- dates ----------
const pad = (n) => String(n).padStart(2, '0');
export const toLocalInput = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
export const fromLocalInput = (v) => (v ? new Date(v).toISOString() : null);
export const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const monthKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
export const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const DAY = 86400e3;

export const fmtDate = (iso, opts = { weekday: 'short', month: 'short', day: 'numeric' }) => new Date(iso).toLocaleDateString('en-US', opts);
export const fmtTime = (iso) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
export const fmtLong = (d) => new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

export function fmtDur(ms) {
  if (ms == null || ms < 0) return '—';
  const mins = Math.round(ms / 60000);
  const d = Math.floor(mins / 1440), h = Math.floor((mins % 1440) / 60), m = mins % 60;
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  return `${m}m`;
}
export const durOf = (e) => (e.end ? new Date(e.end) - new Date(e.start) : null);

// Every calendar day an entry touches (ongoing = through today), capped at 14 days.
export function spanDays(e) {
  const s = startOfDay(new Date(e.start));
  const end = startOfDay(e.end ? new Date(e.end) : new Date());
  const out = [];
  for (let d = new Date(s), i = 0; d <= end && i < 14; d.setDate(d.getDate() + 1), i++) out.push(dayKey(d));
  return out;
}

export const sevLabel = (s) => (s >= 7 ? 'Severe' : s >= 4 ? 'Moderate' : 'Mild');
export const sevColor = (s) => (s >= 7 ? '#e5484d' : s >= 4 ? '#f08a4b' : '#e9c46a');

export function dayMap(entries) {
  const m = {};
  entries.forEach((e) => spanDays(e).forEach((k) => { (m[k] ||= []).push(e); }));
  return m;
}

// ---------- ranges & stats ----------
export const RANGES = [
  { k: '30', label: '30 days', days: 30 },
  { k: '90', label: '90 days', days: 90 },
  { k: '180', label: '6 months', days: 182 },
  { k: '365', label: '1 year', days: 365 },
  { k: 'all', label: 'All', days: null },
];

export function rangeBounds(k, entries) {
  const to = Date.now();
  const r = RANGES.find((x) => x.k === k) || RANGES[1];
  if (r.days) return { from: startOfDay(new Date(to - (r.days - 1) * DAY)).getTime(), to };
  const earliest = entries.reduce((min, e) => Math.min(min, +new Date(e.start)), to);
  return { from: startOfDay(new Date(earliest)).getTime(), to };
}

function countBy(list, field, n) {
  const c = {};
  list.forEach((e) => (e[field] || []).forEach((v) => { c[v] = (c[v] || 0) + 1; }));
  return Object.entries(c).map(([label, count]) => ({ label, count, pct: n ? count / n : 0 })).sort((a, b) => b.count - a.count);
}

export function computeStats(entries, from, to) {
  const list = entries.filter((e) => { const s = +new Date(e.start); return s >= from && s <= to; });
  const n = list.length;
  const days = new Set();
  const fromKey = dayKey(new Date(from)), toKey = dayKey(new Date(to));
  const monthly = {};
  list.forEach((e) => {
    const mk = monthKey(new Date(e.start));
    const mo = (monthly[mk] ||= { key: mk, migraines: 0, days: new Set(), sevSum: 0 });
    mo.migraines++; mo.sevSum += e.severity;
    spanDays(e).forEach((k) => { if (k >= fromKey && k <= toKey) { days.add(k); mo.days.add(k); } });
  });
  const done = list.filter((e) => e.end);
  const avgDur = done.length ? done.reduce((s, e) => s + durOf(e), 0) / done.length : null;
  const avgSev = n ? list.reduce((s, e) => s + e.severity, 0) / n : null;
  const months = Math.max(1, (to - from) / (30.44 * DAY));

  const meds = {};
  list.forEach((e) => (e.meds || []).forEach((m) => {
    const k = m.name.trim().toLowerCase(); if (!k) return;
    const o = (meds[k] ||= { name: m.name.trim(), uses: 0, rated: 0, none: 0, some: 0, full: 0 });
    o.uses++;
    if (m.relief) { o.rated++; o[m.relief]++; }
  }));

  const dow = [0, 0, 0, 0, 0, 0, 0];
  const tod = { Night: 0, Morning: 0, Afternoon: 0, Evening: 0 };
  list.forEach((e) => {
    const d = new Date(e.start); dow[d.getDay()]++;
    const h = d.getHours();
    tod[h < 6 ? 'Night' : h < 12 ? 'Morning' : h < 18 ? 'Afternoon' : 'Evening']++;
  });

  return {
    list, n, migraineDays: days.size, perMonth: days.size / months, avgSev, avgDur,
    severe: list.filter((e) => e.severity >= 7).length,
    triggers: countBy(list, 'triggers', n),
    symptoms: countBy(list, 'symptoms', n),
    locations: countBy(list, 'locations', n),
    meds: Object.values(meds).sort((a, b) => b.uses - a.uses),
    dow, tod,
    monthly: Object.values(monthly).sort((a, b) => a.key.localeCompare(b.key))
      .map((m) => ({ key: m.key, migraines: m.migraines, days: m.days.size, avgSev: m.sevSum / m.migraines })),
  };
}

export function daysSince(entries) {
  if (!entries.length) return null;
  if (entries.some((e) => !e.end)) return 0;
  const lastEnd = entries.reduce((max, e) => Math.max(max, +new Date(e.end)), 0);
  return Math.round((startOfDay(new Date()) - startOfDay(new Date(lastEnd))) / DAY);
}

// ---------- backup ----------
export function buildBackup(data, profileId) {
  const profiles = profileId ? data.profiles.filter((p) => p.id === profileId) : data.profiles;
  const ids = new Set(profiles.map((p) => p.id));
  return { app: 'migraine', version: 1, exportedAt: new Date().toISOString(), profiles, entries: data.entries.filter((e) => ids.has(e.profileId)) };
}

export function mergeImport(d, payload) {
  if (!payload || payload.app !== 'migraine' || !Array.isArray(payload.entries) || !Array.isArray(payload.profiles)) {
    throw new Error("That file isn't a Migraine backup.");
  }
  const profiles = [...d.profiles];
  let profilesAdded = 0;
  payload.profiles.forEach((p) => {
    if (!p || !p.id || !p.name) return;
    const i = profiles.findIndex((x) => x.id === p.id);
    if (i < 0) { profiles.push({ customSymptoms: [], customTriggers: [], savedMeds: [], ...p }); profilesAdded++; }
    else {
      const x = profiles[i];
      profiles[i] = {
        ...x,
        customSymptoms: uniqCI([...(x.customSymptoms || []), ...(p.customSymptoms || [])]),
        customTriggers: uniqCI([...(x.customTriggers || []), ...(p.customTriggers || [])]),
        savedMeds: uniqCI([...(x.savedMeds || []), ...(p.savedMeds || [])]),
      };
    }
  });
  const known = new Set(profiles.map((p) => p.id));
  const entries = [...d.entries];
  let added = 0, updated = 0;
  payload.entries.forEach((e) => {
    if (!e || !e.id || !e.start || !known.has(e.profileId)) return;
    const clean = { locations: [], symptoms: [], triggers: [], meds: [], notes: '', ...e };
    const i = entries.findIndex((x) => x.id === e.id);
    if (i < 0) { entries.push(clean); added++; }
    else if (new Date(e.updatedAt || 0) > new Date(entries[i].updatedAt || 0)) { entries[i] = clean; updated++; }
  });
  return {
    data: { ...d, profiles, entries, activeProfileId: d.activeProfileId || profiles[0]?.id || null },
    added, updated, profilesAdded,
  };
}

export async function shareOrDownload(blob, filename) {
  try {
    const file = new File([blob], filename, { type: blob.type });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: filename });
      return 'shared';
    }
  } catch (err) {
    if (err && err.name === 'AbortError') return 'cancelled';
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return 'downloaded';
}

// ---------- Scriptable widget hand-off ----------
// Builds a tiny summary (no notes, meds or triggers) and hands it to Scriptable by URL.
export const WIDGET_SCRIPT = 'Migraine Widget';
export function widgetPayload(data) {
  const today = startOfDay(new Date());
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1).getTime();
  return {
    v: 1, at: new Date().toISOString(),
    profiles: data.profiles.map((p) => {
      const es = data.entries.filter((e) => e.profileId === p.id);
      const dm = dayMap(es);
      let heat = '';
      for (let i = 34; i >= 0; i--) {
        const k = dayKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() - i));
        heat += dm[k] ? String(Math.min(9, Math.max(...dm[k].map((e) => e.severity)))) : '0';
      }
      const ms = computeStats(es, monthStart, Date.now());
      const ended = es.filter((e) => e.end);
      const lastEnd = ended.length ? new Date(Math.max(...ended.map((e) => +new Date(e.end)))).toISOString() : null;
      return { name: p.name, color: p.color, lastEnd, ongoing: es.some((e) => !e.end), monthDays: ms.migraineDays, monthCount: ms.n, heat };
    }),
  };
}
export const widgetUrl = (data) =>
  `scriptable:///run?scriptName=${encodeURIComponent(WIDGET_SCRIPT)}&data=${encodeURIComponent(JSON.stringify(widgetPayload(data)))}`;
