// Targets: Showroom / PBA / Model-wise tracker (same numbers as the manual sheets) + one grid to set the month's targets.
// Owner / GM / Admin set targets; PBA / CRE only view. Achieved = bookings made in the month (cancelled not counted).
import { Fragment, useEffect, useMemo, useState } from 'react'
import Layout from '../../components/Layout'
import { Loading } from '../../components/ui'
import api from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { LeadModal, LR_CSS } from '../leadreports/LeadReportsPage'

const istNow = () => new Date(Date.now() + 330 * 60 * 1000)
const thisMonth = () => istNow().toISOString().slice(0, 7)
const shiftMonth = (m, n) => { const [y, mo] = m.split('-').map(Number); const d = new Date(Date.UTC(y, mo - 1 + n, 1)); return d.toISOString().slice(0, 7) }
const tone = (p) => (p == null ? 'z' : p >= 90 ? 'g' : p >= 60 ? 'a' : 'r')
const BAR = { g: '#22C55E', a: '#F59E0B', r: '#EF4444', z: '#CBD5E1' }

const CSS = `
.tg{--line:#e6ebf4;--ink:#0f172a;--mut:#64748b}
.tg-bar{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-bottom:14px}
.tg-nav{display:flex;align-items:center;gap:6px;background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:4px 6px;font-weight:600}
.tg-nav button{border:0;background:none;font-size:18px;cursor:pointer;padding:2px 8px;color:#475569}
.tg-sel{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:9px 12px;font-weight:600;font-family:inherit;font-size:13.5px}
.tg-seg{display:inline-flex;background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:3px;margin-bottom:14px;flex-wrap:wrap}
.tg-seg button{border:0;background:none;padding:8px 16px;border-radius:11px;font-weight:600;font-size:13.5px;color:#334155;cursor:pointer;font-family:inherit}.tg-seg button.on{background:#2563eb;color:#fff}
.tg-btn{border:1px solid #e2e8f0;background:#fff;border-radius:12px;padding:9px 14px;font-size:13.5px;font-weight:600;color:var(--ink);cursor:pointer;font-family:inherit;white-space:nowrap}
.tg-btn:hover{background:#f8fafc}.tg-btn.pri{background:#2563eb;border-color:#2563eb;color:#fff}.tg-btn.pri:hover{background:#1d4ed8}.tg-btn:disabled{opacity:.5;cursor:default}
.tg-tiles{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:12px;margin-bottom:14px}
.tg-tile{border-radius:18px;padding:14px 16px;min-width:0}.tg-tile .l{font-size:11.5px;font-weight:700;opacity:.85;text-transform:uppercase;letter-spacing:.03em}
.tg-tile .n{font-size:28px;font-weight:700;margin-top:4px;line-height:1.1}.tg-tile small{display:block;margin-top:3px;font-size:12px;opacity:.85}
.tg-card{background:#fff;border-radius:20px;box-shadow:0 8px 28px rgba(15,23,42,.05);margin-bottom:14px;overflow:hidden}
.tg-ch{padding:14px 18px 6px}.tg-h{font-size:16px;font-weight:700;color:var(--ink)}.tg-hs{font-size:12.5px;color:var(--mut);margin-top:1px}
.tg-tw{overflow-x:auto;padding:0 6px 6px}
.tg-t{width:100%;border-collapse:collapse;font-size:13.5px}
.tg-t th{font-size:10.5px;text-transform:uppercase;letter-spacing:.04em;color:#64748b;text-align:right;padding:9px 12px;background:#f1f5fb;white-space:nowrap}
.tg-t th:first-child{text-align:left;border-radius:12px 0 0 12px}.tg-t th:last-child{border-radius:0 12px 12px 0}
.tg-t td{padding:10px 12px;text-align:right;border-bottom:1px solid #f1f5f9;color:var(--ink)}
.tg-t td:first-child{text-align:left;font-weight:600}
.tg-t tr.tot td{font-weight:800;background:#f8fafc;border-bottom:0}.tg-t tr.ck{cursor:pointer}.tg-t tr.ck:hover td{background:#f8fbff}
.tg-bx{display:inline-block;min-width:52px;padding:5px 10px;border-radius:10px;font-weight:700;text-align:center}
.tg-g{background:#DCFCE7;color:#166534}.tg-a{background:#FEF3C7;color:#92400E}.tg-r{background:#FEE2E2;color:#991B1B}.tg-z{background:#f1f5f9;color:#64748b}
.tg-b2{height:7px;background:#e8edf5;border-radius:6px;width:100px;overflow:hidden;display:inline-block;vertical-align:middle}.tg-b2 i{display:block;height:100%}
.tg-rk{display:inline-block;width:28px;height:28px;line-height:28px;border-radius:50%;background:#e0e7ff;color:#3730a3;font-weight:800;font-size:12px;text-align:center}.tg-rk.f{background:#FDE68A;color:#78350F}
.tg-ft{padding:8px 18px 14px;color:var(--mut);font-size:12px}
.tg-chips{display:flex;flex-wrap:wrap;gap:8px;padding:4px 0 2px}.tg-chip{border-radius:8px;padding:5px 10px;font-size:12px;background:#f3f6fb}.tg-chip b{font-weight:700}
.tg-mx td,.tg-mx th{padding:6px 7px;font-size:12.5px;text-align:right}.tg-mx td.t{color:#64748b}.tg-mx td.a2{font-weight:700;color:#4c1d95;background:#fefce8}
.tg-mx tr.al td:first-child{text-align:right;font-weight:700;color:#4c1d95}
.tg-minis{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:8px;margin:14px 0}.tg-minis>div{border-radius:14px;padding:10px 12px}.tg-minis small{display:block;font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:.03em;opacity:.85}.tg-minis b{font-size:20px}
.tg-lk{border:0;background:none;color:#2563eb;font-weight:600;cursor:pointer;font-family:inherit;padding:0 0 4px;font-size:13px}.tg-t tr.ck{cursor:pointer}@media(max-width:800px){.tg-minis{grid-template-columns:repeat(2,minmax(0,1fr))}}
.tg-empty{padding:26px;text-align:center;color:#94a3b8;font-size:13.5px}
.tg-ov{position:fixed;inset:0;background:rgba(15,23,42,.45);z-index:200;display:flex;align-items:flex-start;justify-content:center;padding:28px 16px;overflow:auto}
.tg-dlg{background:#fff;border-radius:22px;width:min(1100px,100%);box-shadow:0 30px 80px rgba(0,0,0,.3);padding:20px 22px;max-height:calc(100vh - 56px);display:flex;flex-direction:column}
.tg-dlg input.i{border:1px solid #d6dde9;border-radius:9px;padding:6px 2px;width:46px;text-align:center;font-size:13px;font-family:inherit}.tg-dlg input.i.f{background:#eff6ff;border-color:#93c5fd}
.tg-note{background:#fffbeb;border:1px solid #fde68a;border-radius:12px;padding:9px 13px;color:#78350f;font-size:12.5px;margin-top:10px}
@media(max-width:1100px){.tg-tiles{grid-template-columns:repeat(3,minmax(0,1fr))}}@media(max-width:640px){.tg-tiles{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media print{.tg-bar button,.tg-seg,.tg-sel{display:none}}
`
const Box = ({ p, children }) => <span className={`tg-bx tg-${tone(p)}`}>{children ?? (p == null ? '—' : p + '%')}</span>
const Bar = ({ p }) => <span className="tg-b2"><i style={{ width: Math.min(100, p || 0) + '%', background: BAR[tone(p)] }} /></span>
const Rk = ({ n }) => (n ? <span className={`tg-rk${n === 1 ? ' f' : ''}`}>{n}</span> : null)

