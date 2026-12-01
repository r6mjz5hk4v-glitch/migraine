// Data, dates, stats — no React in here.

export const KEY = 'migraine-v1';
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export const SYMPTOMS = ['Nausea', 'Vomiting', 'Aura', 'Light sensitivity', 'Sound sensitivity', 'GI discomfort', 'Dizziness', 'Neck pain', 'Fatigue', 'Brain fog', 'Blurred vision'];
export const TRIGGERS = ['Sleep', 'Nap', 'Dehydration', 'Weather', 'Blood sugar', 'Screens', 'Alcohol', 'Travel', 'Exercise/Play', 'Sun', 'Stress', 'Skipped meal', 'Caffeine', 'Vaping'];
export const LOCATIONS = ['Left side', 'Right side', 'Both sides', 'Forehead', 'Behind left eye', 'Behind right eye', 'Temples', 'Back of head', 'Neck'];
export const COLORS = ['#7a9bb8', '#9bb87a', '#d8736f', '#a98fd8', '#d8b46f', '#6fd8d0'];
export const SEV_COLORS = ['#5b8a72', '#6e9168', '#84985c', '#9c9b50', '#b29a47', '#c08f41', '#c97d3d', '#ce663c', '#cd4b3f', '#c52f45'];
export const LINE_PALETTE = ['#6f9fd8', '#d8736f', '#a98fd8', '#7fc0a0', '#d8b46f', '#6fd8d0', '#d86fb8', '#9d9a93'];
export const ER_COLOR = '#c52f45';
export const RELIEF = [
  { v: null, label: 'Not yet' },
  { v: 'none', label: 'None' },
  { v: 'some', label: 'Some' },
  { v: 'full', label: 'Full' },
];

export const sevColor = (s) => SEV_COLORS[Math.min(10, Math.max(1, Math.round(s))) - 1];
export const sevLabel = (s) => (s >= 7 ? 'Severe' : s >= 4 ? 'Moderate' : 'Mild');
export const isPain = (e) => e.severity != null;

export const emptyData = () => ({
  version: 2,
  profiles: [],
  activeProfileId: null,
  entries: [],
  meds: [],
  settings: { lastBackupAt: null, installDismissed: false, lastWidgetSyncAt: null },
});

export const uniqCI = (arr) => {
  const seen = new Set(); const out = [];
  arr.forEach((s) => { const k = String(s || '').trim().toLowerCase(); if (k && !seen.has(k)) { seen.add(k); out.push(String(s).trim()); } });
  return out;
};

// v1 entries had start/end and per-med dose/time; v2 is one timestamp.
export function migrateEntry(e) {
  const time = e.time || e.start || new Date().toISOString();
  return {
    id: e.id || uid(),
    profileId: e.profileId,
    time,
    severity: e.severity == null || e.severity === '' ? null : Number(e.severity),
    locations: e.locations || [],
    symptoms: e.symptoms || [],
    triggers: e.triggers || [],
    meds: (e.meds || [])
      .map((m) => (typeof m === 'string' ? { name: m, relief: null } : { name: m.name, relief: m.relief ?? null }))
      .filter((m) => m.name && m.name.trim()),
    er: !!e.er,
    reliefSkipped: !!e.reliefSkipped,
    notes: e.notes || '',
    createdAt: e.createdAt || time,
    updatedAt: e.updatedAt || e.createdAt || time,
  };
}

export function migrateData(d) {
  const base = emptyData();
  const out = { ...base, ...d, settings: { ...base.settings, ...(d.settings || {}) } };
  out.entries = (d.entries || []).map(migrateEntry);
  if (!Array.isArray(d.meds)) {
    const names = uniqCI([...(d.profiles || []).flatMap((p) => p.savedMeds || []), ...out.entries.flatMap((e) => e.meds.map((m) => m.name))]);
    out.meds = names.map((name) => ({ name, type: 'acute' }));
  }
  out.version = 2;
  return out;
}

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return migrateData(JSON.parse(raw));
  } catch (e) { /* fall through */ }
  return emptyData();
}
export function save(d) {
  try { localStorage.setItem(KEY, JSON.stringify(d)); return true; } catch (e) { return false; }
}

