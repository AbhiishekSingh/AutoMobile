// Follow-up "Updates history": one row per follow-up saved by a PBA or a CRE (who, when, status, remark, next call).
// Lives inside the Follow-up schedule tab of the CRE's Leads & Follow-ups page; read-only, filterable, downloadable as Excel.
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../../lib/api'
import { Empty, Loading, Pager } from '../../components/ui'
import BranchFilter, { useBranchFilter } from '../../components/BranchFilter'

const PAGE = 20
const pretty = (v) => (v ? v.replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase()) : null)
const ROLE_TAG = { PBA: { background: '#ede9fe', color: '#5b21b6' }, CRE: { background: '#cffafe', color: '#155e75' } }

export function ViewSwitch({ view, onChange }) {
  const b = (k, l) => (
    <button key={k} type="button" onClick={() => onChange(k)}
            style={{ border: 0, cursor: 'pointer', padding: '6px 14px', borderRadius: 8, fontSize: 12.5, background: view === k ? '#fff' : 'transparent', color: view === k ? '#2f6fe4' : '#475569', fontWeight: view === k ? 700 : 500, boxShadow: view === k ? '0 1px 2px rgba(0,0,0,.1)' : 'none' }}>{l}</button>)
  return <span style={{ display: 'inline-flex', background: '#eaf0f8', borderRadius: 10, padding: 3 }}>{b('schedule', 'Schedule')}{b('history', 'Updates history')}</span>
}

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
function rangeOf(p, from, to) {
  const t = new Date(); const d0 = new Date(t.getFullYear(), t.getMonth(), t.getDate())
  if (p === 'today') return [iso(d0), iso(d0)]
  if (p === 'week') { const m = new Date(d0); m.setDate(d0.getDate() - ((d0.getDay() + 6) % 7)); return [iso(m), iso(d0)] }
  if (p === 'month') return [iso(new Date(t.getFullYear(), t.getMonth(), 1)), iso(d0)]
  if (p === 'last_month') return [iso(new Date(t.getFullYear(), t.getMonth() - 1, 1)), iso(new Date(t.getFullYear(), t.getMonth(), 0))]
  if (p === 'custom') return [from || undefined, to || undefined]
  return [undefined, undefined]   // all time
}
function dayText(v) { return new Date(v).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) }
function timeText(v) { return new Date(v).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).replace(/\b(am|pm)\b/i, (m) => m.toLowerCase()) }
function nextText(v) {
  if (!v) return '—'
  const d = new Date(v)
  return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }), hour: 'numeric', minute: '2-digit', hour12: true }).replace(/\b(am|pm)\b/i, (m) => m.toLowerCase())
}

