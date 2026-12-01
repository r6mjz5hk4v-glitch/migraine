import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  SYMPTOMS, TRIGGERS, LOCATIONS, COLORS, SEV_COLORS, LINE_PALETTE, ER_COLOR, RELIEF, RANGES,
  load, save, emptyData, newProfile, newEntry, uniqCI, medType, isPain, ts,
  toLocalInput, fromLocalInput, dayKey, monthKey, startOfDay, DAY, monthKeys, monthLabel,
  fmtDate, fmtTime, fmtLong, sevLabel, sevColor, dayMap,
  rangeBounds, monthsIn, crossFilter, computeStats, daysSince,
  buildBackup, mergeImport, shareOrDownload, widgetUrl, widgetPayload, WIDGET_CLIP_MARK,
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
  list: <><path d="M8 6h12M8 12h12M8 18h12" /><circle cx="4" cy="6" r="1" /><circle cx="4" cy="12" r="1" /><circle cx="4" cy="18" r="1" /></>,
  cal: <><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>,
  bars: <><path d="M5 20V11M12 20V5M19 20v-6" /></>,
  doc: <><path d="M7 3h7l5 5v13H7z" /><path d="M14 3v5h5M10 13h6M10 17h6" /></>,
  gear: <><path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1" /><circle cx="15" cy="6" r="2" /><circle cx="9" cy="12" r="2" /><circle cx="17" cy="18" r="2" /></>,
  close: <><path d="M6 6l12 12M18 6L6 18" /></>,
  chev: <><path d="M9 6l6 6-6 6" /></>,
  back: <><path d="M15 6l-6 6 6 6" /></>,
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

function People({ profiles, value, onChange, all }) {
  const opts = [...(all ? [{ id: 'all', name: 'All', color: '#b8a06a' }] : []), ...profiles];
  return (
    <div className="people">
      {opts.map((p) => (
        <button key={p.id} className={value === p.id ? 'on' : ''} style={{ '--pc': p.color }} onClick={() => onChange(p.id)}>{p.name}</button>
      ))}
    </div>
  );
}

function Chips({ options, selected, onToggle, onAdd, addLabel = 'Add your own', color }) {
  const [adding, setAdding] = useState(false);
  const [val, setVal] = useState('');
  const commit = () => { const v = val.trim(); if (v) onAdd(v); setVal(''); setAdding(false); };
  return (
    <div className="chips">
      {options.map((o) => {
        const label = typeof o === 'string' ? o : o.label;
        const c = typeof o === 'string' ? color : o.color || color;
        return <button key={label} className={`chip${selected.includes(label) ? ' on' : ''}`} style={c ? { '--cc': c } : undefined} onClick={() => onToggle(label)}>{typeof o === 'string' ? o : o.text || label}</button>;
      })}
      {onAdd && (adding ? (
        <input className="chip-input" autoFocus value={val} placeholder={addLabel} onChange={(e) => setVal(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setAdding(false); }} onBlur={commit} />
      ) : (
        <button className="chip chip-add" onClick={() => setAdding(true)}>+ {addLabel}</button>
      ))}
    </div>
  );
}

function SevScale({ value, onPick, height = 52 }) {
  return (
    <div className="sevscale">
      {SEV_COLORS.map((c, i) => {
        const n = i + 1; const on = value != null && value >= n;
        return (
          <button key={n} className={`sv${value === n ? ' cur' : ''}`} style={{ height, background: on ? c : 'var(--empty)' }}
            onClick={() => onPick(value === n ? null : n)} aria-label={`Pain ${n}`}>
            <span style={{ color: on ? '#1a1208' : '#4d4f5a' }}>{n}</span>
          </button>
        );
      })}
    </div>
  );
}

const SevPill = ({ s }) => (s == null
  ? <span className="sev rx">Rx</span>
  : <span className="sev" style={{ '--c': sevColor(s) }}>{s}</span>);

function Bars({ items, empty = 'Nothing logged yet.', selected, onPick }) {
  if (!items.length) return <p className="muted small">{empty}</p>;
  const max = Math.max(...items.map((i) => i.value), 1);
  return (
    <div className="bars">
      {items.map((i) => {
        const sel = selected === i.key, dim = selected && !sel;
        return (
          <div className={`bar-row${onPick ? ' tap' : ''}${sel ? ' sel' : ''}${dim ? ' dim' : ''}`} key={i.key || i.label} onClick={onPick ? () => onPick(sel ? null : i.key) : undefined}>
            <div className="bar-label">{i.label}</div>
            <div className="bar-track"><div className="bar-fill" style={{ width: `${(i.value / max) * 100}%`, background: i.color }} /></div>
            <div className="bar-val">{i.text ?? i.value}</div>
          </div>
        );
      })}
    </div>
  );
}

const Personal = ({ p }) => (p ? <span className="pbadge" style={{ '--pc': p.color }}>{p.name}</span> : null);

const MedChips = ({ list }) => (
  <span className="medchips">
    {list.map((m) => <span key={m} className={`medchip${m === 'ER' ? ' er' : ''}`}>{m === 'ER' ? '🏥 ER' : `💊 ${m}`}</span>)}
  </span>
);

// ---------- entry card ----------
function EntryCard({ e, person, onClick }) {
  const sub = [e.locations.join(', '), e.triggers.join(', ')].filter(Boolean).join(' · ');
  const meds = [...e.meds.map((m) => m.name), ...(e.er ? ['ER'] : [])];
  return (
    <button className="card entry" onClick={onClick}>
      <SevPill s={e.severity} />
      <div className="entry-main">
        <div className="entry-date">{person && <Personal p={person} />}{fmtDate(e.time, { month: 'short', day: 'numeric', year: '2-digit' })} · {fmtTime(e.time)}</div>
        {sub && <div className="muted small ellip">{sub}</div>}
        {meds.length > 0 && <MedChips list={meds} />}
        {e.notes && <div className="muted tiny ellip ital">{e.notes}</div>}
      </div>
    </button>
  );
}