export const newProfile = (name, i) => ({
  id: uid(), name: name.trim(), color: COLORS[i % COLORS.length],
  customSymptoms: [], customTriggers: [], createdAt: new Date().toISOString(),
});

export function newEntry(profileId, fields = {}) {
  const now = new Date().toISOString();
  return {
    id: uid(), profileId, time: now, severity: null, locations: [], symptoms: [], triggers: [], meds: [],
    er: false, reliefSkipped: false, notes: '', createdAt: now, updatedAt: now, ...fields,
  };
}

export const medType = (meds, name) => (meds.find((m) => m.name.toLowerCase() === String(name).toLowerCase())?.type) || 'acute';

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
export const ts = (e) => +new Date(e.time);

export const fmtDate = (iso, opts = { weekday: 'short', month: 'short', day: 'numeric' }) => new Date(iso).toLocaleDateString('en-US', opts);
export const fmtTime = (iso) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
export const fmtLong = (d) => new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
export const monthLabel = (k, opts = { month: 'short' }) => { const [y, m] = k.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('en-US', opts); };

export function monthKeys(from, to) {
  const out = [];
  const a = new Date(from), b = new Date(to);
  for (let d = new Date(a.getFullYear(), a.getMonth(), 1); d <= b; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) out.push(monthKey(d));
  return out;
}

export function dayMap(entries) {
  const m = {};
  entries.filter(isPain).forEach((e) => { const k = dayKey(new Date(e.time)); (m[k] ||= []).push(e); });
  return m;
}

// ---------- ranges & stats ----------
export const RANGES = [
  { k: '30', label: '30 days', days: 30 },
  { k: '90', label: '90 days', days: 90 },
  { k: '180', label: '6 mo', days: 182 },
  { k: '365', label: '1 year', days: 365 },
  { k: 'all', label: 'All', days: null },
];

export function rangeBounds(k, entries) {
  const to = Date.now();
  const r = RANGES.find((x) => x.k === k) || RANGES[3];
  if (r.days) { const t = new Date(); return { from: new Date(t.getFullYear(), t.getMonth(), t.getDate() - (r.days - 1)).getTime(), to }; }
  const earliest = entries.reduce((min, e) => Math.min(min, ts(e)), to);
  return { from: startOfDay(new Date(earliest)).getTime(), to };
}
export const monthsIn = (from, to) => Math.max(1, (to - from) / (30.44 * DAY));

// Cross-filter: apply every active filter except the chart's own dimension.
export function crossFilter(list, f, except) {
  return list.filter((e) =>
    (except === 'month' || !f.month || monthKey(new Date(e.time)) === f.month) &&
    (except === 'trigger' || !f.trigger || e.triggers.includes(f.trigger)) &&
    (except === 'med' || !f.med || (f.med === 'ER' ? e.er : e.meds.some((m) => m.name === f.med))) &&
    (except === 'location' || !f.location || e.locations.includes(f.location)) &&
    (except === 'symptom' || !f.symptom || e.symptoms.includes(f.symptom)));
}

export function countBy(list, field) {
  const c = {};
  list.forEach((e) => (e[field] || []).forEach((v) => { c[v] = (c[v] || 0) + 1; }));
  return Object.entries(c).map(([label, count]) => ({ label, count, pct: list.length ? count / list.length : 0 })).sort((a, b) => b.count - a.count);
}

