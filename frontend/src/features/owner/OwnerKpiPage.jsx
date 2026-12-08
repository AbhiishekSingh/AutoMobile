// Owner KPI view: sales-funnel conversion (enquiry -> delivered) and deal-workflow speed (time per hand-over, longest waiting).
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Layout from '../../components/Layout'
import StatTile from '../../components/StatTile'
import Tabs, { Tab } from '../../components/Tabs'
import { Loading, Empty, fmtDateTime } from '../../components/ui'
import api from '../../lib/api'

const PERIODS = [['day', 'Daily'], ['week', 'Weekly'], ['month', 'Monthly'], ['quarter', 'Quarterly'], ['year', 'Yearly']]
const iso = (d) => d.toISOString().slice(0, 10)
const today = () => iso(new Date(Date.now() + 330 * 60 * 1000))
function shift(period, on, dir) {
  const d = new Date(on + 'T00:00:00Z')
  if (period === 'day') d.setUTCDate(d.getUTCDate() + dir)
  else if (period === 'week') d.setUTCDate(d.getUTCDate() + 7 * dir)
  else if (period === 'month') d.setUTCMonth(d.getUTCMonth() + dir, 1)
  else if (period === 'quarter') d.setUTCMonth(d.getUTCMonth() + 3 * dir, 1)
  else d.setUTCFullYear(d.getUTCFullYear() + dir, 0, 1)
  return iso(d)
}
// 90 -> "3 d 18 h", 5.5 -> "5.5 h"
const dur = (h) => (h == null ? '—' : h >= 48 ? `${Math.floor(h / 24)} d ${Math.round(h % 24)} h` : `${h} h`)
const pct = (v) => (v == null ? '—' : v + '%')
const R = { textAlign: 'right' }
const TONE = { red: ['#fdeaea', '#e8a5a0', '#b42318'], orange: ['#fff3dc', '#e8c27a', '#b45309'], green: ['#e6f6ec', '#9fd5b2', '#15803d'], grey: ['#f1f3f6', '#d5dae2', '#475569'] }
const toneOf = (h) => (h == null ? 'green' : h >= 72 ? 'red' : h >= 24 ? 'orange' : 'green')
const TR = { done: ['#dcf3e3', '#15803d', '✓ '], current: ['#ffe9c7', '#b45309', '● '], todo: ['#eef0f3', '#8b95a5', ''] }
const SHORT = { booked: 'Booked', payment: 'Payment', insurance: 'Insurance', rto: 'RTO', invoiced: 'Invoiced', delivered: 'Delivered' }
const rs = (v) => (v == null ? '—' : '₹' + Number(v).toLocaleString('en-IN'))
const COLORS = ['#2f80ed', '#3b8bf0', '#4b97f2', '#5ba3f4', '#e09a00', '#1f8a4c', '#17673a']