export default function FollowupHistory({ switcher, source = '', extraFilter = null }) {
  const branch = useBranchFilter()
  const [bucket, setBucket] = useState('all')
  const [search, setSearch] = useState('')
  const [preset, setPreset] = useState('month')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [person, setPerson] = useState('')
  const [page, setPage] = useState(1)
  const [data, setData] = useState(null)
  const [busy, setBusy] = useState(false)
  const [df, dt] = rangeOf(preset, from, to)
  const params = () => ({ ...branch.params, source: source || undefined, search: search || undefined, date_from: df, date_to: dt, user_id: person || undefined, bucket })
  useEffect(() => {
    if (!branch.ready) return undefined
    setData(null)
    const t = setTimeout(() => {
      api.get('/followups/history', { params: { ...params(), page, page_size: PAGE } }).then((r) => setData(r.data)).catch(() => setData(false))
    }, 250)
    return () => clearTimeout(t)
  }, [source, search, preset, from, to, person, bucket, page, branch.ready, branch.branchId])
  useEffect(() => { setPage(1) }, [source, search, preset, from, to, person, bucket])
  async function download() {
    setBusy(true)
    try {
      const r = await api.get('/followups/history/export', { params: params(), responseType: 'blob' })
      const a = document.createElement('a'); a.href = URL.createObjectURL(r.data); a.download = 'follow-up-history.xlsx'; a.click()
    } catch { /* ignore */ } finally { setBusy(false) }
  }
  const counts = data?.counts || {}
  const chip = (k, l) => <button key={k} className={'btn btn-sm ' + (bucket === k ? 'btn-primary' : 'btn-outline')} onClick={() => setBucket(k)}>{l} <strong style={{ marginLeft: 6 }}>{counts[k] ?? 0}</strong></button>
  return (
    <div className="card">
      <style>{`.fh-table{width:100%;font-size:13px}.fh-table th,.fh-table td{padding:11px 10px;vertical-align:top}.fh-table th:first-child,.fh-table td:first-child{padding-left:14px}.fh-table td.nw,.fh-table th.nw{white-space:nowrap;width:1%}.fh-table .sub{display:block;font-size:12px;color:#64748b;margin-top:2px;line-height:1.3}`}</style>
      <div className="card-header" style={{ display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {switcher}
          {chip('all', 'All')}{chip('today', 'Today')}{chip('pba', 'By PBA')}{chip('cre', 'By CRE')}
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <input className="input" style={{ maxWidth: 210 }} placeholder="Search name / mobile / enquiry" value={search} onChange={(e) => setSearch(e.target.value)} />
          <select className="input" style={{ maxWidth: 150 }} value={preset} onChange={(e) => setPreset(e.target.value)} title="Date">
            <option value="today">Today</option><option value="week">This week</option><option value="month">This month</option>
            <option value="last_month">Last month</option><option value="all">All time</option><option value="custom">Custom…</option>
          </select>
          {preset === 'custom' && <><input className="input" type="date" style={{ maxWidth: 150 }} value={from} onChange={(e) => setFrom(e.target.value)} /><input className="input" type="date" style={{ maxWidth: 150 }} value={to} onChange={(e) => setTo(e.target.value)} /></>}
          <select className="input" style={{ maxWidth: 170 }} value={person} onChange={(e) => setPerson(e.target.value)} title="Updated by">
            <option value="">All people</option>
            {data?.people?.map((p) => <option key={p.user_id} value={p.user_id}>{p.name} ({p.role})</option>)}
          </select>
          <BranchFilter branch={branch} onChange={() => setPage(1)} />
          {extraFilter}
          <span style={{ flex: 1 }} />
          <button className="btn btn-outline btn-sm" disabled={busy} onClick={download} style={{ color: '#166534', borderColor: '#16a34a' }}>⭳ Excel</button>
        </div>
      </div>
      {data === null ? <Loading /> : data === false ? <div className="hint">Could not load.</div> : (
        <div className="table-wrap">
          <table className="data-table fh-table">
            <thead><tr><th className="nw">Updated</th><th className="nw">Customer</th><th className="nw">Updated by</th><th>Status · Disposition</th><th>Remark</th><th className="nw">Next follow-up</th><th className="nw"></th></tr></thead>
            <tbody>{data.rows.map((r) => (
              <tr key={r.id}>
                <td className="nw"><span style={{ fontWeight: 600 }}>{dayText(r.updated_at)}</span><span className="sub">{timeText(r.updated_at)}</span></td>
                <td className="nw"><span style={{ fontWeight: 600 }}>{r.customer}</span><span className="sub">{r.enquiry_no}</span></td>
                <td className="nw"><span style={{ fontWeight: 600, display: 'block' }}>{r.by || '—'}</span>{r.by_role && <span style={{ display: 'inline-block', marginTop: 3, padding: '1px 8px', borderRadius: 99, fontSize: 11, fontWeight: 600, ...(ROLE_TAG[r.by_role] || {}) }}>{r.by_role}</span>}</td>
                <td><span style={{ fontWeight: 600 }}>{r.status || '—'}</span><span className="sub">{r.disposition || pretty(r.call_outcome) || '—'}</span></td>
                <td>{r.remark || '—'}{r.customer_feedback && <span className="sub">Customer: {r.customer_feedback}</span>}</td>
                <td className="nw">{nextText(r.next_followup_at)}</td>
                <td className="nw" style={{ textAlign: 'right' }}><Link className="btn btn-outline btn-sm" to={`/leads/${r.lead_id}`}>Open</Link></td>
              </tr>))}</tbody>
          </table>
          {!data.rows.length && <Empty>No follow-up updates in this view.</Empty>}
        </div>)}
      {data && <Pager total={data.total} page={page} pageSize={PAGE} onPage={setPage} />}
    </div>
  )
}
