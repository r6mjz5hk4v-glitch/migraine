import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  SYMPTOMS, TRIGGERS, LOCATIONS, COLORS, RELIEF, RANGES,
  load, save, emptyData, newProfile, newEntry, uniqCI, uid,
  toLocalInput, fromLocalInput, dayKey, startOfDay, DAY,
  fmtDate, fmtTime, fmtLong, fmtDur, durOf, sevLabel, sevColor, dayMap,
  rangeBounds, computeStats, daysSince, buildBackup, mergeImport, shareOrDownload, widgetUrl,
} from './lib.js';
import { buildReport } from './pdf.js';

const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => window.navigator.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches;

// ---------- icons ----------
const Ico = ({ d, size = 22 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
);
const I = {
  log: <><path d="M12 5v14M5 12h14" /></>,
  cal: <><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>,
  bars: <><path d="M5 20V11M12 20V5M19 20v-6" /></>,
  doc: <><path d="M7 3h7l5 5v13H7z" /><path d="M14 3v5h5M10 13h6M10 17h6" /></>,
  gear: <><path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1" /><circle cx="15" cy="6" r="2" /><circle cx="9" cy="12" r="2" /><circle cx="17" cy="18" r="2" /></>,
  close: <><path d="M6 6l12 12M18 6L6 18" /></>,
  chev: <><path d="M9 6l6 6-6 6" /></>,
  back: <><path d="M15 6l-6 6 6 6" /></>,
  down: <><path d="M6 9l6 6 6-6" /></>,
};

// ---------- shared bits ----------
function Sheet({ title, onClose, children, footer, dismissable = true }) {
  return (
    <div className="overlay" onClick={dismissable ? onClose : undefined}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        <div className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><Ico d={I.close} /></button>
        </div>
        <div className="sheet-body">{children}</div>
        {footer && <div className="sheet-foot">{footer}</div>}
      </div>
    </div>
  );
}

function Seg({ options, value, onChange, small }) {
  return (
    <div className={`seg${small ? ' seg-sm' : ''}`}>
      {options.map((o) => (
        <button key={String(o.k)} className={value === o.k ? 'on' : ''} onClick={() => onChange(o.k)}>{o.label}</button>
      ))}
    </div>
  );
}

function Chips({ options, selected, onToggle, onAdd, addLabel = 'Add your own' }) {
  const [adding, setAdding] = useState(false);
  const [val, setVal] = useState('');
  const commit = () => { const v = val.trim(); if (v) onAdd(v); setVal(''); setAdding(false); };
  return (
    <div className="chips">
      {options.map((o) => (
        <button key={o} className={`chip${selected.includes(o) ? ' on' : ''}`} onClick={() => onToggle(o)}>{o}</button>
      ))}
      {onAdd && (adding ? (
        <input className="chip-input" autoFocus value={val} placeholder={addLabel} onChange={(e) => setVal(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setAdding(false); }} onBlur={commit} />
      ) : (
        <button className="chip chip-add" onClick={() => setAdding(true)}>+ {addLabel}</button>
      ))}
    </div>
  );
}

const SevPill = ({ s }) => <span className="sev" style={{ '--c': sevColor(s) }}>{s}<small>/10</small></span>;

function Bars({ items, empty = 'Nothing logged yet.', suffix }) {
  if (!items.length) return <p className="muted small">{empty}</p>;
  const max = Math.max(...items.map((i) => i.value), 1);
  return (
    <div className="bars">
      {items.map((i) => (
        <div className="bar-row" key={i.label}>
          <div className="bar-label">{i.label}</div>
          <div className="bar-track"><div className="bar-fill" style={{ width: `${(i.value / max) * 100}%`, background: i.color }} /></div>
          <div className="bar-val">{i.text ?? i.value}{suffix}</div>
        </div>
      ))}
    </div>
  );
}

// ---------- entry editor ----------
function Editor({ entry, profile, isNew, onSave, onDelete, onClose, updateProfile }) {
  const [e, setE] = useState(entry);
  const [ongoing, setOngoing] = useState(!entry.end);
  const [err, setErr] = useState('');
  const set = (k, v) => setE((x) => ({ ...x, [k]: v }));
  const toggle = (k, v) => setE((x) => ({ ...x, [k]: x[k].includes(v) ? x[k].filter((y) => y !== v) : [...x[k], v] }));
  const addCustom = (listKey, field, v) => {
    const cur = profile[listKey] || [];
    const all = field === 'symptoms' ? SYMPTOMS : TRIGGERS;
    const existing = [...all, ...cur].find((o) => o.toLowerCase() === v.toLowerCase());
    if (!existing) updateProfile(profile.id, { [listKey]: [...cur, v] });
    const label = existing || v;
    setE((x) => ({ ...x, [field]: x[field].includes(label) ? x[field] : [...x[field], label] }));
  };
  const setMed = (id, patch) => setE((x) => ({ ...x, meds: x.meds.map((m) => (m.id === id ? { ...m, ...patch } : m)) }));
  const addMed = (name = '') => setE((x) => ({ ...x, meds: [...x.meds, { id: uid(), name, dose: '', time: new Date().toISOString(), relief: null }] }));

  const doSave = () => {
    const out = { ...e, end: ongoing ? null : e.end, meds: e.meds.filter((m) => m.name.trim()), updatedAt: new Date().toISOString() };
    if (!out.start) return setErr('Needs a start time.');
    if (!ongoing && !out.end) return setErr('Add an end time, or switch on "Still going."');
    if (out.end && new Date(out.end) < new Date(out.start)) return setErr('It ended before it started. Impressive, but no.');
    onSave(out);
  };

  const saved = profile.savedMeds || [];
  const quickMeds = saved.filter((n) => !e.meds.some((m) => m.name.trim().toLowerCase() === n.toLowerCase())).slice(0, 6);

  return (
    <Sheet title={isNew ? 'Log a migraine' : 'Edit migraine'} onClose={onClose} dismissable={false}
      footer={<>
        {err && <p className="err">{err}</p>}
        <div className="row gap">
          {!isNew && <button className="btn ghost danger" onClick={() => { if (window.confirm('Delete this migraine?')) onDelete(e.id); }}>Delete</button>}
          <button className="btn primary grow" onClick={doSave}>Save</button>
        </div>
      </>}>
      <section className="field">
        <label>Started</label>
        <input type="datetime-local" value={toLocalInput(e.start)} onChange={(ev) => set('start', fromLocalInput(ev.target.value))} />
      </section>
      <section className="field">
        <div className="row between">
          <label>Ended</label>
          <label className="switch">
            <input type="checkbox" checked={ongoing} onChange={(ev) => { setOngoing(ev.target.checked); if (!ev.target.checked && !e.end) set('end', new Date().toISOString()); }} />
            <span>Still going</span>
          </label>
        </div>
        {!ongoing && <input type="datetime-local" value={toLocalInput(e.end)} onChange={(ev) => set('end', fromLocalInput(ev.target.value))} />}
        {!ongoing && e.end && <p className="muted small">Lasted {fmtDur(durOf(e))}</p>}
      </section>
      <section className="field">
        <div className="row between">
          <label>Worst pain</label>
          <span className="sev-big" style={{ color: sevColor(e.severity) }}>{e.severity}<small> {sevLabel(e.severity)}</small></span>
        </div>
        <input type="range" min="1" max="10" step="1" value={e.severity} onChange={(ev) => set('severity', Number(ev.target.value))}
          style={{ '--c': sevColor(e.severity), '--p': `${((e.severity - 1) / 9) * 100}%` }} className="range" />
        <div className="row between muted tiny"><span>1 mild</span><span>10 worst ever</span></div>
      </section>
      <section className="field">
        <label>Where</label>
        <Chips options={LOCATIONS} selected={e.locations} onToggle={(v) => toggle('locations', v)} />
      </section>
      <section className="field">
        <label>Symptoms</label>
        <Chips options={[...SYMPTOMS, ...(profile.customSymptoms || [])]} selected={e.symptoms} onToggle={(v) => toggle('symptoms', v)} onAdd={(v) => addCustom('customSymptoms', 'symptoms', v)} />
      </section>
      <section className="field">
        <label>Possible triggers</label>
        <Chips options={[...TRIGGERS, ...(profile.customTriggers || [])]} selected={e.triggers} onToggle={(v) => toggle('triggers', v)} onAdd={(v) => addCustom('customTriggers', 'triggers', v)} />
      </section>
      <section className="field">
        <label>Medications</label>
        {e.meds.map((m) => (
          <div className="med" key={m.id}>
            <div className="row gap">
              <input className="grow" placeholder="Name" value={m.name} list={`meds-${profile.id}`} onChange={(ev) => setMed(m.id, { name: ev.target.value })} />
              <input className="dose" placeholder="Dose" value={m.dose} onChange={(ev) => setMed(m.id, { dose: ev.target.value })} />
              <button className="icon-btn" aria-label="Remove medication" onClick={() => setE((x) => ({ ...x, meds: x.meds.filter((y) => y.id !== m.id) }))}><Ico d={I.close} size={18} /></button>
            </div>
            <div className="row gap center">
              <span className="muted small">Taken</span>
              <input type="datetime-local" className="grow" value={toLocalInput(m.time)} onChange={(ev) => setMed(m.id, { time: fromLocalInput(ev.target.value) })} />
            </div>
            <div className="row gap center">
              <span className="muted small">Relief</span>
              <Seg small options={RELIEF.map((r) => ({ k: r.v, label: r.label }))} value={m.relief} onChange={(v) => setMed(m.id, { relief: v })} />
            </div>
          </div>
        ))}
        <datalist id={`meds-${profile.id}`}>{saved.map((n) => <option key={n} value={n} />)}</datalist>
        <div className="chips">
          {quickMeds.map((n) => <button key={n} className="chip" onClick={() => addMed(n)}>+ {n}</button>)}
          <button className="chip chip-add" onClick={() => addMed()}>+ Add medication</button>
        </div>
      </section>
      <section className="field">
        <label>Notes</label>
        <textarea rows="3" placeholder="Anything else worth remembering" value={e.notes} onChange={(ev) => set('notes', ev.target.value)} />
      </section>
    </Sheet>
  );
}

// ---------- entry card ----------
function EntryCard({ e, onClick }) {
  const meds = (e.meds || []).map((m) => m.name).join(', ');
  const tags = [...(e.triggers || [])].slice(0, 3).join(' · ');
  return (
    <button className="card entry" onClick={onClick}>
      <div className="entry-main">
        <div className="entry-date">{fmtDate(e.start)}</div>
        <div className="muted small">{fmtTime(e.start)} · {e.end ? fmtDur(durOf(e)) : <span className="live">ongoing</span>}</div>
        {(meds || tags) && <div className="muted tiny ellip">{[meds && `💊 ${meds}`, tags].filter(Boolean).join('  ·  ')}</div>}
      </div>
      <SevPill s={e.severity} />
    </button>
  );
}

// ---------- screens ----------
function LogScreen({ entries, data, onNew, onEdit, onEnd, onBackup, onDismissInstall, onWidget }) {
  const ongoing = entries.filter((e) => !e.end);
  const since = daysSince(entries);
  const showInstall = isIOS && !isStandalone() && !data.settings.installDismissed;
  const lb = data.settings.lastBackupAt;
  const needBackup = data.entries.length > 0 && (!lb || Date.now() - new Date(lb) > 14 * DAY);
  const [all, setAll] = useState(false);
  const shown = all ? entries : entries.slice(0, 12);

  return (
    <div className="screen">
      {showInstall && (
        <div className="banner">
          <div><b>Add this to your Home Screen.</b> Tap Share, then "Add to Home Screen." Safari can clear saved data for sites you don't visit, but Home Screen apps keep theirs.</div>
          <button className="link" onClick={onDismissInstall}>Got it</button>
        </div>
      )}
      {needBackup && !showInstall && (
        <div className="banner warn">
          <div><b>{lb ? `Last backup ${Math.floor((Date.now() - new Date(lb)) / DAY)} days ago.` : 'No backup yet.'}</b> Your log lives only on this phone.</div>
          <button className="link" onClick={onBackup}>Back up</button>
        </div>
      )}

      <div className="hero">
        {ongoing.length ? (
          <div className="hero-num live">Migraine in progress</div>
        ) : since == null ? (
          <div className="hero-num">Nothing logged yet</div>
        ) : (
          <>
            <div className="hero-num">{since}<span> day{since === 1 ? '' : 's'}</span></div>
            <div className="muted">since the last migraine</div>
          </>
        )}
      </div>

      {ongoing.map((e) => (
        <div className="card ongoing" key={e.id}>
          <div className="row between center">
            <div>
              <div className="entry-date">Started {fmtTime(e.start)}{dayKey(new Date(e.start)) !== dayKey(new Date()) ? `, ${fmtDate(e.start)}` : ''}</div>
              <div className="muted small">{fmtDur(Date.now() - new Date(e.start))} so far</div>
            </div>
            <SevPill s={e.severity} />
          </div>
          <div className="row gap">
            <button className="btn ghost grow" onClick={() => onEdit(e)}>Update</button>
            <button className="btn primary grow" onClick={() => onEnd(e)}>It's over</button>
          </div>
        </div>
      ))}

      <button className="btn big primary" onClick={() => onNew(true)}>Migraine starting now</button>
      <button className="btn ghost wide" onClick={() => onNew(false)}>Log a past migraine</button>

      {entries.length > 0 && <h3 className="h3">Recent</h3>}
      {shown.map((e) => <EntryCard key={e.id} e={e} onClick={() => onEdit(e)} />)}
      {entries.length > 12 && <button className="link center-block" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${entries.length}`}</button>}

      {isIOS && data.entries.length > 0 && (
        <button className="link center-block small" onClick={onWidget}>Update Scriptable widget</button>
      )}
    </div>
  );
}

function Heatmap({ dm }) {
  const today = startOfDay(new Date());
  const weeks = 26;
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - today.getDay() - (weeks - 1) * 7);
  const cols = [];
  const monthLabels = [];
  for (let w = 0; w < weeks; w++) {
    const col = [];
    for (let d = 0; d < 7; d++) {
      const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + w * 7 + d);
      const k = dayKey(date);
      const es = dm[k];
      const future = date > today;
      col.push(<div key={d} className="hm-cell" title={k}
        style={{ background: future ? 'transparent' : es ? sevColor(Math.max(...es.map((e) => e.severity))) : 'var(--empty)' }} />);
      if (d === 0 && date.getDate() <= 7) monthLabels.push({ w, label: date.toLocaleDateString('en-US', { month: 'short' }) });
    }
    cols.push(<div key={w} className="hm-col">{col}</div>);
  }
  return (
    <div className="card">
      <div className="row between"><b>Last 6 months</b><span className="muted tiny">each square = 1 day</span></div>
      <div className="hm-months" style={{ gridTemplateColumns: `repeat(${weeks}, 1fr)` }}>
        {monthLabels.map((m) => <span key={m.w} style={{ gridColumn: m.w + 1 }}>{m.label}</span>)}
      </div>
      <div className="hm">{cols}</div>
      <Legend />
    </div>
  );
}

const Legend = () => (
  <div className="legend">
    <span><i style={{ background: 'var(--empty)' }} />None</span>
    <span><i style={{ background: sevColor(2) }} />Mild</span>
    <span><i style={{ background: sevColor(5) }} />Moderate</span>
    <span><i style={{ background: sevColor(8) }} />Severe</span>
  </div>
);

function CalendarScreen({ entries, onEdit }) {
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [sel, setSel] = useState(null);
  const dm = useMemo(() => dayMap(entries), [entries]);
  const y = month.getFullYear(), m = month.getMonth();
  const first = month.getDay(), dim = new Date(y, m + 1, 0).getDate();
  const todayK = dayKey(new Date());
  const cells = [];
  for (let i = 0; i < first; i++) cells.push(<div key={`b${i}`} />);
  let mDays = 0;
  for (let d = 1; d <= dim; d++) {
    const k = dayKey(new Date(y, m, d));
    const es = dm[k];
    if (es) mDays++;
    const s = es ? Math.max(...es.map((e) => e.severity)) : 0;
    cells.push(
      <button key={k} className={`cal-day${k === todayK ? ' today' : ''}${sel === k ? ' sel' : ''}`} onClick={() => setSel(sel === k ? null : k)}
        style={es ? { background: `${sevColor(s)}2e`, borderColor: sevColor(s) } : undefined}>
        <span>{d}</span>{es && <i style={{ background: sevColor(s) }} />}
      </button>,
    );
  }
  const started = entries.filter((e) => { const d = new Date(e.start); return d.getFullYear() === y && d.getMonth() === m; });
  const selEntries = sel ? dm[sel] || [] : [];

  return (
    <div className="screen">
      <Heatmap dm={dm} />
      <div className="card">
        <div className="row between center">
          <button className="icon-btn" aria-label="Previous month" onClick={() => { setMonth(new Date(y, m - 1, 1)); setSel(null); }}><Ico d={I.back} /></button>
          <b>{month.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</b>
          <button className="icon-btn" aria-label="Next month" onClick={() => { setMonth(new Date(y, m + 1, 1)); setSel(null); }}><Ico d={I.chev} /></button>
        </div>
        <div className="cal-head">{['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => <span key={i}>{d}</span>)}</div>
        <div className="cal">{cells}</div>
        <div className="muted small center-text">
          {mDays} migraine day{mDays === 1 ? '' : 's'} · {started.length} migraine{started.length === 1 ? '' : 's'}
          {started.length > 0 && ` · avg severity ${(started.reduce((s, e) => s + e.severity, 0) / started.length).toFixed(1)}`}
        </div>
      </div>
      {sel && (
        <>
          <h3 className="h3">{fmtDate(sel + 'T12:00', { weekday: 'long', month: 'long', day: 'numeric' })}</h3>
          {selEntries.length ? selEntries.map((e) => <EntryCard key={e.id} e={e} onClick={() => onEdit(e)} />) : <p className="muted small">Clear day. 🎉</p>}
        </>
      )}
    </div>
  );
}

function PatternsScreen({ entries }) {
  const [rk, setRk] = useState('90');
  const { from, to } = rangeBounds(rk, entries);
  const st = useMemo(() => computeStats(entries, from, to), [entries, from, to]);
  const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const toBars = (arr) => arr.slice(0, 8).map((t) => ({ label: t.label, value: t.count, text: `${t.count} · ${Math.round(t.pct * 100)}%` }));

  return (
    <div className="screen">
      <Seg options={RANGES.map((r) => ({ k: r.k, label: r.label }))} value={rk} onChange={setRk} small />
      <div className="tiles">
        <div className="tile"><span>Migraines</span><b>{st.n}</b></div>
        <div className="tile"><span>Migraine days</span><b>{st.migraineDays}</b></div>
        <div className="tile"><span>Days / month</span><b>{st.perMonth.toFixed(1)}</b></div>
        <div className="tile"><span>Avg severity</span><b>{st.avgSev == null ? '—' : st.avgSev.toFixed(1)}</b></div>
        <div className="tile"><span>Avg length</span><b>{fmtDur(st.avgDur)}</b></div>
        <div className="tile"><span>Severe (7+)</span><b>{st.severe}</b></div>
      </div>
      {st.n === 0 ? <p className="muted center-text">No migraines in this range. Long may it last.</p> : (
        <>
          <div className="card"><b>Logged triggers</b><Bars items={toBars(st.triggers)} empty="No triggers tagged yet." /></div>
          <div className="card"><b>Symptoms</b><Bars items={toBars(st.symptoms)} empty="No symptoms tagged yet." /></div>
          <div className="card">
            <b>Medications</b>
            <Bars empty="No medications logged yet." items={st.meds.slice(0, 8).map((m) => ({
              label: m.name, value: m.rated ? (m.some + m.full) / m.rated : 0, color: 'var(--good)',
              text: m.rated ? `${Math.round(((m.some + m.full) / m.rated) * 100)}% helped` : `${m.uses}× unrated`,
            }))} />
            {st.meds.length > 0 && <p className="muted tiny">Share of rated doses with some or full relief.</p>}
          </div>
          <div className="card"><b>Where it hurts</b><Bars items={toBars(st.locations)} empty="No locations tagged yet." /></div>
          <div className="card">
            <b>Day of week</b>
            <div className="cols">
              {st.dow.map((v, i) => (
                <div key={i} className="col"><div className="col-bar" style={{ height: `${(v / Math.max(...st.dow, 1)) * 100}%` }} /><span>{DOW[i][0]}</span><small>{v}</small></div>
              ))}
            </div>
          </div>
          <div className="card"><b>Time it started</b><Bars items={Object.entries(st.tod).map(([label, value]) => ({ label, value }))} /></div>
          <p className="muted tiny">These counts show what was logged alongside migraines, not proof of cause. The more consistently triggers get tagged, the more useful this gets.</p>
        </>
      )}
    </div>
  );
}

function ReportScreen({ profile, entries, flash }) {
  const [rk, setRk] = useState('90');
  const [notes, setNotes] = useState(true);
  const [busy, setBusy] = useState(false);
  const { from, to } = rangeBounds(rk, entries);
  const st = useMemo(() => computeStats(entries, from, to), [entries, from, to]);
  const go = async () => {
    setBusy(true);
    try {
      const blob = buildReport({ profile, stats: st, from, to, includeNotes: notes });
      const name = `migraine-report-${profile.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-${dayKey(new Date())}.pdf`;
      const r = await shareOrDownload(blob, name);
      if (r === 'downloaded') flash('Report saved.');
    } catch (e) { flash('Could not build the PDF. Try again.'); }
    setBusy(false);
  };
  return (
    <div className="screen">
      <div className="card">
        <b>Doctor report for {profile.name}</b>
        <p className="muted small">A PDF summary with monthly counts, medications and how well they worked, triggers, symptoms, and the full log. Share it, print it, or open it at the appointment.</p>
        <label className="lbl">Covering</label>
        <Seg options={RANGES.map((r) => ({ k: r.k, label: r.label }))} value={rk} onChange={setRk} small />
        <label className="switch mt">
          <input type="checkbox" checked={notes} onChange={(e) => setNotes(e.target.checked)} />
          <span>Include notes</span>
        </label>
        <div className="summary">
          <div><span>Period</span><b>{fmtLong(from)} – {fmtLong(to)}</b></div>
          <div><span>Migraines</span><b>{st.n}</b></div>
          <div><span>Migraine days</span><b>{st.migraineDays} ({st.perMonth.toFixed(1)}/mo)</b></div>
          <div><span>Avg severity</span><b>{st.avgSev == null ? '—' : `${st.avgSev.toFixed(1)}/10`}</b></div>
        </div>
        <button className="btn primary wide" disabled={busy || st.n === 0} onClick={go}>{busy ? 'Building…' : st.n === 0 ? 'Nothing to report in this range' : 'Create PDF'}</button>
      </div>
    </div>
  );
}

// ---------- settings ----------
function SettingsSheet({ data, setData, profile, onClose, flash, onWidget }) {
  const fileRef = useRef(null);
  const [persisted, setPersisted] = useState(null);
  const [editId, setEditId] = useState(null);
  const [newName, setNewName] = useState('');
  useEffect(() => { navigator.storage?.persisted?.().then(setPersisted).catch(() => {}); }, []);

  const exportData = async (pid) => {
    const payload = buildBackup(data, pid);
    const blob = new Blob([JSON.stringify(payload, null, 1)], { type: 'application/json' });
    const who = pid ? `-${profile.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}` : '';
    const r = await shareOrDownload(blob, `migraine-backup${who}-${dayKey(new Date())}.json`);
    if (r !== 'cancelled') { setData((d) => ({ ...d, settings: { ...d.settings, lastBackupAt: new Date().toISOString() } })); flash('Backup saved.'); }
  };
  const importFile = async (ev) => {
    const f = ev.target.files?.[0]; ev.target.value = '';
    if (!f) return;
    try {
      const payload = JSON.parse(await f.text());
      const r = mergeImport(data, payload);
      setData(r.data);
      flash(r.added + r.updated + r.profilesAdded === 0 ? 'Already up to date. Nothing new in that file.' : `Imported ${r.added} new, ${r.updated} updated${r.profilesAdded ? `, ${r.profilesAdded} new ${r.profilesAdded === 1 ? 'person' : 'people'}` : ''}.`);
    } catch (e) { flash(e.message?.includes('Migraine') ? e.message : "Couldn't read that file."); }
  };
  const rename = (p, name) => { if (name.trim()) setData((d) => ({ ...d, profiles: d.profiles.map((x) => (x.id === p.id ? { ...x, name: name.trim() } : x)) })); };
  const recolor = (p, color) => setData((d) => ({ ...d, profiles: d.profiles.map((x) => (x.id === p.id ? { ...x, color } : x)) }));
  const remove = (p) => {
    const n = data.entries.filter((e) => e.profileId === p.id).length;
    if (!window.confirm(`Delete ${p.name} and their ${n} logged migraine${n === 1 ? '' : 's'}? This can't be undone.`)) return;
    setData((d) => {
      const profiles = d.profiles.filter((x) => x.id !== p.id);
      return { ...d, profiles, entries: d.entries.filter((e) => e.profileId !== p.id), activeProfileId: d.activeProfileId === p.id ? profiles[0]?.id || null : d.activeProfileId };
    });
  };
  const add = () => {
    if (!newName.trim()) return;
    const p = newProfile(newName, data.profiles.length);
    setData((d) => ({ ...d, profiles: [...d.profiles, p], activeProfileId: p.id }));
    setNewName('');
  };

  return (
    <Sheet title="Settings" onClose={onClose}>
      <h3 className="h3">People on this phone</h3>
      {data.profiles.map((p) => (
        <div className="card" key={p.id}>
          {editId === p.id ? (
            <>
              <input defaultValue={p.name} autoFocus onBlur={(e) => { rename(p, e.target.value); setEditId(null); }} onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); }} />
              <div className="swatches">{COLORS.map((c) => <button key={c} aria-label={`Color ${c}`} className={p.color === c ? 'on' : ''} style={{ background: c }} onMouseDown={(e) => e.preventDefault()} onClick={() => recolor(p, c)} />)}</div>
              <button className="btn ghost danger wide" onMouseDown={(e) => e.preventDefault()} onClick={() => remove(p)}>Delete {p.name}</button>
            </>
          ) : (
            <button className="row between center plain wide" onClick={() => setEditId(p.id)}>
              <span className="row gap center"><i className="dot" style={{ background: p.color }} />{p.name}</span>
              <span className="muted small">{data.entries.filter((e) => e.profileId === p.id).length} logged · Edit</span>
            </button>
          )}
        </div>
      ))}
      <div className="row gap">
        <input className="grow" placeholder="Add a person" value={newName} onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') add(); }} />
        <button className="btn primary" onClick={add} disabled={!newName.trim()}>Add</button>
      </div>

      <h3 className="h3">Backup & moving phones</h3>
      <p className="muted small">Everything stays on this phone. Export a backup to Files, iCloud Drive, or AirDrop. Importing on another phone merges with what's there, without duplicates.</p>
      <button className="btn ghost wide" onClick={() => exportData(null)}>Export everyone</button>
      {data.profiles.length > 1 && <button className="btn ghost wide" onClick={() => exportData(profile.id)}>Export {profile.name} only</button>}
      <button className="btn ghost wide" onClick={() => fileRef.current?.click()}>Import a backup</button>
      <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={importFile} />
      <p className="muted tiny">Last backup: {data.settings.lastBackupAt ? fmtLong(data.settings.lastBackupAt) : 'never'}
        {persisted != null && ` · Storage ${persisted ? 'protected from cleanup' : 'not yet protected (add to Home Screen)'}`}</p>

      {isIOS && (
        <>
          <h3 className="h3">Scriptable widget</h3>
          <p className="muted small">Sends a short summary to the "Migraine Widget" script in Scriptable: days since the last migraine, this month's count, and a 5-week strip for each person. Notes and medications are left out.</p>
          <button className="btn ghost wide" onClick={onWidget}>Update widget now</button>
          <p className="muted tiny">Last sent: {data.settings.lastWidgetSyncAt ? `${fmtLong(data.settings.lastWidgetSyncAt)} ${fmtTime(data.settings.lastWidgetSyncAt)}` : 'never'}</p>
        </>
      )}

      <h3 className="h3">Danger zone</h3>
      <button className="btn ghost danger wide" onClick={() => {
        if (window.confirm('Erase every person and migraine on this phone? Export a backup first if you want to keep anything.') && window.confirm('Really erase everything?')) {
          setData(emptyData()); onClose();
        }
      }}>Erase everything on this phone</button>
      <p className="muted tiny center-text">Migraine · data stored on this device only · not medical advice</p>
    </Sheet>
  );
}