export function medStats(list, meds) {
  const o = {};
  list.forEach((e) => e.meds.forEach((m) => {
    const k = m.name.trim().toLowerCase();
    const r = (o[k] ||= { name: m.name.trim(), type: medType(meds, m.name), uses: 0, rated: 0, none: 0, some: 0, full: 0 });
    r.uses++;
    if (m.relief) { r.rated++; r[m.relief]++; }
  }));
  return Object.values(o).sort((a, b) => b.uses - a.uses);
}

export function computeStats(list, meds, months) {
  const pain = list.filter(isPain);
  const n = pain.length;
  const days = new Set(pain.map((e) => dayKey(new Date(e.time))));
  const acuteDays = new Set(list.filter((e) => e.meds.some((m) => medType(meds, m.name) === 'acute')).map((e) => dayKey(new Date(e.time))));
  const dow = [0, 0, 0, 0, 0, 0, 0];
  const tod = { 'Night (12–6a)': 0, 'Morning (6a–12p)': 0, 'Afternoon (12–6p)': 0, 'Evening (6p–12a)': 0 };
  const todKeys = Object.keys(tod);
  pain.forEach((e) => { const d = new Date(e.time); dow[d.getDay()]++; tod[todKeys[Math.floor(d.getHours() / 6)]]++; });
  const monthly = {};
  pain.forEach((e) => {
    const k = monthKey(new Date(e.time));
    const m = (monthly[k] ||= { key: k, n: 0, days: new Set(), sevSum: 0 });
    m.n++; m.sevSum += e.severity; m.days.add(dayKey(new Date(e.time)));
  });
  return {
    list, pain, n,
    headacheDays: days.size,
    perMonth: n / months,
    daysPerMonth: days.size / months,
    avgSev: n ? pain.reduce((s, e) => s + e.severity, 0) / n : null,
    maxSev: n ? Math.max(...pain.map((e) => e.severity)) : null,
    mild: pain.filter((e) => e.severity <= 3).length,
    moderate: pain.filter((e) => e.severity >= 4 && e.severity <= 6).length,
    severe: pain.filter((e) => e.severity >= 7).length,
    er: list.filter((e) => e.er).length,
    acuteDays: acuteDays.size,
    acutePerMonth: acuteDays.size / months,
    triggers: countBy(pain, 'triggers'),
    symptoms: countBy(pain, 'symptoms'),
    locations: countBy(pain, 'locations'),
    meds: medStats(list, meds),
    dow, tod,
    monthly: Object.values(monthly).sort((a, b) => a.key.localeCompare(b.key)).map((m) => ({ key: m.key, n: m.n, days: m.days.size, avgSev: m.sevSum / m.n })),
  };
}

export function lastPain(entries) {
  const p = entries.filter(isPain);
  return p.length ? p.reduce((a, b) => (ts(a) > ts(b) ? a : b)) : null;
}
export function daysSince(entries) {
  const l = lastPain(entries);
  if (!l) return null;
  return Math.round((startOfDay(new Date()) - startOfDay(new Date(l.time))) / DAY);
}