// ---------- form body shared by quick log and editor ----------
function EntryFields({ e, setE, profile, data, addMed, addCustom, compact }) {
  const toggle = (k, v) => setE((x) => ({ ...x, [k]: x[k].includes(v) ? x[k].filter((y) => y !== v) : [...x[k], v] }));
  const medNames = uniqCI([...data.meds.map((m) => m.name), ...e.meds.map((m) => m.name)]);
  const toggleMed = (name) => {
    if (name === 'ER') return setE((x) => ({ ...x, er: !x.er }));
    setE((x) => ({ ...x, meds: x.meds.some((m) => m.name === name) ? x.meds.filter((m) => m.name !== name) : [...x.meds, { name, relief: null }] }));
  };
  const selectedMeds = [...e.meds.map((m) => m.name), ...(e.er ? ['ER'] : [])];
  const medOpts = [
    ...medNames.map((n) => ({ label: n, text: medType(data.meds, n) === 'preventive' ? `${n} · prev.` : n })),
    { label: 'ER', text: '🏥 ER', color: ER_COLOR },
  ];
  return (
    <>
      <section className="field">
        <div className="row between center">
          <label>Pain level</label>
          <span className="muted small">{e.severity == null ? 'blank = med-only entry' : `${e.severity} · ${sevLabel(e.severity)}`}</span>
        </div>
        <SevScale value={e.severity} onPick={(n) => setE((x) => ({ ...x, severity: n }))} height={compact ? 48 : 40} />
      </section>
      <section className="field">
        <label>Where?</label>
        <Chips options={LOCATIONS} selected={e.locations} onToggle={(v) => toggle('locations', v)} />
      </section>
      <section className="field">
        <label>Symptoms</label>
        <Chips color="#5fb8b0" options={[...SYMPTOMS, ...(profile?.customSymptoms || [])]} selected={e.symptoms} onToggle={(v) => toggle('symptoms', v)} onAdd={(v) => addCustom('customSymptoms', 'symptoms', v)} />
      </section>
      <section className="field">
        <label>Medication</label>
        <Chips options={medOpts} selected={selectedMeds} onToggle={toggleMed} onAdd={(v) => { const n = uniqCI([v])[0]; addMed(n); toggleMed(data.meds.find((m) => m.name.toLowerCase() === n.toLowerCase())?.name || n); }} addLabel="Add med" />
        {!compact && e.meds.length > 0 && isPain(e) && (
          <div className="relief-list">
            {e.meds.filter((m) => medType(data.meds, m.name) === 'acute').map((m) => (
              <div className="relief-row" key={m.name}>
                <span className="relief-name">Did {m.name} help?</span>
                <Seg small options={RELIEF.map((r) => ({ k: r.v, label: r.label }))} value={m.relief}
                  onChange={(v) => setE((x) => ({ ...x, meds: x.meds.map((y) => (y.name === m.name ? { ...y, relief: v } : y)) }))} />
              </div>
            ))}
          </div>
        )}
      </section>
      <section className="field">
        <label>Possible triggers</label>
        <Chips options={[...TRIGGERS, ...(profile?.customTriggers || [])]} selected={e.triggers} onToggle={(v) => toggle('triggers', v)} onAdd={(v) => addCustom('customTriggers', 'triggers', v)} />
      </section>
      <section className="field">
        <label>Notes</label>
        <textarea rows="2" placeholder="Anything else worth remembering" value={e.notes} onChange={(ev) => setE((x) => ({ ...x, notes: ev.target.value }))} />
      </section>
    </>
  );
}

function makeCustomAdder(updateProfile, profile, setE) {
  return (listKey, field, v) => {
    const cur = profile?.[listKey] || [];
    const all = field === 'symptoms' ? SYMPTOMS : TRIGGERS;
    const existing = [...all, ...cur].find((o) => o.toLowerCase() === v.toLowerCase());
    if (!existing && profile) updateProfile(profile.id, { [listKey]: [...cur, v] });
    const label = existing || v;
    setE((x) => ({ ...x, [field]: x[field].includes(label) ? x[field] : [...x[field], label] }));
  };
}

// ---------- editor (edit, or log at another time) ----------
function Editor({ entry, isNew, data, onSave, onDelete, onClose, updateProfile, addMed }) {
  const [e, setE] = useState(entry);
  const [err, setErr] = useState('');
  const profile = data.profiles.find((p) => p.id === e.profileId);
  const addCustom = makeCustomAdder(updateProfile, profile, setE);
  const doSave = () => {
    if (!e.time) return setErr('Needs a date and time.');
    if (!isPain(e) && !e.meds.length && !e.er) return setErr('Pick a pain level or a medication.');
    onSave({ ...e, updatedAt: new Date().toISOString() });
  };
  return (
    <Sheet title={isNew ? 'Log at another time' : 'Edit entry'} onClose={onClose} dismissable={false}
      footer={<>
        {err && <p className="err">{err}</p>}
        <div className="row gap">
          {!isNew && <button className="btn ghost danger" onClick={() => { if (window.confirm('Delete this entry?')) onDelete(e.id); }}>Delete</button>}
          <button className="btn primary grow" onClick={doSave}>Save</button>
        </div>
      </>}>
      <section className="field">
        <label>Who</label>
        <People profiles={data.profiles} value={e.profileId} onChange={(id) => setE((x) => ({ ...x, profileId: id }))} />
      </section>
      <section className="field">
        <label>When</label>
        <input type="datetime-local" value={toLocalInput(e.time)} onChange={(ev) => ev.target.value && setE((x) => ({ ...x, time: fromLocalInput(ev.target.value) }))} />
      </section>
      <EntryFields e={e} setE={setE} profile={profile} data={data} addMed={addMed} addCustom={addCustom} />
    </Sheet>
  );
}