export default function OwnerKpiPage() {
  const nav = useNavigate()
  const [period, setPeriod] = useState('month')
  const [on, setOn] = useState(today())
  const [branch, setBranch] = useState('')
  const [d, setD] = useState(null)
  const [sg, setSg] = useState(null)                       // selected customer-status group
  const [stat, setStat] = useState(null)
  const [sq, setSq] = useState('')
  const [tick, setTick] = useState(0)
  useEffect(() => { const t = setInterval(() => setTick((n) => n + 1), 60000); return () => clearInterval(t) }, [])
  useEffect(() => {
    api.get('/owner/kpi/status', { params: { branch_id: branch || undefined, group: sg || undefined } })
      .then((r) => setStat(r.data)).catch(() => setStat(false))
  }, [branch, sg, tick])
  const [drill, setDrill] = useState(null)               // { step, branch_id?, dropped }
  const [dd, setDd] = useState(null)
  useEffect(() => { setDrill(null) }, [period, on, branch])
  useEffect(() => {
    if (!drill) { setDd(null); return }
    setDd(null)
    api.get('/owner/kpi/customers', { params: { period, on, step: drill.step, dropped: !!drill.dropped, branch_id: drill.branch_id || branch || undefined } })
      .then((r) => setDd(r.data)).catch(() => setDd(false))
  }, [drill, period, on, branch])
  const params = useMemo(() => ({ period, on, ...(branch ? { branch_id: branch } : {}) }), [period, on, branch])
  useEffect(() => { setD(null); api.get('/owner/kpi', { params }).then((r) => setD(r.data)).catch(() => setD(false)) }, [params])

  const TITLE = 'KPI view'
  if (d === null) return <Layout title={TITLE}><Loading /></Layout>
  if (d === false) return <Layout title={TITLE}><div className="hint">Could not load the KPI view.</div></Layout>
  const max = Math.max(1, ...d.funnel.steps.map((s) => s.count))

  const steps = d.funnel.steps
  const last = steps[steps.length - 1]
  const branchName = branch ? d.branch_options.find((b) => String(b.id) === String(branch))?.name : 'All branches'

  return (
    <Layout title={TITLE} sub={`${branchName} · ${d.label}`}>
      <style>{`
        .kp-seg{display:inline-flex;background:#fff;border:1px solid #dfe3ea;border-radius:10px;padding:3px;flex-wrap:wrap}
        .kp-seg button{border:0;background:transparent;padding:6px 14px;border-radius:8px;font-weight:600;color:#6b7686;font-size:13px;cursor:pointer}
        .kp-seg button.on{background:#2f80ed;color:#fff}
        .kp-tabs .kp-nohead .card-header{display:none}
        .kp-tabs .data-table th,.kp-tabs .data-table td{white-space:nowrap;padding:11px 16px}
        .kp-tabs .table-wrap{overflow-x:auto}
        .kp-tabs .data-table th:first-child,.kp-tabs .data-table td:first-child{position:sticky;left:0;z-index:1;background:#fff;box-shadow:1px 0 0 #eef0f4}
        .kp-tabs .data-table th:first-child{background:#fafbfc}
      `}</style>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
        <div className="kp-seg">{PERIODS.map(([k, l]) => <button key={k} className={period === k ? 'on' : ''} onClick={() => setPeriod(k)}>{l}</button>)}</div>
        <button className="btn btn-outline btn-sm" onClick={() => setOn(shift(period, on, -1))}>◀</button>
        <input className="input" type="date" style={{ maxWidth: 160 }} value={on} onChange={(e) => e.target.value && setOn(e.target.value)} />
        <button className="btn btn-outline btn-sm" onClick={() => setOn(shift(period, on, 1))}>▶</button>
        <button className="btn btn-outline btn-sm" onClick={() => setOn(today())}>Today</button>
        <select className="input" style={{ maxWidth: 220 }} value={branch} onChange={(e) => setBranch(e.target.value)}>
          <option value="">All branches</option>{d.branch_options.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
      </div>


      <div className="kp-tabs">
        <Tabs tabs={[{ key: 'status', label: 'Customer status' }, { key: 'funnel', label: 'Sales funnel' }, { key: 'speed', label: 'Deal workflow speed' }, { key: 'wait', label: 'Waiting the longest', count: d.waiting.length }]}>
          <Tab k="status">
      {/* 0. complete customer status tracking - live, all customers right now */}
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
          <h3>Customer status <span className="muted-note">— live, every booked customer right now (not limited to the period)</span></h3>
          <span className="muted-note">{stat ? 'Updated ' + fmtDateTime(stat.as_of) : ''} <button className="btn btn-outline btn-sm" style={{ marginLeft: 8 }} onClick={() => setTick((n) => n + 1)}>Refresh</button></span>
        </div>
        <div className="card-pad">
          {stat === null ? <Loading /> : stat === false ? <div className="hint">Could not load the customer status.</div> : (<>
            <div className="muted-note" style={{ marginBottom: 10, fontWeight: 600, letterSpacing: .3 }}>BOOKED → PAYMENT → INSURANCE → RTO → INVOICED → BIKE DELIVERED</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(230px,1fr))', gap: 14 }}>
              {stat.groups.map((g, i) => (<StatTile key={g.key} group="Customer status" title={(g.key !== 'cancelled' ? `${i + 1}. ` : '') + g.label} value={g.count.toLocaleString('en-IN')} unit={g.count === 1 ? 'customer' : 'customers'}
                level={g.count === 0 || g.key === 'cancelled' ? (g.count && g.key === 'cancelled' ? 'red' : 'grey') : g.tone} people={g.people || []} active={sg === g.key}
                sub={g.count && g.oldest_hours != null ? `Oldest waiting: ${dur(g.oldest_hours)}` : g.hint} onClick={() => setSg(sg === g.key ? null : g.key)} />))}
            </div>
            <div className="muted-note" style={{ marginTop: 8 }}>Click a tile to see the customers. A customer can be in Pending payment and in one of the other steps at the same time. Red = waiting 3+ days, orange = 1+ day.</div>
            {sg && (<div style={{ marginTop: 14, border: '1px solid #dfe5ee', borderRadius: 12, overflow: 'hidden' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: '10px 14px', background: '#f7f9fc' }}>
                <b>{stat.list ? stat.list.label : ''} <span className="muted-note">— {stat.list ? `${stat.list.total} customer${stat.list.total === 1 ? '' : 's'}` : 'loading'} · {stat.list?.hint}</span></b>
                <div style={{ display: 'flex', gap: 8 }}><input className="input" style={{ maxWidth: 220 }} placeholder="Search name / enquiry / mobile" value={sq} onChange={(e) => setSq(e.target.value)} />
                  <button className="btn btn-outline btn-sm" onClick={() => setSg(null)}>Close</button></div>
              </div>
              {!stat.list || stat.list.key !== sg ? <Loading /> : (<div className="table-wrap"><table className="data-table">
                <thead><tr><th>Customer</th><th>Bike</th><th>Branch</th><th>PBA</th><th>Booked on</th><th>{sg === 'cancelled' ? 'Cancelled' : 'Waiting'}</th>
                  {sg === 'payment' && <th style={R}>Paid / Total</th>}{sg !== 'cancelled' && <th>Journey</th>}{sg === 'cancelled' && <th>Cancelled at</th>}<th /></tr></thead>
                <tbody>{stat.list.rows.filter((r) => !sq || (r.customer + ' ' + r.enquiry_no + ' ' + (r.mobile || '')).toLowerCase().includes(sq.toLowerCase())).map((r) => {
                  const tt = TONE[sg === 'cancelled' ? 'grey' : toneOf(r.waiting_hours)]
                  return (<tr key={r.lead_id}>
                    <td><div className="cell-primary">{r.customer}</div><div className="muted-note">{r.enquiry_no}{r.mobile ? ' · ' + r.mobile : ''}</div></td><td>{r.model || '—'}</td><td>{r.branch || '—'}</td><td>{r.pba || '—'}</td>
                    <td className="cell-muted">{r.booked_at ? fmtDateTime(r.booked_at) : '—'}</td>
                    <td className="vs-nw" style={{ whiteSpace: 'nowrap' }}>{sg === 'cancelled' ? (r.since ? fmtDateTime(r.since) : '—')
                      : <span style={{ background: tt[0], color: tt[2], borderRadius: 999, padding: '3px 10px', fontWeight: 600, fontSize: 12.5 }}>{dur(r.waiting_hours)}</span>}</td>
                    {sg === 'payment' && <td style={{ ...R, whiteSpace: 'nowrap' }}>{rs(r.paid)} / {rs(r.total)}</td>}
                    {sg !== 'cancelled' && <td><div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>{r.tracker.map((t) => { const c = TR[t.state]; return <span key={t.key} style={{ background: c[0], color: c[1], borderRadius: 999, padding: '2px 8px', fontSize: 11.5, fontWeight: 600, whiteSpace: 'nowrap' }}>{c[2]}{SHORT[t.key]}</span> })}</div></td>}
                    {sg === 'cancelled' && <td>{r.cancelled_from || '—'}</td>}
                    <td><button className="btn btn-outline btn-sm" title="Open full file" onClick={() => nav(`/handoff/${r.lead_id}`)}>Open</button></td></tr>) })}
                  {!stat.list.rows.length && <tr><td colSpan={9}><Empty>No customers here.</Empty></td></tr>}</tbody></table>
                {stat.list.total > stat.list.rows.length && <div className="muted-note" style={{ padding: 10 }}>Showing {stat.list.rows.length} of {stat.list.total}.</div>}</div>)}
            </div>)}
          </>)}
        </div>
      </div>
          </Tab>
          <Tab k="funnel">
      {/* 1. sales funnel: one compact row */}
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
          <h3>Sales funnel <span className="muted-note">— enquiries received in this period, and how far they got</span></h3>
          {steps[0].count > 0 && <span className="muted-note">Enquiry → Delivered: <b style={{ color: '#1c2740' }}>{pct(last.pct_of_enquiries)}</b></span>}
        </div>
        <div className="card-pad">
          {steps[0].count === 0 ? <Empty>No enquiries in this period.</Empty> : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(230px,1fr))', gap: 14 }}>
              {steps.map((s, i) => (<StatTile key={s.key} group="Sales funnel" title={s.label} value={s.count.toLocaleString('en-IN')} unit={i === 0 ? 'enquiries' : 'customers'}
                level={s.count === 0 ? 'grey' : i === 0 ? 'green' : s.pct_of_previous == null ? 'green' : s.pct_of_previous < 40 ? 'red' : s.pct_of_previous < 70 ? 'orange' : 'green'}
                pct={i > 0 ? s.pct_of_enquiries : 100} active={!!drill && !drill.branch_id && drill.step === s.key}
                sub={i > 0 ? `${pct(s.pct_of_enquiries)} of enquiries · ${pct(s.pct_of_previous)} of previous step` : 'All enquiries'}
                onClick={s.count ? () => setDrill({ step: s.key }) : undefined} />))}
            </div>)}
        </div>
      </div>


      {drill && (<div className="card" style={{ marginBottom: 14, border: '2px solid #2f80ed' }}>
        <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <h3>{dd ? dd.label : 'Customers'} <span className="muted-note">— {dd ? `${dd.total} customer${dd.total === 1 ? '' : 's'}` : 'loading'}{drill.branch_id ? ` · ${d.branch_options.find((b) => b.id === drill.branch_id)?.name || ''}` : ''}</span></h3>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            {steps.findIndex((x) => x.key === drill.step) < steps.length - 1 && (
              <div className="kp-seg"><button className={!drill.dropped ? 'on' : ''} onClick={() => setDrill({ ...drill, dropped: false })}>Reached this step</button>
                <button className={drill.dropped ? 'on' : ''} onClick={() => setDrill({ ...drill, dropped: true })}>Did not go further{dd?.next_label ? ` (no ${dd.next_label.toLowerCase()})` : ''}</button></div>)}
            <button className="btn btn-outline btn-sm" onClick={() => setDrill(null)}>Close</button></div>
        </div>
        <div className="table-wrap">{dd === null ? <Loading /> : dd === false ? <div className="hint" style={{ margin: 14 }}>Could not load the customers.</div> : (
          <table className="data-table"><thead><tr><th>Customer</th><th>Mobile</th><th>Bike</th><th>Branch</th><th>PBA</th><th>Enquiry date</th><th>Stage</th><th /></tr></thead>
            <tbody>{dd.rows.map((r) => (<tr key={r.lead_id}>
              <td><div className="cell-primary">{r.customer}</div><div className="muted-note">{r.enquiry_no}</div></td><td>{r.mobile || '—'}</td><td>{r.model || '—'}</td><td>{r.branch || '—'}</td><td>{r.pba || '—'}</td>
              <td className="cell-muted">{fmtDateTime(r.enquiry_at)}</td><td><span className="badge badge-amber">{(r.stage || '').replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase())}</span></td>
              <td><button className="btn btn-outline btn-sm" onClick={() => nav(`/handoff/${r.lead_id}`)}>Open</button></td></tr>))}
              {!dd.rows.length && <tr><td colSpan={8}><Empty>No customers.</Empty></td></tr>}</tbody></table>)}
          {dd && dd.total > dd.rows.length && <div className="muted-note" style={{ padding: 10 }}>Showing the latest {dd.rows.length} of {dd.total}.</div>}</div>
      </div>)}

            <div className="card">
              <div className="card-header"><h3>Funnel by branch</h3></div>
              <div className="table-wrap"><table className="data-table">
                <thead><tr><th>Branch</th><th style={R}>Enquiries</th><th style={R}>Followed up</th><th style={R}>Test rides</th><th style={R}>Quotations</th>
                  <th style={R}>Booked</th><th style={R}>Owner approved</th><th style={R}>Delivered</th><th style={R}>Enquiry → Booked</th><th style={R}>Enquiry → Delivered</th></tr></thead>
                <tbody>{d.funnel.branches.map((b) => (
                  <tr key={b.branch_id ?? 'none'}><td className="cell-primary">{b.branch}</td>
                    {[['enquiry', b.enquiry], ['followup', b.followup], ['testride', b.testride], ['quotation', b.quotation], ['booking', b.booking], ['approved', b.approved], ['delivered', b.delivered]].map(([k, n]) => (
                      <td key={k} style={R}>{n && b.branch_id ? <a href="#!" onClick={(e) => { e.preventDefault(); setDrill({ step: k, branch_id: b.branch_id }); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>{n}</a> : n}</td>))}
                    <td style={R}><b>{pct(b.booking_pct)}</b></td><td style={R}><b>{pct(b.delivered_pct)}</b></td></tr>))}
                  {d.funnel.branches.length === 0 && <tr><td colSpan={10}><Empty>No enquiries in this period.</Empty></td></tr>}</tbody>
              </table></div>
            </div>
          </Tab>
          <Tab k="speed">
            <div className="card kp-nohead">
              <div className="card-header"><h3>Deal workflow speed</h3></div>
              <div className="muted-note" style={{ padding: '12px 20px 0' }}>Time each hand-over took (finished in this period).</div>
              <div className="table-wrap"><table className="data-table">
                <thead><tr><th>Hand-over</th><th style={R}>Deals</th><th style={R}>Average</th><th style={R}>Typical (median)</th><th style={R}>Slowest</th></tr></thead>
                <tbody>{d.speed.map((s) => (
                  <tr key={s.label}><td><div className="cell-primary">{s.label}</div><div className="muted-note">{s.hint}</div></td>
                    <td style={R}>{s.count}</td><td style={R}><b>{dur(s.avg_hours)}</b></td><td style={R}>{dur(s.median_hours)}</td><td style={R}>{dur(s.max_hours)}</td></tr>))}</tbody>
              </table></div>
            </div>
          </Tab>
          <Tab k="wait">
            <div className="card kp-nohead">
              <div className="card-header"><h3>Waiting the longest right now</h3></div>
              <div className="muted-note" style={{ padding: '12px 20px 0' }}>Not limited to the period.</div>
              <div className="table-wrap"><table className="data-table">
                <thead><tr><th>Customer</th><th>Waiting at</th><th>With</th><th>Since</th><th style={R}>Waiting</th><th /></tr></thead>
                <tbody>{d.waiting.map((w) => (
                  <tr key={w.step + w.lead_id}><td><div className="cell-primary">{w.customer}</div><div className="muted-note">{w.enquiry_no}</div></td>
                    <td>{w.step}</td><td><span className="badge badge-amber">{w.department}</span></td><td className="cell-muted">{fmtDateTime(w.since)}</td>
                    <td style={R}><b style={{ color: w.waiting_hours > 48 ? '#b42318' : undefined }}>{dur(w.waiting_hours)}</b></td>
                    <td><button className="btn btn-outline btn-sm" onClick={() => nav(`/handoff/${w.lead_id}`)}>Open</button></td></tr>))}
                  {d.waiting.length === 0 && <tr><td colSpan={6}><Empty>Nothing is waiting.</Empty></td></tr>}</tbody>
              </table></div>
            </div>
          </Tab>
        </Tabs>
      </div>
    </Layout>
  )
}