// ---------- backup ----------
export function buildBackup(data, profileId) {
  const profiles = profileId ? data.profiles.filter((p) => p.id === profileId) : data.profiles;
  const ids = new Set(profiles.map((p) => p.id));
  return { app: 'migraine', version: 2, exportedAt: new Date().toISOString(), profiles, meds: data.meds, entries: data.entries.filter((e) => ids.has(e.profileId)) };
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
    if (i < 0) { profiles.push({ customSymptoms: [], customTriggers: [], ...p }); profilesAdded++; }
    else {
      const x = profiles[i];
      profiles[i] = {
        ...x,
        customSymptoms: uniqCI([...(x.customSymptoms || []), ...(p.customSymptoms || [])]),
        customTriggers: uniqCI([...(x.customTriggers || []), ...(p.customTriggers || [])]),
      };
    }
  });
  const meds = [...(d.meds || [])];
  (payload.meds || []).forEach((m) => { if (m && m.name && !meds.some((x) => x.name.toLowerCase() === m.name.toLowerCase())) meds.push({ name: m.name, type: m.type === 'preventive' ? 'preventive' : 'acute' }); });
  const known = new Set(profiles.map((p) => p.id));
  const entries = [...d.entries];
  let added = 0, updated = 0;
  payload.entries.forEach((raw) => {
    if (!raw || !raw.id || !(raw.time || raw.start) || !known.has(raw.profileId)) return;
    const e = migrateEntry(raw);
    e.meds.forEach((m) => { if (!meds.some((x) => x.name.toLowerCase() === m.name.toLowerCase())) meds.push({ name: m.name, type: 'acute' }); });
    const i = entries.findIndex((x) => x.id === e.id);
    if (i < 0) { entries.push(e); added++; }
    else if (new Date(e.updatedAt || 0) > new Date(entries[i].updatedAt || 0)) { entries[i] = e; updated++; }
  });
  return {
    data: { ...d, profiles, meds, entries, activeProfileId: d.activeProfileId || profiles[0]?.id || null },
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
// Tiny summary only (no notes, meds or triggers), handed to Scriptable by URL.
export const WIDGET_SCRIPT = 'Migraine Widget';
export function widgetPayload(data) {
  const today = startOfDay(new Date());
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1).getTime();
  const months = [];
  for (let i = 5; i >= 0; i--) months.push(monthKey(new Date(today.getFullYear(), today.getMonth() - i, 1)));
  return {
    v: 1, at: new Date().toISOString(), months,
    profiles: data.profiles.map((p) => {
      const es = data.entries.filter((e) => e.profileId === p.id);
      const dm = dayMap(es);
      let heat = '', cnt = '';
      for (let i = 34; i >= 0; i--) {
        const k = dayKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() - i));
        cnt += dm[k] ? String(Math.min(9, dm[k].length)) : '0';
        if (!dm[k]) { heat += '0'; continue; }
        const mx = Math.max(...dm[k].map((e) => e.severity));
        heat += mx >= 10 ? 'a' : String(Math.max(1, mx));
      }
      const month = es.filter((e) => isPain(e) && ts(e) >= monthStart);
      const l = lastPain(es);
      // 26 rolling weeks ending today, oldest first: [headaches, worst pain]
      const weeks = [];
      for (let w = 25; w >= 0; w--) {
        const end = new Date(today.getFullYear(), today.getMonth(), today.getDate() - w * 7 + 1).getTime();
        const start = end - 7 * DAY;
        const inW = es.filter((e) => isPain(e) && ts(e) >= start && ts(e) < end);
        weeks.push([inW.length, inW.length ? Math.max(...inW.map((e) => e.severity)) : 0]);
      }
      const since30 = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 29).getTime();
      const acute30 = new Set(es.filter((e) => ts(e) >= since30 && e.meds.some((m) => medType(data.meds, m.name) === 'acute')).map((e) => dayKey(new Date(e.time)))).size;
      const sum = (a) => a.reduce((s, w) => s + w[0], 0);
      return {
        name: p.name, color: p.color, lastEnd: l ? new Date(l.time).toISOString() : null, ongoing: false,
        monthDays: new Set(month.map((e) => dayKey(new Date(e.time)))).size, monthCount: month.length, heat, cnt,
        weeks, cur90: sum(weeks.slice(13)), prev90: sum(weeks.slice(0, 13)), acute30,
        monthly: months.map((k) => es.filter((e) => isPain(e) && monthKey(new Date(e.time)) === k).length),
      };
    }),
  };
}
export const WIDGET_CLIP_MARK = 'MIGRAINE-WIDGET:';
// Path form (scriptable:///run/Name?...) is the one that hands query parameters to the script.
export const widgetUrl = (payload) =>
  `scriptable:///run/${encodeURIComponent(WIDGET_SCRIPT)}?sync=1&data=${encodeURIComponent(JSON.stringify(payload))}`;