// ---------- Log ----------
function ReliefPrompt({ e, person, data, onRate }) {
  const m = e.meds.find((x) => !x.relief && medType(data.meds, x.name) === 'acute');
  if (!m) return null;
  return (
    <div className="card relief">
      <div className="small"><Personal p={person} /><b>Did {m.name} help?</b> <span className="muted">{fmtDate(e.time, { weekday: 'short' })} {fmtTime(e.time)} · pain {e.severity}</span></div>
      <div className="row gap">
        {['none', 'some', 'full'].map((v) => <button key={v} className="btn ghost grow sm" onClick={() => onRate(e, m.name, v)}>{v === 'none' ? 'No' : v === 'some' ? 'Some' : 'Fully'}</button>)}
        <button className="btn ghost sm muted" onClick={() => onRate(e, null, null)}>Skip</button>
      </div>
    </div>
  );
}

function LogScreen({ data, onLog, onOther, onRate, onBackup, onDismissInstall, onWidget, updateProfile, addMed, setActive }) {
  const pid = data.profiles.some((p) => p.id === data.activeProfileId) ? data.activeProfileId : data.profiles[0].id;
  const profile = data.profiles.find((p) => p.id === pid);
  const [e, setE] = useState(() => newEntry(pid));
  const [justSaved, setJustSaved] = useState(false);
  useEffect(() => { setE((x) => ({ ...x, profileId: pid })); }, [pid]);
  const addCustom = makeCustomAdder(updateProfile, profile, setE);
  const since = daysSince(data.entries.filter((x) => x.profileId === pid));
  const canSave = isPain(e) || e.meds.length > 0 || e.er;
  const showInstall = isIOS && !isStandalone() && !data.settings.installDismissed;
  const lb = data.settings.lastBackupAt;
  const needBackup = data.entries.length > 0 && (!lb || Date.now() - new Date(lb) > 14 * DAY);
  const prompts = data.entries
    .filter((x) => isPain(x) && !x.reliefSkipped && Date.now() - ts(x) < 36 * 3600e3 && x.meds.some((m) => !m.relief && medType(data.meds, m.name) === 'acute'))
    .sort((a, b) => ts(b) - ts(a)).slice(0, 2);

  const submit = () => {
    if (!canSave) return;
    const now = new Date().toISOString();
    onLog({ ...e, profileId: pid, time: now, createdAt: now, updatedAt: now });
    setE(newEntry(pid)); setJustSaved(true); setTimeout(() => setJustSaved(false), 2200);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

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

      <People profiles={data.profiles} value={pid} onChange={setActive} />
      <div className="hero">
        {since == null ? <div className="hero-num sm">No headaches logged yet</div> : (
          <><div className="hero-num">{since}<span> day{since === 1 ? '' : 's'}</span></div>
            <div className="muted small">since {profile.name}'s last headache</div></>
        )}
      </div>

      {prompts.map((x) => <ReliefPrompt key={x.id} e={x} data={data} person={data.profiles.find((p) => p.id === x.profileId)} onRate={onRate} />)}

      <EntryFields e={e} setE={setE} profile={profile} data={data} addMed={addMed} addCustom={addCustom} compact />

      <button className="btn big primary" disabled={!canSave} onClick={submit}>{justSaved ? 'Logged ✓' : `Log for ${profile.name}`}</button>
      <p className="muted tiny center-text">{canSave ? 'Logged at the current time. ' : 'Pick a pain level or a medication. '}<button className="link tiny" onClick={() => onOther(pid)}>Log a different time</button></p>

      {isIOS && data.entries.length > 0 && <button className="link center-block small" onClick={onWidget}>Update Scriptable widget</button>}
    </div>
  );
}

// ---------- History ----------
function HistoryScreen({ data, onEdit }) {
  const [who, setWho] = useState('all');
  const [limit, setLimit] = useState(60);
  const list = data.entries.filter((e) => who === 'all' || e.profileId === who).sort((a, b) => ts(b) - ts(a));
  const byId = Object.fromEntries(data.profiles.map((p) => [p.id, p]));
  return (
    <div className="screen">
      <People profiles={data.profiles} value={who} onChange={setWho} all />
      <p className="muted small">{list.length} {list.length === 1 ? 'entry' : 'entries'} · tap to edit</p>
      {list.length === 0 && <p className="muted center-text">Nothing here yet.</p>}
      {list.slice(0, limit).map((e) => <EntryCard key={e.id} e={e} person={who === 'all' ? byId[e.profileId] : null} onClick={() => onEdit(e)} />)}
      {list.length > limit && <button className="link center-block" onClick={() => setLimit(limit + 100)}>Show more</button>}
    </div>
  );
}

// ---------- Calendar ----------
function Heatmap({ dm }) {
  const today = startOfDay(new Date());
  const weeks = 26;
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - today.getDay() - (weeks - 1) * 7);
  const cols = []; const monthLabels = [];
  for (let w = 0; w < weeks; w++) {
    const col = [];
    for (let d = 0; d < 7; d++) {
      const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + w * 7 + d);
      const es = dm[dayKey(date)];
      col.push(<div key={d} className="hm-cell" style={{ background: date > today ? 'transparent' : es ? sevColor(Math.max(...es.map((e) => e.severity))) : 'var(--empty)' }} />);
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
    <span><i style={{ background: sevColor(9) }} />Severe</span>
  </div>
);