function ProfileSheet({ data, onPick, onClose, onManage }) {
  return (
    <Sheet title="Who's logging?" onClose={onClose}>
      {data.profiles.map((p) => (
        <button key={p.id} className={`card row between center plain wide${p.id === data.activeProfileId ? ' active' : ''}`} onClick={() => onPick(p.id)}>
          <span className="row gap center"><i className="dot" style={{ background: p.color }} />{p.name}</span>
          <span className="muted small">{data.entries.filter((e) => e.profileId === p.id).length} logged</span>
        </button>
      ))}
      <button className="btn ghost wide" onClick={onManage}>Add or edit people</button>
    </Sheet>
  );
}

function Welcome({ onCreate, onImport }) {
  const [name, setName] = useState('');
  const fileRef = useRef(null);
  return (
    <div className="welcome">
      <div className="logo">⚡</div>
      <h1>Migraine</h1>
      <p className="muted">Log migraines, spot patterns, and walk into the doctor's office with a real report instead of "uh, a few times?"</p>
      <p className="muted small">Everything stays on this phone. No account, no server.</p>
      <input placeholder="Who's this for? (e.g. your name)" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && name.trim()) onCreate(name); }} />
      <button className="btn primary wide" disabled={!name.trim()} onClick={() => onCreate(name)}>Get started</button>
      <button className="link" onClick={() => fileRef.current?.click()}>Restore from a backup</button>
      <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={onImport} />
    </div>
  );
}