function rankMap(rows, key) {                       // rank by % achieved; rows without a target are not ranked
  const ok = rows.filter((r) => r.target > 0).sort((a, b) => b.pct - a.pct)
  const m = new Map(); let last = null, pos = 0
  ok.forEach((r, i) => { if (r.pct !== last) { pos = i + 1; last = r.pct } m.set(r[key], pos) })
  return m
}
function csv(name, head, rows) {
  const q = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"'
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['﻿' + [head, ...rows].map((r) => r.map(q).join(',')).join('\n')], { type: 'text/csv' }))
  a.download = name; a.click(); URL.revokeObjectURL(a.href)
}

function Pop({ pop, setPop, month, monthLabel, d, people, rooms, rp, rr }) {
  const room = pop.kind === 'room' ? rooms.find((r) => r.id === pop.id) : null
  const pba = pop.kind === 'pba' ? people.find((p) => p.user_id === pop.id) : null
  const who = room || pba
  const [tab, setTab] = useState(pop.kind === 'room' ? 'pbas' : 'models')
  const [bk, setBk] = useState(null)
  const { user } = useAuth()
  const mgr = ['OWNER', 'GM', 'ADMIN'].includes(user?.role)      // they can open a customer's quick view from the bookings list
  const [qv, setQv] = useState(null)
  const list = room ? people.filter((p) => (p.branch_id ?? 0) === room.id) : pba ? [pba] : []
  useEffect(() => { setTab(pop.kind === 'room' ? 'pbas' : 'models') }, [pop.kind, pop.id])
  useEffect(() => {
    if (!who) return
    setBk(null)
    api.get('/targets/bookings', { params: { month, ...(room ? { branch_id: room.id || undefined } : { user_id: pba.user_id }) } }).then((r) => setBk(r.data.rows)).catch(() => setBk(false))
  }, [month, pop.kind, pop.id])
  if (!who) return null
  const rows = d.models.map((m) => {
    const t = list.reduce((a, p) => a + (p.cells[m.id]?.target || 0), 0), a = list.reduce((x, p) => x + (p.cells[m.id]?.achieved || 0), 0)
    return { ...m, t, a, pct: t ? Math.round(a * 100 / t) : null }
  }).filter((m) => m.t || m.a)
  const rank = room ? rr.get(room.id) : rp.get(pba.user_id)
  const dash = (v) => (v == null ? '—' : v)
  const mini = [['Target', who.target, '#E0E7FF', '#3730A3'], ['Achieved', who.achieved, '#DCFCE7', '#166534'], ['% of month', who.pct == null ? '—' : who.pct + '%', '#FEF3C7', '#92400E'],
    ['Short fall', Math.max(who.sf, 0), '#FEE2E2', '#991B1B'], ['Till-date target', who.till, '#DBEAFE', '#1E40AF'], ['Required / day', dash(who.req), '#EDE9FE', '#4C1D95'], ['Rank', rank ? '#' + rank : '—', '#FDE68A', '#78350F']]
  const close = () => setPop(null)
  return (
    <div className="tg-ov" onMouseDown={(e) => { if (e.target === e.currentTarget) close() }}>
      <div className="tg-dlg" style={{ width: 'min(980px,100%)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'flex-start' }}>
          <div>
            {pop.from && <button className="tg-lk" onClick={() => setPop(pop.from)}>‹ Back to {pop.from.name}</button>}
            <div style={{ fontSize: 20, fontWeight: 700 }}>{who.name}</div>
            <div className="tg-hs">{room ? 'Showroom' : `PBA · ${pba.branch_name || ''}`} · {monthLabel}</div></div>
          <button className="tg-btn" onClick={close}>✕</button></div>
        <div className="tg-minis">{mini.map(([l, n, bg, fg]) => <div key={l} style={{ background: bg, color: fg }}><small>{l}</small><b>{n}</b></div>)}</div>
        <div className="tg-seg" style={{ marginBottom: 10 }}>
          {(room ? [['pbas', `PBAs (${list.length})`], ['models', 'Models'], ['bk', `Bookings${bk ? ' (' + bk.length + ')' : ''}`]] : [['models', 'Models'], ['bk', `Bookings${bk ? ' (' + bk.length + ')' : ''}`]])
            .map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
        <div style={{ overflow: 'auto', flex: 1, minHeight: 0 }}>
          {tab === 'pbas' && (
            <table className="tg-t"><thead><tr><th>PBA</th><th>Target</th><th>Till-date</th><th>Achieved</th><th>% of month</th><th>Short fall</th><th>Rank</th></tr></thead>
              <tbody>{list.map((p) => (
                <tr key={p.user_id} className="ck" onClick={() => setPop({ kind: 'pba', id: p.user_id, from: { kind: 'room', id: room.id, name: room.name } })}>
                  <td>{p.name}</td><td>{p.target}</td><td>{p.till}</td><td><b>{p.achieved}</b></td><td>{p.target ? <Box p={p.pct} /> : <Box p={null}>no target</Box>}</td>
                  <td>{Math.max(p.sf, 0)}</td><td><Rk n={rp.get(p.user_id)} /></td></tr>))}
                {!list.length && <tr><td colSpan={7} className="tg-empty">No PBAs here.</td></tr>}</tbody></table>)}
          {tab === 'models' && (
            <table className="tg-t"><thead><tr><th>Model</th><th>Target</th><th>Achieved</th><th style={{ textAlign: 'left', paddingLeft: 20 }}>Progress</th><th>Short fall</th></tr></thead>
              <tbody>{rows.map((m) => (
                <tr key={m.id}><td>{m.name}</td><td>{m.t}</td><td><b>{m.a}</b></td><td style={{ textAlign: 'left', paddingLeft: 20 }}><Bar p={m.pct} /> &nbsp;{m.pct == null ? <Box p={null}>no target</Box> : <Box p={m.pct} />}</td><td>{Math.max(m.t - m.a, 0)}</td></tr>))}
                {!rows.length && <tr><td colSpan={5} className="tg-empty">No targets or bookings for any model yet.</td></tr>}</tbody></table>)}
          {tab === 'bk' && (bk === null ? <div className="tg-empty">Loading…</div> : bk === false ? <div className="tg-empty">Could not load the bookings.</div> : (
            <table className="tg-t"><thead><tr><th>Customer</th>{room && <th style={{ textAlign: 'left' }}>PBA</th>}<th style={{ textAlign: 'left' }}>Model</th><th>Booking no</th><th>Booked on</th><th>Stage</th></tr></thead>
              <tbody>{bk.map((r) => (
                <tr key={r.lead_id} className={mgr ? 'ck' : undefined} title={mgr ? 'Click to see this customer' : undefined} onClick={mgr ? () => setQv(r.lead_id) : undefined}><td><b>{r.customer}</b><div className="tg-hs" style={{ fontWeight: 400 }}>{r.mobile}</div></td>{room && <td style={{ textAlign: 'left' }}>{r.pba || '—'}</td>}<td style={{ textAlign: 'left' }}>{r.model || '—'}</td>
                  <td>{r.booking_no}</td><td>{r.booked_at ? new Date(r.booked_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}</td>
                  <td><span className="tg-bx tg-z" style={{ minWidth: 0, fontSize: 11 }}>{(r.stage || '').replace(/_/g, ' ')}</span></td></tr>))}
                {!bk.length && <tr><td colSpan={6} className="tg-empty">No bookings in this month.</td></tr>}</tbody></table>))}
        </div>
      </div>
      {qv && <div className="lr"><style>{LR_CSS}</style><LeadModal id={qv} onClose={() => setQv(null)} /></div>}
    </div>
  )
}

export default function TargetsPage() {
  const [month, setMonth] = useState(thisMonth())
  const [d, setD] = useState(null)
  const [tab, setTab] = useState(() => { const t = new URLSearchParams(window.location.search).get('tab'); return ['showroom', 'pba', 'model'].includes(t) ? t : 'showroom' })
  const [pop, setPop] = useState(null)               // { kind: 'room' | 'pba', id, from }
  const [branch, setBranch] = useState('')
  const [allModels, setAllModels] = useState(false)
  const [dlg, setDlg] = useState(null)               // { vals, branch }
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)

  const load = () => { setD(null); api.get('/targets', { params: { month } }).then((r) => setD(r.data)).catch(() => setD(false)) }
  useEffect(() => { load() }, [month])

  const now = istNow(), cur = thisMonth()
  const [yy, mm] = month.split('-').map(Number)
  const dim = new Date(Date.UTC(yy, mm, 0)).getUTCDate()
  const isCur = month === cur, past = month < cur
  const day = isCur ? now.getUTCDate() : past ? dim : 0
  const daysLeft = isCur ? dim - day : past ? 0 : dim
  const monthLabel = new Date(Date.UTC(yy, mm - 1, 1)).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })

  const calc = useMemo(() => {
    if (!d) return null
    const pbas = (d.pbas || []).filter((p) => !branch || String(p.branch_id) === branch)
    const enrich = (r) => {
      const till = Math.round(r.target * day / dim), sf = r.target - r.achieved
      return { ...r, till, sf, pct: r.target ? Math.round(r.achieved * 100 / r.target) : null,
        pctTill: till ? Math.round(r.achieved * 100 / till) : null, req: daysLeft && sf > 0 ? Math.ceil(sf / daysLeft) : null }
    }
    const people = pbas.map(enrich)
    const br = new Map()
    pbas.forEach((p) => { const k = p.branch_id ?? 0; const b = br.get(k) || { id: k, name: p.branch_name || 'No branch', target: 0, achieved: 0 }; b.target += p.target; b.achieved += p.achieved; br.set(k, b) })
    const rooms = [...br.values()].sort((a, b) => a.name.localeCompare(b.name)).map(enrich)
    const tT = people.reduce((a, p) => a + p.target, 0), tA = people.reduce((a, p) => a + p.achieved, 0)
    const tot = enrich({ target: tT, achieved: tA })
    const mt = (d.models || []).map((m) => ({ ...m, t: pbas.reduce((a, p) => a + (p.cells[m.id]?.target || 0), 0), a: pbas.reduce((a, p) => a + (p.cells[m.id]?.achieved || 0), 0) }))
    return { people, rooms, tot, mt, rp: rankMap(people, 'user_id'), rr: rankMap(rooms, 'id') }
  }, [d, branch, day, dim, daysLeft])

  if (d === null) return <Layout title="Targets"><Loading /></Layout>
  if (d === false) return <Layout title="Targets"><div className="hint">Could not load targets.</div></Layout>

  const { people, rooms, tot, mt, rp, rr } = calc
  const canEdit = d.can_edit && !past
  const branches = [...new Map((d.pbas || []).map((p) => [p.branch_id, p.branch_name || 'No branch'])).entries()]
  const cols = (allModels ? d.models : d.models.filter((m) => mt.find((x) => x.id === m.id && (x.t || x.a))))
  const dash = (v) => (v == null ? '—' : v)

  function openDlg() {
    const vals = {}; d.pbas.forEach((p) => d.models.forEach((m) => { vals[p.user_id + '_' + m.id] = String(p.cells[m.id]?.target ?? 0) }))
    setMsg(null); setDlg({ vals, branch: branch || '' })
  }
  async function copyLast() {
    try {
      const r = await api.get('/targets', { params: { month: shiftMonth(month, -1) } })
      const vals = { ...dlg.vals }
      r.data.pbas.forEach((p) => d.models.forEach((m) => { if (vals[p.user_id + '_' + m.id] !== undefined) vals[p.user_id + '_' + m.id] = String(p.cells[m.id]?.target ?? 0) }))
      setDlg({ ...dlg, vals }); setMsg('Last month’s targets copied — check them and press Save.')
    } catch (e) { setMsg('Could not read last month’s targets.') }
  }
  async function save() {
    setBusy(true); setMsg(null)
    try {
      const cells = []
      d.pbas.forEach((p) => d.models.forEach((m) => { cells.push({ user_id: p.user_id, model_id: m.id, qty: Math.max(0, parseInt(dlg.vals[p.user_id + '_' + m.id] || '0', 10) || 0) }) }))
      await api.put('/targets', { month, cells })
      setDlg(null); load()
    } catch (e) { setMsg(e.response?.data?.detail || 'Could not save.') } finally { setBusy(false) }
  }
  function exportIt() {
    if (tab === 'showroom') csv(`targets-showroom-${month}.csv`, ['Showroom', 'Monthly target', 'Achieved', '% of month', 'Short fall', 'Required per day', 'Rank'],
      [...rooms.map((r) => [r.name, r.target, r.achieved, r.pct ?? '', r.sf, r.req ?? '', rr.get(r.id) ?? '']), ['S.K total', tot.target, tot.achieved, tot.pct ?? '', tot.sf, tot.req ?? '', '']])
    else if (tab === 'pba') csv(`targets-pba-${month}.csv`, ['PBA', 'Showroom', 'Month target', 'Till-date target', 'Achieved', '% of month', '% of till-date', 'Short fall', 'Required per day', 'Rank'],
      [...people.map((p) => [p.name, p.branch_name, p.target, p.till, p.achieved, p.pct ?? '', p.pctTill ?? '', p.sf, p.req ?? '', rp.get(p.user_id) ?? '']), ['S.K total', '', tot.target, tot.till, tot.achieved, tot.pct ?? '', tot.pctTill ?? '', tot.sf, tot.req ?? '', '']])
    else csv(`targets-models-${month}.csv`, ['PBA', 'Line', ...cols.map((m) => m.name), 'Total'],
      [...people.flatMap((p) => [[p.name, 'Target', ...cols.map((m) => p.cells[m.id]?.target || 0), p.target], ['', 'Achieved', ...cols.map((m) => p.cells[m.id]?.achieved || 0), p.achieved]]),
        ['S.K total', 'Target', ...cols.map((m) => mt.find((x) => x.id === m.id).t), tot.target], ['', 'Achieved', ...cols.map((m) => mt.find((x) => x.id === m.id).a), tot.achieved]])
  }

  const tiles = [
    ['Monthly target', tot.target, `${people.length} PBA${people.length === 1 ? '' : 's'} · ${rooms.length} showroom${rooms.length === 1 ? '' : 's'}`, '#E0E7FF', '#3730A3'],
    ['Achieved', tot.achieved, 'bookings this month', '#DCFCE7', '#166534'],
    ['Achievement', tot.pct == null ? '—' : tot.pct + '%', `expected by today: ${Math.round(day * 100 / dim)}%`, '#FEF3C7', '#92400E'],
    ['Short fall', Math.max(tot.sf, 0), 'still to book', '#FEE2E2', '#991B1B'],
    ['Days left', daysLeft, tot.req ? `~${tot.req} bookings a day to hit target` : tot.target && tot.sf <= 0 ? 'target met' : '—', '#EDE9FE', '#4C1D95'],
  ]

  return (
    <Layout title="Targets">
      <style>{CSS}</style>
      <div className="tg">
        <div className="tg-bar">
          <div className="tg-nav"><button onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>{monthLabel}<button onClick={() => setMonth(shiftMonth(month, 1))}>›</button></div>
          {branches.length > 1 && (
            <select className="tg-sel" value={branch} onChange={(e) => setBranch(e.target.value)}>
              <option value="">All branches</option>{branches.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
            </select>)}
          <div style={{ flex: 1 }} />
          <button className="tg-btn" onClick={exportIt}>⬇ Excel</button>
          <button className="tg-btn" onClick={() => window.print()}>⬇ PDF</button>
          {canEdit && <button className="tg-btn pri" onClick={openDlg}>✎ Set targets</button>}
        </div>
        {d.can_edit && past && <div className="tg-hs" style={{ marginBottom: 8 }}>Past months can't be changed.</div>}
        <div className="tg-seg">{[['showroom', 'Showroom'], ['pba', 'PBA'], ['model', 'Model-wise']].map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>

        <div className="tg-tiles">{tiles.map(([l, n, s, bg, fg]) => <div key={l} className="tg-tile" style={{ background: bg, color: fg }}><div className="l">{l}</div><div className="n">{n}</div><small>{s}</small></div>)}</div>

        {tab === 'showroom' && (
          <div className="tg-card"><div className="tg-ch"><div className="tg-h">Showroom target v/s achievement</div><div className="tg-hs">Click a showroom for its PBAs, models and bookings.</div></div>
            {!rooms.length ? <div className="tg-empty">No showrooms to show.</div> : (
              <div className="tg-tw"><table className="tg-t"><thead><tr><th>Showroom</th><th>Monthly target</th><th>Achieved</th><th style={{ textAlign: 'left', paddingLeft: 20 }}>% of month target</th><th>Short fall</th><th>Required / day</th><th>Rank</th></tr></thead>
                <tbody>{rooms.map((r) => (
                  <tr key={r.id} className="ck" onClick={() => setPop({ kind: 'room', id: r.id })}>
                    <td>{r.name}</td><td>{r.target}</td><td><b>{r.achieved}</b></td>
                    <td style={{ textAlign: 'left', paddingLeft: 20 }}><Bar p={r.pct} /> &nbsp;<Box p={r.pct} /></td>
                    <td><span className={`tg-bx tg-${r.sf <= 0 ? 'g' : 'r'}`} style={{ minWidth: 40 }}>{Math.max(r.sf, 0)}</span></td><td>{dash(r.req)}</td><td><Rk n={rr.get(r.id)} /></td></tr>))}
                  <tr className="tot"><td>S.K total</td><td>{tot.target}</td><td>{tot.achieved}</td><td style={{ textAlign: 'left', paddingLeft: 20 }}><Bar p={tot.pct} /> &nbsp;<Box p={tot.pct} /></td><td>{Math.max(tot.sf, 0)}</td><td>{dash(tot.req)}</td><td /></tr></tbody></table></div>)}
            <div className="tg-ft">Green 90%+ · Amber 60–89% · Red below 60%. “Required / day” shows a dash when no days are left or the target is already met.</div></div>)}

        {tab === 'pba' && (
          <div className="tg-card"><div className="tg-ch"><div className="tg-h">PBA-wise target v/s achievement</div><div className="tg-hs">Click a PBA for the models they sold and the customers behind the number.</div></div>
            {!people.length ? <div className="tg-empty">No PBAs to show.</div> : (
              <div className="tg-tw"><table className="tg-t"><thead><tr><th>PBA</th><th>Month target</th><th>Till-date target</th><th>Achieved</th><th>% of month</th><th>% of till-date</th><th>Short fall</th><th>Required / day</th><th>Rank</th></tr></thead>
                <tbody>{people.map((p) => (
                  <Fragment key={p.user_id}>
                    <tr className="ck" onClick={() => setPop({ kind: 'pba', id: p.user_id })}>
                      <td>{p.name}<div className="tg-hs" style={{ fontWeight: 400 }}>{p.branch_name}</div></td><td>{p.target}</td><td>{p.till}</td><td><b>{p.achieved}</b></td>
                      <td>{p.target ? <Box p={p.pct} /> : <Box p={null}>no target</Box>}</td><td>{p.till ? <Box p={p.pctTill} /> : <Box p={null}>no target</Box>}</td>
                      <td><span className={`tg-bx tg-${p.sf <= 0 ? 'g' : 'r'}`} style={{ minWidth: 40 }}>{p.target ? p.sf : p.sf < 0 ? p.sf : 0}</span></td><td>{dash(p.req)}</td><td><Rk n={rp.get(p.user_id)} /></td></tr>
                  </Fragment>))}
                  <tr className="tot"><td>S.K total</td><td>{tot.target}</td><td>{tot.till}</td><td>{tot.achieved}</td><td><Box p={tot.pct} /></td><td><Box p={tot.pctTill} /></td><td>{tot.sf}</td><td>{dash(tot.req)}</td><td /></tr></tbody></table></div>)}
            <div className="tg-ft">Till-date target = month target × days gone ÷ days in the month, so a PBA is judged fairly part-way through the month. A negative short fall means ahead of target.</div></div>)}

        {tab === 'model' && (
          <div className="tg-card"><div className="tg-ch" style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <div><div className="tg-h">Model-wise target v/s achievement</div><div className="tg-hs">Grey = target · yellow = achieved. Two lines per PBA, as in the manual sheet.</div></div>
            <label style={{ fontSize: 12.5, color: '#475569' }}><input type="checkbox" checked={allModels} onChange={(e) => setAllModels(e.target.checked)} /> Show all models</label></div>
            {!people.length || !cols.length ? <div className="tg-empty">No targets or bookings for any model yet.</div> : (
              <div className="tg-tw"><table className="tg-t tg-mx"><thead><tr><th>PBA</th>{cols.map((m) => <th key={m.id}>{m.name}</th>)}<th>Total</th><th>% achd</th></tr></thead>
                <tbody>{people.map((p) => (
                  <Fragment key={p.user_id}>
                    <tr><td rowSpan={2} style={{ verticalAlign: 'middle', textAlign: 'left', cursor: 'pointer', color: '#2563eb' }} onClick={() => setPop({ kind: 'pba', id: p.user_id })}>{p.name}</td>{cols.map((m) => <td key={m.id} className="t">{p.cells[m.id]?.target || 0}</td>)}<td className="t"><b>{p.target}</b></td><td rowSpan={2} style={{ verticalAlign: 'middle' }}>{p.target ? <Box p={p.pct} /> : '—'}</td></tr>
                    <tr className="al">{cols.map((m) => <td key={m.id} className="a2">{p.cells[m.id]?.achieved || 0}</td>)}<td className="a2"><b>{p.achieved}</b></td></tr>
                  </Fragment>))}
                  <tr className="tot"><td style={{ textAlign: 'left' }}>S.K target</td>{cols.map((m) => <td key={m.id}>{mt.find((x) => x.id === m.id).t}</td>)}<td>{tot.target}</td><td rowSpan={2} style={{ verticalAlign: 'middle' }}><Box p={tot.pct} /></td></tr>
                  <tr className="tot"><td style={{ textAlign: 'left' }}>Achieved</td>{cols.map((m) => <td key={m.id}>{mt.find((x) => x.id === m.id).a}</td>)}<td>{tot.achieved}</td></tr></tbody></table></div>)}
            <div className="tg-ft">Models with no target and no bookings are hidden. Tick “Show all models” to see every column.</div></div>)}
      </div>

      {pop && <Pop pop={pop} setPop={setPop} month={month} monthLabel={monthLabel} d={d} people={people} rooms={rooms} rp={rp} rr={rr} day={day} dim={dim} daysLeft={daysLeft} />}
      {dlg && (
        <div className="tg-ov" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) setDlg(null) }}>
          <div className="tg-dlg">
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
              <div><div style={{ fontSize: 20, fontWeight: 700 }}>Set targets · {monthLabel}</div><div className="tg-hs">Type the number of bikes to book for each PBA and model. Totals add up by themselves.</div></div>
              <button className="tg-btn" disabled={busy} onClick={() => setDlg(null)}>✕</button></div>
            <div style={{ display: 'flex', gap: 10, margin: '12px 0', flexWrap: 'wrap' }}>
              {branches.length > 1 && <select className="tg-sel" value={dlg.branch} onChange={(e) => setDlg({ ...dlg, branch: e.target.value })}><option value="">All branches</option>{branches.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select>}
              <div style={{ flex: 1 }} /><button className="tg-btn" disabled={busy} onClick={copyLast}>Copy last month’s targets</button></div>
            <div style={{ overflow: 'auto', flex: 1, minHeight: 0 }}>
              <table className="tg-t tg-mx"><thead><tr><th style={{ position: 'sticky', left: 0, zIndex: 1 }}>PBA</th>{d.models.map((m) => <th key={m.id}>{m.name}</th>)}<th>Total</th></tr></thead>
                <tbody>{d.pbas.filter((p) => !dlg.branch || String(p.branch_id) === dlg.branch).map((p) => (
                  <tr key={p.user_id}><td style={{ textAlign: 'left', position: 'sticky', left: 0, background: '#fff' }}>{p.name}<div className="tg-hs" style={{ fontWeight: 400 }}>{p.branch_name}</div></td>
                    {d.models.map((m) => { const k = p.user_id + '_' + m.id; const v = dlg.vals[k]
                      return <td key={m.id}><input className={`i${parseInt(v || '0', 10) > 0 ? ' f' : ''}`} type="number" min="0" value={v} onChange={(e) => setDlg({ ...dlg, vals: { ...dlg.vals, [k]: e.target.value } })} /></td> })}
                    <td><b>{d.models.reduce((a, m) => a + (parseInt(dlg.vals[p.user_id + '_' + m.id] || '0', 10) || 0), 0)}</b></td></tr>))}</tbody></table>
            </div>
            <div className="tg-note">Targets for past months are locked. Each save records who set the target.</div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginTop: 12 }}>
              <span style={{ fontSize: 12.5, color: msg && msg.startsWith('Could') ? '#b91c1c' : '#64748b' }}>{msg || ''}</span>
              <div style={{ display: 'flex', gap: 8 }}><button className="tg-btn" disabled={busy} onClick={() => setDlg(null)}>Cancel</button><button className="tg-btn pri" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save targets'}</button></div></div>
          </div>
        </div>)}
    </Layout>
  )
}