function CalendarScreen({ data, onEdit }) {
  const [who, setWho] = useState('all');
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [sel, setSel] = useState(null);
  const entries = useMemo(() => data.entries.filter((e) => who === 'all' || e.profileId === who), [data.entries, who]);
  const dm = useMemo(() => dayMap(entries), [entries]);
  const byId = Object.fromEntries(data.profiles.map((p) => [p.id, p]));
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
        style={es ? { background: `${sevColor(s)}33`, borderColor: sevColor(s) } : undefined}>
        <span>{d}</span>{es && <i style={{ background: sevColor(s) }} />}
      </button>,
    );
  }
  const inMonth = entries.filter((e) => isPain(e) && new Date(e.time).getFullYear() === y && new Date(e.time).getMonth() === m);
  const selEntries = sel ? entries.filter((e) => dayKey(new Date(e.time)) === sel).sort((a, b) => ts(a) - ts(b)) : [];
  return (
    <div className="screen">
      <People profiles={data.profiles} value={who} onChange={(v) => { setWho(v); setSel(null); }} all />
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
          {mDays} headache day{mDays === 1 ? '' : 's'} · {inMonth.length} headache{inMonth.length === 1 ? '' : 's'}
          {inMonth.length > 0 && ` · avg pain ${(inMonth.reduce((s, e) => s + e.severity, 0) / inMonth.length).toFixed(1)}`}
        </div>
      </div>
      {sel && (
        <>
          <h3 className="h3">{fmtDate(sel + 'T12:00', { weekday: 'long', month: 'long', day: 'numeric' })}</h3>
          {selEntries.length ? selEntries.map((e) => <EntryCard key={e.id} e={e} person={who === 'all' ? byId[e.profileId] : null} onClick={() => onEdit(e)} />) : <p className="muted small">Clear day. 🎉</p>}
        </>
      )}
    </div>
  );
}

// ---------- Insights ----------
function HeadMap({ counts, selected, onPick }) {
  const heat = (name) => (counts[name] || 0) + ((name === 'Left side' || name === 'Right side') ? counts['Both sides'] || 0 : 0);
  const max = Math.max(1, ...LOCATIONS.map(heat));
  const fill = (n) => { const v = heat(n); return v ? `rgba(206,102,60,${(0.2 + 0.7 * (v / max)).toFixed(2)})` : 'rgba(255,255,255,0.05)'; };
  const z = (name) => ({ fill: fill(name), stroke: selected === name ? '#eceae4' : '#3a3c46', strokeWidth: selected === name ? 2 : 1.2, style: { cursor: 'pointer' }, onClick: () => onPick(selected === name ? null : name) });
  return (
    <svg viewBox="0 0 200 252" className="headmap" role="img" aria-label="Pain location map, top-down view">
      <text x="100" y="14" textAnchor="middle" fontSize="10" fill="#6c6962" letterSpacing="2">FRONT</text>
      <text x="100" y="250" textAnchor="middle" fontSize="10" fill="#6c6962" letterSpacing="2">BACK</text>
      <text x="14" y="142" textAnchor="middle" fontSize="10" fill="#6c6962">L</text>
      <text x="186" y="142" textAnchor="middle" fontSize="10" fill="#6c6962">R</text>
      <path d="M 90 41 Q 100 26 110 41" fill="none" stroke="#3a3c46" strokeWidth="2" />
      <ellipse cx="100" cy="138" rx="72" ry="98" fill="none" stroke="#3a3c46" strokeWidth="2" />
      <ellipse cx="100" cy="66" rx="40" ry="15" {...z('Forehead')} />
      <ellipse cx="78" cy="98" rx="15" ry="12" {...z('Behind left eye')} />
      <ellipse cx="122" cy="98" rx="15" ry="12" {...z('Behind right eye')} />
      <circle cx="52" cy="80" r="13" {...z('Temples')} />
      <circle cx="148" cy="80" r="13" {...z('Temples')} />
      <ellipse cx="44" cy="140" rx="13" ry="38" {...z('Left side')} />
      <ellipse cx="156" cy="140" rx="13" ry="38" {...z('Right side')} />
      <ellipse cx="100" cy="208" rx="40" ry="16" {...z('Back of head')} />
    </svg>
  );
}

function MedLines({ months, series, colors, selected, onPick }) {
  const W0 = 340, H0 = 170, PL = 22, PR = 6, PT = 8, PB = 22;
  const W = W0 - PL - PR, H = H0 - PT - PB, n = months.length;
  const max = Math.max(1, ...series.flatMap((s) => s.counts));
  const x = (i) => PL + (n > 1 ? (i * W) / (n - 1) : W / 2);
  const y = (v) => PT + H - (v / max) * H;
  const step = max > 12 ? Math.ceil(max / 6) : max > 6 ? 2 : 1;
  const ticks = []; for (let t = 0; t <= max; t += step) ticks.push(t);
  return (
    <>
      <svg viewBox={`0 0 ${W0} ${H0}`} className="lines">
        {ticks.map((t) => <g key={t}><line x1={PL} x2={W0 - PR} y1={y(t)} y2={y(t)} stroke="#23252e" /><text x={PL - 5} y={y(t) + 3} textAnchor="end" fontSize="8" fill="#6c6962">{t}</text></g>)}
        {months.map((k, i) => <text key={k} x={x(i)} y={H0 - PB + 13} textAnchor="middle" fontSize="8" fill="#6c6962">{monthLabel(k)}</text>)}
        {series.map((s) => (
          <g key={s.med} opacity={selected && selected !== s.med ? 0.2 : 1}>
            <polyline fill="none" stroke={colors[s.med]} strokeWidth={selected === s.med ? 2.6 : 1.8} points={s.counts.map((v, i) => `${x(i)},${y(v)}`).join(' ')} />
            {s.counts.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r="2.2" fill={colors[s.med]} />)}
          </g>
        ))}
      </svg>
      <div className="chips">
        {series.map((s) => (
          <button key={s.med} className={`chip sm${selected === s.med ? ' on' : ''}`} style={{ '--cc': colors[s.med], opacity: selected && selected !== s.med ? 0.45 : 1 }} onClick={() => onPick(selected === s.med ? null : s.med)}>
            <i className="swatch-line" style={{ background: colors[s.med] }} />{s.med}
          </button>
        ))}
      </div>
    </>
  );
}