// ---------- app ----------
export default function App() {
  const [data, setDataRaw] = useState(load);
  const [saveOk, setSaveOk] = useState(true);
  const [tab, setTab] = useState('log');
  const [editing, setEditing] = useState(null); // { entry, isNew }
  const [sheet, setSheet] = useState(null);
  const [toast, setToast] = useState(null);
  const toastT = useRef(null);
  const setData = setDataRaw;

  useEffect(() => { setSaveOk(save(data)); }, [data]);
  useEffect(() => { navigator.storage?.persist?.().catch(() => {}); }, []);
  // Refresh "x so far" timers once a minute.
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 60000); return () => clearInterval(t); }, []);

  const flash = (msg) => { setToast(msg); clearTimeout(toastT.current); toastT.current = setTimeout(() => setToast(null), 2800); };

  const profile = data.profiles.find((p) => p.id === data.activeProfileId) || data.profiles[0];
  const entries = useMemo(() => (profile ? data.entries.filter((e) => e.profileId === profile.id).sort((a, b) => new Date(b.start) - new Date(a.start)) : []), [data.entries, profile]);

  const importAny = async (ev) => {
    const f = ev.target.files?.[0]; ev.target.value = '';
    if (!f) return;
    try { const payload = JSON.parse(await f.text()); setData((d) => mergeImport(d, payload).data); flash('Backup restored.'); }
    catch (e) { flash(e.message?.includes('Migraine') ? e.message : "Couldn't read that file."); }
  };

  if (!profile) {
    return (
      <>
        <Welcome onCreate={(name) => { const p = newProfile(name, 0); setData((d) => ({ ...d, profiles: [p], activeProfileId: p.id })); }} onImport={importAny} />
        {toast && <div className="toast">{toast}</div>}
      </>
    );
  }

  const upsert = (e) => setData((d) => {
    const exists = d.entries.some((x) => x.id === e.id);
    const list = exists ? d.entries.map((x) => (x.id === e.id ? e : x)) : [...d.entries, e];
    const names = e.meds.map((m) => m.name.trim()).filter(Boolean);
    return { ...d, entries: list, profiles: d.profiles.map((p) => (p.id === e.profileId ? { ...p, savedMeds: uniqCI([...(p.savedMeds || []), ...names]) } : p)) };
  });
  const updateProfile = (id, patch) => setData((d) => ({ ...d, profiles: d.profiles.map((p) => (p.id === id ? { ...p, ...patch } : p)) }));
  const sendWidget = () => {
    setData((d) => ({ ...d, settings: { ...d.settings, lastWidgetSyncAt: new Date().toISOString() } }));
    window.location.href = widgetUrl(data);
  };

  const tabs = [
    { k: 'log', label: 'Log', icon: I.log },
    { k: 'cal', label: 'Calendar', icon: I.cal },
    { k: 'pat', label: 'Patterns', icon: I.bars },
    { k: 'rep', label: 'Report', icon: I.doc },
  ];

  return (
    <div className="app">
      <header className="top">
        <button className="who" onClick={() => setSheet('profiles')}>
          <i className="dot" style={{ background: profile.color }} />{profile.name}<Ico d={I.down} size={16} />
        </button>
        <button className="icon-btn" aria-label="Settings" onClick={() => setSheet('settings')}><Ico d={I.gear} /></button>
      </header>
      {!saveOk && <div className="banner warn"><div><b>Couldn't save.</b> Storage may be full or blocked (Private Browsing?). Export a backup now.</div></div>}

      <main>
        {tab === 'log' && (
          <LogScreen entries={entries} data={data}
            onNew={(ongoing) => setEditing({ entry: newEntry(profile.id, ongoing), isNew: true })}
            onEdit={(e) => setEditing({ entry: e, isNew: false })}
            onEnd={(e) => { upsert({ ...e, end: new Date().toISOString(), updatedAt: new Date().toISOString() }); flash(`Logged: ${fmtDur(Date.now() - new Date(e.start))}. Glad it's over.`); }}
            onBackup={() => setSheet('settings')}
            onDismissInstall={() => setData((d) => ({ ...d, settings: { ...d.settings, installDismissed: true } }))}
            onWidget={sendWidget} />
        )}
        {tab === 'cal' && <CalendarScreen entries={entries} onEdit={(e) => setEditing({ entry: e, isNew: false })} />}
        {tab === 'pat' && <PatternsScreen entries={entries} />}
        {tab === 'rep' && <ReportScreen profile={profile} entries={entries} flash={flash} />}
      </main>

      <nav className="tabs">
        {tabs.map((t) => (
          <button key={t.k} className={tab === t.k ? 'on' : ''} onClick={() => setTab(t.k)}>
            <Ico d={t.icon} /><span>{t.label}</span>
          </button>
        ))}
      </nav>

      {editing && (
        <Editor entry={editing.entry} isNew={editing.isNew} profile={profile} updateProfile={updateProfile}
          onClose={() => setEditing(null)}
          onSave={(e) => { upsert(e); setEditing(null); flash(editing.isNew ? (e.end ? 'Logged.' : 'Logged. Tap "It\'s over" when it ends.') : 'Saved.'); }}
          onDelete={(id) => { setData((d) => ({ ...d, entries: d.entries.filter((x) => x.id !== id) })); setEditing(null); flash('Deleted.'); }} />
      )}
      {sheet === 'profiles' && (
        <ProfileSheet data={data} onClose={() => setSheet(null)} onManage={() => setSheet('settings')}
          onPick={(id) => { setData((d) => ({ ...d, activeProfileId: id })); setSheet(null); }} />
      )}
      {sheet === 'settings' && <SettingsSheet data={data} setData={setData} profile={profile} onClose={() => setSheet(null)} flash={flash} onWidget={sendWidget} />}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