const NOF = { month: null, trigger: null, med: null, location: null, symptom: null };

function InsightsScreen({ data }) {
  const [who, setWho] = useState('all');
  const [rk, setRk] = useState('365');
  const [f, setF] = useState(NOF);
  const setOne = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const any = Object.values(f).some(Boolean);
  const people = who === 'all' ? data.profiles : data.profiles.filter((p) => p.id === who);
  const ids = new Set(people.map((p) => p.id));
  const mine = data.entries.filter((e) => ids.has(e.profileId));
  const { from, to } = rangeBounds(rk, mine);
  const base = mine.filter((e) => ts(e) >= from && ts(e) <= to);
  const months = monthKeys(from, to).slice(-15);
  const S = (except) => crossFilter(base, f, except);
  const st = computeStats(S(null), data.meds, f.month ? 1 : monthsIn(from, to));
  const monthSet = S('month').filter(isPain);
  const monthBars = months.map((k) => ({ k, by: people.map((p) => ({ p, n: monthSet.filter((e) => e.profileId === p.id && monthKey(new Date(e.time)) === k).length })) }));
  const maxMonth = Math.max(1, ...monthBars.map((m) => m.by.reduce((s, b) => s + b.n, 0)));
  const locStats = computeStats(S('location'), data.meds, 1);
  const symStats = computeStats(S('symptom'), data.meds, 1);
  const trigStats = computeStats(S('trigger'), data.meds, 1);
  const medAll = computeStats(S('med'), data.meds, 1);
  const lineSet = crossFilter(base, { ...f, month: null }, 'med');
  const acute = uniqCI(lineSet.flatMap((e) => e.meds.map((m) => m.name))).filter((n) => medType(data.meds, n) === 'acute');
  const colors = Object.fromEntries(acute.map((m, i) => [m, LINE_PALETTE[i % LINE_PALETTE.length]]));
  const series = acute.map((med) => ({ med, counts: months.map((k) => lineSet.filter((e) => monthKey(new Date(e.time)) === k && e.meds.some((m) => m.name === med)).length) }));
  const locCounts = Object.fromEntries(locStats.locations.map((l) => [l.label, l.count]));
  const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  const tri = (arr) => arr.slice(0, 8).map((t) => ({ key: t.label, label: t.label, value: t.count, text: t.count }));

  return (
    <div className="screen">
      <People profiles={data.profiles} value={who} onChange={(v) => { setWho(v); setF(NOF); }} all />
      <Seg small options={RANGES.map((r) => ({ k: r.k, label: r.label }))} value={rk} onChange={(v) => { setRk(v); setF((x) => ({ ...x, month: null })); }} />
      {any && (
        <div className="chips">
          {f.month && <button className="chip sm on" onClick={() => setOne('month')(null)}>{monthLabel(f.month, { month: 'short', year: 'numeric' })} ✕</button>}
          {['trigger', 'med', 'location', 'symptom'].map((k) => f[k] && <button key={k} className="chip sm on" onClick={() => setOne(k)(null)}>{f[k] === 'ER' ? 'ER visits' : f[k]} ✕</button>)}
          <button className="link tiny" onClick={() => setF(NOF)}>clear all</button>
        </div>
      )}
      <div className="tiles">
        <div className="tile"><span>Headaches</span><b>{st.n}</b></div>
        <div className="tile"><span>Per month</span><b>{st.perMonth.toFixed(1)}</b></div>
        <div className="tile"><span>Avg pain</span><b>{st.avgSev == null ? '—' : st.avgSev.toFixed(1)}</b></div>
        <div className="tile"><span>Severe 7+</span><b>{st.severe}</b></div>
        <div className="tile"><span>Acute-med days/mo</span><b>{st.acutePerMonth.toFixed(1)}</b></div>
        <div className="tile"><span>ER visits</span><b style={st.er ? { color: '#e0697a' } : undefined}>{st.er}</b></div>
      </div>
      <p className="muted tiny">Acute-med days per month is the number doctors watch for medication-overuse headache.</p>

      <div className="card">
        <div className="row between"><b>Headaches per month</b><span className="muted tiny">tap to filter</span></div>
        <div className="mbars">
          {monthBars.map((m) => {
            const sel = f.month === m.k, dim = f.month && !sel;
            return (
              <button key={m.k} className={`mbar${sel ? ' sel' : ''}`} style={{ opacity: dim ? 0.35 : 1 }} onClick={() => setOne('month')(sel ? null : m.k)}>
                <div className="mstack">
                  {m.by.filter((b) => b.n > 0).map((b) => (
                    <div key={b.p.id} style={{ height: `${(b.n / maxMonth) * 100}%`, background: b.p.color }}><span>{b.n}</span></div>
                  ))}
                </div>
                <span className="mlabel">{monthLabel(m.k)}</span>
              </button>
            );
          })}
        </div>
        {who === 'all' && data.profiles.length > 1 && (
          <div className="legend center">{data.profiles.map((p) => <span key={p.id}><i style={{ background: p.color }} />{p.name}</span>)}</div>
        )}
      </div>

      {st.list.length === 0 ? <p className="muted center-text">Nothing logged in this slice.</p> : (
        <>
          <div className="card">
            <div className="row between"><b>Pain location</b><span className="muted tiny">top-down · tap to filter</span></div>
            {locStats.locations.length === 0 ? <p className="muted small">No locations tagged in this slice. New entries with a location will light this up, and old ones can be backfilled from History.</p> : (
              <div className="row gap center">
                <HeadMap counts={locCounts} selected={f.location} onPick={setOne('location')} />
                <div className="grow"><Bars items={tri(locStats.locations)} selected={f.location} onPick={setOne('location')} /></div>
              </div>
            )}
          </div>
          <div className="card"><div className="row between"><b>Symptoms</b><span className="muted tiny">tap to filter</span></div>
            <Bars items={tri(symStats.symptoms).map((x) => ({ ...x, color: '#5fb8b0' }))} empty="No symptoms tagged in this slice." selected={f.symptom} onPick={setOne('symptom')} /></div>
          <div className="card"><div className="row between"><b>Suspected triggers</b><span className="muted tiny">tap to filter</span></div>
            <Bars items={tri(trigStats.triggers).map((x) => ({ ...x, color: '#b8a06a' }))} empty="No triggers tagged in this slice." selected={f.trigger} onPick={setOne('trigger')} /></div>
          {series.length > 0 && (
            <div className="card"><div className="row between"><b>Acute meds by month</b><span className="muted tiny">tap legend to filter</span></div>
              <MedLines months={months} series={series} colors={colors} selected={f.med} onPick={setOne('med')} /></div>
          )}
          <div className="card"><div className="row between"><b>Medication use</b><span className="muted tiny">tap to filter</span></div>
            <Bars empty="No medications in this slice." selected={f.med} onPick={setOne('med')}
              items={[...medAll.meds.map((m) => ({
                key: m.name, label: m.type === 'preventive' ? `${m.name} (prev.)` : m.name, value: m.uses, color: '#8d7bb0',
                text: m.rated ? `${m.uses} · ${Math.round(((m.some + m.full) / m.rated) * 100)}% helped` : m.uses,
              })), ...(medAll.er ? [{ key: 'ER', label: '🏥 ER visits', value: medAll.er, color: ER_COLOR }] : [])]} />
            <p className="muted tiny">"% helped" = rated doses with some or full relief.</p></div>
          <div className="card">
            <b>Day of week</b>
            <div className="cols">{st.dow.map((v, i) => <div key={i} className="col"><div className="col-bar" style={{ height: `${(v / Math.max(...st.dow, 1)) * 100}%` }} /><span>{DOW[i]}</span><small>{v}</small></div>)}</div>
          </div>
          <div className="card"><b>Time it started</b><Bars items={Object.entries(st.tod).map(([label, value]) => ({ label, value }))} /></div>
          <p className="muted tiny">Counts show what was logged alongside headaches, not proof of cause.</p>
        </>
      )}
    </div>
  );
}

// ---------- Report ----------
function ReportScreen({ data, flash }) {
  const [pid, setPid] = useState(data.activeProfileId || data.profiles[0].id);
  const [rk, setRk] = useState('365');
  const [notes, setNotes] = useState(true);
  const [busy, setBusy] = useState(false);
  const profile = data.profiles.find((p) => p.id === pid) || data.profiles[0];
  const mine = data.entries.filter((e) => e.profileId === profile.id);
  const { from, to } = rangeBounds(rk, mine);
  const list = mine.filter((e) => ts(e) >= from && ts(e) <= to);
  const st = computeStats(list, data.meds, monthsIn(from, to));
  const go = async () => {
    setBusy(true);
    try {
      const blob = buildReport({ profile, stats: st, meds: data.meds, from, to, includeNotes: notes });
      const r = await shareOrDownload(blob, `headache-report-${profile.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-${dayKey(new Date())}.pdf`);
      if (r === 'downloaded') flash('Report saved.');
    } catch (e) { console.error(e); flash('Could not build the PDF. Try again.'); }
    setBusy(false);
  };
  return (
    <div className="screen">
      <People profiles={data.profiles} value={profile.id} onChange={setPid} />
      <div className="card">
        <b>Doctor report for {profile.name}</b>
        <p className="muted small">A PDF with monthly counts, acute-med days, ER visits, medications and how well they worked, acute meds by month, triggers, symptoms, locations, and the full log.</p>
        <label className="lbl">Covering</label>
        <Seg small options={RANGES.map((r) => ({ k: r.k, label: r.label }))} value={rk} onChange={setRk} />
        <label className="switch mt"><input type="checkbox" checked={notes} onChange={(e) => setNotes(e.target.checked)} /><span>Include notes</span></label>
        <div className="summary">
          <div><span>Period</span><b>{fmtLong(from)} – {fmtLong(to)}</b></div>
          <div><span>Headaches</span><b>{st.n} ({st.perMonth.toFixed(1)}/mo)</b></div>
          <div><span>Avg pain</span><b>{st.avgSev == null ? '—' : `${st.avgSev.toFixed(1)}/10`}</b></div>
          <div><span>Acute-med days</span><b>{st.acutePerMonth.toFixed(1)}/mo</b></div>
          <div><span>ER visits</span><b>{st.er}</b></div>
        </div>
        <button className="btn primary wide" disabled={busy || list.length === 0} onClick={go}>{busy ? 'Building…' : list.length === 0 ? 'Nothing to report in this range' : 'Create PDF'}</button>
      </div>
    </div>
  );
}

// ---------- Settings ----------
function SettingsSheet({ data, setData, onClose, flash, onWidget }) {
  const fileRef = useRef(null);
  const [persisted, setPersisted] = useState(null);
  const [editId, setEditId] = useState(null);
  const [newName, setNewName] = useState('');
  const [medName, setMedName] = useState('');
  const [medT, setMedT] = useState('acute');
  useEffect(() => { navigator.storage?.persisted?.().then(setPersisted).catch(() => {}); }, []);

  const exportData = async () => {
    const blob = new Blob([JSON.stringify(buildBackup(data), null, 1)], { type: 'application/json' });
    const r = await shareOrDownload(blob, `migraine-backup-${dayKey(new Date())}.json`);
    if (r !== 'cancelled') { setData((d) => ({ ...d, settings: { ...d.settings, lastBackupAt: new Date().toISOString() } })); flash('Backup saved.'); }
  };
  const importFile = async (ev) => {
    const f = ev.target.files?.[0]; ev.target.value = '';
    if (!f) return;
    try {
      const r = mergeImport(data, JSON.parse(await f.text()));
      setData(r.data);
      flash(r.added + r.updated + r.profilesAdded === 0 ? 'Already up to date. Nothing new in that file.'
        : `Imported ${r.added} new, ${r.updated} updated${r.profilesAdded ? `, ${r.profilesAdded} new ${r.profilesAdded === 1 ? 'person' : 'people'}` : ''}.`);
    } catch (e) { flash(e.message?.includes('Migraine') ? e.message : "Couldn't read that file."); }
  };
  const patchProfile = (id, patch) => setData((d) => ({ ...d, profiles: d.profiles.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
  const remove = (p) => {
    const n = data.entries.filter((e) => e.profileId === p.id).length;
    if (!window.confirm(`Delete ${p.name} and their ${n} entr${n === 1 ? 'y' : 'ies'}? This can't be undone.`)) return;
    setData((d) => {
      const profiles = d.profiles.filter((x) => x.id !== p.id);
      return { ...d, profiles, entries: d.entries.filter((e) => e.profileId !== p.id), activeProfileId: d.activeProfileId === p.id ? profiles[0]?.id || null : d.activeProfileId };
    });
  };
  const addPerson = () => {
    if (!newName.trim()) return;
    const p = newProfile(newName, data.profiles.length);
    setData((d) => ({ ...d, profiles: [...d.profiles, p] }));
    setNewName('');
  };
  const medDup = data.meds.some((m) => m.name.toLowerCase() === medName.trim().toLowerCase()) || medName.trim().toLowerCase() === 'er';
  const addMedCfg = () => { if (!medName.trim() || medDup) return; setData((d) => ({ ...d, meds: [...d.meds, { name: medName.trim(), type: medT }] })); setMedName(''); };

  return (
    <Sheet title="Settings" onClose={onClose}>
      <h3 className="h3">People on this phone</h3>
      {data.profiles.map((p) => (
        <div className="card" key={p.id}>
          {editId === p.id ? (
            <>
              <input defaultValue={p.name} autoFocus onBlur={(e) => { if (e.target.value.trim()) patchProfile(p.id, { name: e.target.value.trim() }); setEditId(null); }} onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); }} />
              <div className="swatches">{COLORS.map((c) => <button key={c} aria-label={`Color ${c}`} className={p.color === c ? 'on' : ''} style={{ background: c }} onMouseDown={(e) => e.preventDefault()} onClick={() => patchProfile(p.id, { color: c })} />)}</div>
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
        <input className="grow" placeholder="Add a person" value={newName} onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') addPerson(); }} />
        <button className="btn primary" onClick={addPerson} disabled={!newName.trim()}>Add</button>
      </div>

      <h3 className="h3">Medications</h3>
      <p className="muted small">Acute meds are taken per headache and count toward acute-med days. Preventive meds are scheduled (like Emgality) and can be logged without a pain level. Removing one here doesn't touch past entries.</p>
      {data.meds.map((m, i) => (
        <div className="card row between center" key={m.name}>
          <div><b>{m.name}</b><div className="tiny" style={{ color: m.type === 'acute' ? '#c97d3d' : '#7a9bb8' }}>{m.type === 'acute' ? 'Acute · per headache' : 'Preventive · scheduled'}</div></div>
          <div className="row gap center">
            <button className="btn ghost sm" onClick={() => setData((d) => ({ ...d, meds: d.meds.map((x, j) => (j === i ? { ...x, type: x.type === 'acute' ? 'preventive' : 'acute' } : x)) }))}>Switch</button>
            <button className="icon-btn" aria-label={`Remove ${m.name}`} onClick={() => setData((d) => ({ ...d, meds: d.meds.filter((_, j) => j !== i) }))}><Ico d={I.close} size={18} /></button>
          </div>
        </div>
      ))}
      <div className="row gap">
        <input className="grow" placeholder="Add a medication" value={medName} onChange={(e) => setMedName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') addMedCfg(); }} />
        <Seg small options={[{ k: 'acute', label: 'Acute' }, { k: 'preventive', label: 'Prev.' }]} value={medT} onChange={setMedT} />
        <button className="btn primary" onClick={addMedCfg} disabled={!medName.trim() || medDup}>Add</button>
      </div>

      <h3 className="h3">Backup & moving phones</h3>
      <p className="muted small">Everything stays on this phone. Export a backup to Files, iCloud Drive, or AirDrop. Importing merges with what's here, without duplicates.</p>
      <button className="btn ghost wide" onClick={exportData}>Export backup</button>
      <button className="btn ghost wide" onClick={() => fileRef.current?.click()}>Import a backup</button>
      <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={importFile} />
      <p className="muted tiny">Last backup: {data.settings.lastBackupAt ? fmtLong(data.settings.lastBackupAt) : 'never'}
        {persisted != null && ` · Storage ${persisted ? 'protected from cleanup' : 'not yet protected (add to Home Screen)'}`}</p>

      {isIOS && (
        <>
          <h3 className="h3">Scriptable widget</h3>
          <p className="muted small">Sends a short summary to the "Migraine Widget" script: days since the last headache, this month's count, and a 5-week strip for each person. Notes and meds are left out.</p>
          <button className="btn ghost wide" onClick={onWidget}>Update widget now</button>
          <p className="muted tiny">Last sent: {data.settings.lastWidgetSyncAt ? `${fmtLong(data.settings.lastWidgetSyncAt)} ${fmtTime(data.settings.lastWidgetSyncAt)}` : 'never'}</p>
        </>
      )}

      <h3 className="h3">Danger zone</h3>
      <button className="btn ghost danger wide" onClick={() => {
        if (window.confirm('Erase every person and entry on this phone? Export a backup first if you want to keep anything.') && window.confirm('Really erase everything?')) { setData(emptyData()); onClose(); }
      }}>Erase everything on this phone</button>
      <p className="muted tiny center-text">Migraine · data stored on this device only · not medical advice</p>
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
      <p className="muted">Log headaches, spot patterns, and walk into the doctor's office with a real report instead of "uh, a few times?"</p>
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
  const [data, setData] = useState(load);
  const [saveOk, setSaveOk] = useState(true);
  const [tab, setTab] = useState('log');
  const [editing, setEditing] = useState(null);
  const [settings, setSettings] = useState(false);
  const [toast, setToast] = useState(null);
  const toastT = useRef(null);

  useEffect(() => { setSaveOk(save(data)); }, [data]);
  useEffect(() => { navigator.storage?.persist?.().catch(() => {}); }, []);
  const flash = (msg) => { setToast(msg); clearTimeout(toastT.current); toastT.current = setTimeout(() => setToast(null), 2800); };

  const importAny = async (ev) => {
    const f = ev.target.files?.[0]; ev.target.value = '';
    if (!f) return;
    try { const r = mergeImport(data, JSON.parse(await f.text())); setData(r.data); flash(`Restored ${r.added} entries.`); }
    catch (e) { flash(e.message?.includes('Migraine') ? e.message : "Couldn't read that file."); }
  };

  if (!data.profiles.length) {
    return (
      <>
        <Welcome onCreate={(name) => { const p = newProfile(name, 0); setData((d) => ({ ...d, profiles: [p], activeProfileId: p.id })); }} onImport={importAny} />
        {toast && <div className="toast">{toast}</div>}
      </>
    );
  }

  const upsert = (e) => setData((d) => {
    const exists = d.entries.some((x) => x.id === e.id);
    return { ...d, entries: exists ? d.entries.map((x) => (x.id === e.id ? e : x)) : [...d.entries, e] };
  });
  const updateProfile = (id, patch) => setData((d) => ({ ...d, profiles: d.profiles.map((p) => (p.id === id ? { ...p, ...patch } : p)) }));
  const addMed = (name) => setData((d) => (d.meds.some((m) => m.name.toLowerCase() === name.toLowerCase()) ? d : { ...d, meds: [...d.meds, { name, type: 'acute' }] }));
  const rate = (e, medName, v) => upsert(medName
    ? { ...e, meds: e.meds.map((m) => (m.name === medName ? { ...m, relief: v } : m)), updatedAt: new Date().toISOString() }
    : { ...e, reliefSkipped: true, updatedAt: new Date().toISOString() });
  const sendWidget = async () => {
    const payload = widgetPayload(data);
    // Backup copy on the clipboard, in case the link arrives without its data.
    try { await navigator.clipboard.writeText(WIDGET_CLIP_MARK + JSON.stringify(payload)); } catch (e) { /* link alone */ }
    setData((d) => ({ ...d, settings: { ...d.settings, lastWidgetSyncAt: new Date().toISOString() } }));
    window.location.href = widgetUrl(payload);
  };

  const tabs = [
    { k: 'log', label: 'Log', icon: I.log },
    { k: 'his', label: 'History', icon: I.list },
    { k: 'cal', label: 'Calendar', icon: I.cal },
    { k: 'ins', label: 'Insights', icon: I.bars },
    { k: 'rep', label: 'Report', icon: I.doc },
  ];

  return (
    <div className="app">
      <header className="top">
        <div className="brand">⚡ Migraine</div>
        <button className="icon-btn" aria-label="Settings" onClick={() => setSettings(true)}><Ico d={I.gear} /></button>
      </header>
      {!saveOk && <div className="banner warn"><div><b>Couldn't save.</b> Storage may be full or blocked (Private Browsing?). Export a backup now.</div></div>}

      <main>
        {tab === 'log' && (
          <LogScreen data={data} updateProfile={updateProfile} addMed={addMed}
            setActive={(id) => setData((d) => ({ ...d, activeProfileId: id }))}
            onLog={(e) => { upsert(e); flash(`Logged for ${data.profiles.find((p) => p.id === e.profileId)?.name}.`); }}
            onOther={(pid) => setEditing({ entry: newEntry(pid, { severity: 5 }), isNew: true })}
            onRate={rate}
            onBackup={() => setSettings(true)}
            onDismissInstall={() => setData((d) => ({ ...d, settings: { ...d.settings, installDismissed: true } }))}
            onWidget={sendWidget} />
        )}
        {tab === 'his' && <HistoryScreen data={data} onEdit={(e) => setEditing({ entry: e, isNew: false })} />}
        {tab === 'cal' && <CalendarScreen data={data} onEdit={(e) => setEditing({ entry: e, isNew: false })} />}
        {tab === 'ins' && <InsightsScreen data={data} />}
        {tab === 'rep' && <ReportScreen data={data} flash={flash} />}
      </main>

      <nav className="tabs">
        {tabs.map((t) => (
          <button key={t.k} className={tab === t.k ? 'on' : ''} onClick={() => { setTab(t.k); window.scrollTo(0, 0); }}>
            <Ico d={t.icon} /><span>{t.label}</span>
          </button>
        ))}
      </nav>

      {editing && (
        <Editor entry={editing.entry} isNew={editing.isNew} data={data} updateProfile={updateProfile} addMed={addMed}
          onClose={() => setEditing(null)}
          onSave={(e) => { upsert(e); setEditing(null); flash(editing.isNew ? 'Logged.' : 'Saved.'); }}
          onDelete={(id) => { setData((d) => ({ ...d, entries: d.entries.filter((x) => x.id !== id) })); setEditing(null); flash('Deleted.'); }} />
      )}
      {settings && <SettingsSheet data={data} setData={setData} onClose={() => setSettings(false)} flash={flash} onWidget={sendWidget} />}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
