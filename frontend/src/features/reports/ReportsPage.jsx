// Reports (Owner, GM, Admin): one page that replaces the Owner report + KPI view, layered like the Stock page.
//   Reports (six cards + branch leaderboard)  ->  a topic (small cards + one table)  ->  Preview pop-up (a customer's whole journey).
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Layout from '../../components/Layout'
import { Loading, fmtDate, fmtDateTime } from '../../components/ui'
import api from '../../lib/api'

const CSS = `
.rp-bar{display:flex;align-items:center;gap:12px;margin-bottom:16px;flex-wrap:wrap}
.rp-seg{display:inline-flex;background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:3px}.rp-seg button{border:0;background:none;padding:8px 14px;border-radius:9px;font-size:13px;font-weight:600;color:#475569;cursor:pointer;white-space:nowrap}.rp-seg button.on{background:#2563EB;color:#fff}
.rp-nav{display:flex;align-items:center;gap:8px;font-size:14px;font-weight:700}.rp-nav button{width:30px;height:30px;border-radius:9px;border:1px solid #e2e8f0;background:#fff;cursor:pointer;color:#475569}
.rp-sel{padding:9px 12px;border:1px solid #e2e8f0;border-radius:12px;background:#fff;font-size:13px;color:#334155;font-family:inherit}
.rp-btn{padding:9px 14px;border-radius:12px;border:1px solid #e2e8f0;background:#fff;font-size:13px;font-weight:600;color:#334155;cursor:pointer;white-space:nowrap}.rp-btn:disabled{opacity:.5;cursor:default}
.rp-btn.pri{background:#2563EB;border-color:#2563EB;color:#fff}
.rp-cats{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:14px}@media(max-width:900px){.rp-cats{grid-template-columns:repeat(3,minmax(0,1fr))}}
.rp-cat{border-radius:24px;padding:20px 20px 16px;position:relative;cursor:pointer;border:2px solid transparent;transition:transform .12s}.rp-cat:hover{transform:translateY(-2px)}
.rp-cat .ic{width:42px;height:42px;border-radius:14px;background:rgba(255,255,255,.75);display:grid;place-items:center;font-size:21px}
.rp-cat .l{font-size:14px;font-weight:700;margin-top:14px}.rp-cat .n{font-size:32px;font-weight:600;margin-top:4px;line-height:1.1}.rp-cat small{display:block;font-size:12.5px;opacity:.85;margin-top:4px;line-height:1.45;min-height:36px}
.rp-cat .go{margin-top:12px;font-size:12.5px;font-weight:700;display:flex;justify-content:space-between}.rp-cat .tg{position:absolute;right:16px;top:18px}
.rp-tag{padding:2px 9px;border-radius:99px;font-size:11px;font-weight:700}.rp-tag.g{background:#DCFCE7;color:#166534}.rp-tag.a{background:#FEF3C7;color:#92400E}.rp-tag.r{background:#FEE2E2;color:#991B1B}.rp-tag.x{background:#E5E7EB;color:#374151}
.rp-card{background:rgba(255,255,255,.72);border:1px solid #edf1f7;box-shadow:0 8px 28px rgba(15,23,42,.05);border-radius:22px;padding:20px 22px;margin-top:18px}
.rp-card h3{font-size:16px;margin:0 0 3px}.rp-card .sub{font-size:12.5px;color:#64748b;margin-bottom:12px}
.rp-hm{width:100%;border-collapse:collapse}.rp-hm th{font-size:11px;letter-spacing:.05em;color:#64748b;text-transform:uppercase;text-align:center;padding:8px 4px;background:#f1f5fb;white-space:nowrap}.rp-hm th:first-child{text-align:left;padding-left:8px;border-radius:10px 0 0 10px}.rp-hm th:last-child{border-radius:0 10px 10px 0}
.rp-hm td{padding:3px}.rp-hm td:first-child{font-weight:700;font-size:13.5px;padding:6px 8px}.rp-hm td:first-child button{border:0;background:none;font:inherit;font-weight:700;cursor:pointer;color:#0f172a;text-align:left}.rp-hm td:first-child button:hover{color:#2563EB;text-decoration:underline}
.rp-c{border-radius:10px;padding:9px 6px;text-align:center;font-weight:700;font-size:13px;background:#f1f5f9;color:#64748b}.rp-c.g{background:#DCFCE7;color:#166534}.rp-c.a{background:#FEF3C7;color:#92400E}.rp-c.r{background:#FEE2E2;color:#991B1B}
.rp-lg{display:flex;gap:14px;margin-left:auto;font-size:12px;color:#64748b;align-items:center}.rp-lg i{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:5px}
.rp-crumb{display:flex;align-items:center;gap:8px;font-size:13px;margin-bottom:14px;color:#64748b}.rp-crumb button{border:0;background:none;color:#2563EB;font-weight:600;cursor:pointer;font:inherit;font-weight:600;padding:0}.rp-crumb b{color:#0f172a}
.rp-mini{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin-bottom:16px}
.rp-cd{border-radius:18px;padding:12px 14px;position:relative;cursor:pointer;border:2px solid transparent;min-width:0}.rp-cd.sel{border-color:#2563EB;box-shadow:0 0 0 4px rgba(37,99,235,.12)}
.rp-cd .l{font-size:11px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;opacity:.75}.rp-cd .n{font-size:28px;font-weight:600;margin-top:3px;line-height:1.15}.rp-cd small{font-size:11.5px;opacity:.85;display:block;line-height:1.4;margin-top:2px}
.rp-cd .d{position:absolute;right:12px;top:12px;width:10px;height:10px;border-radius:50%}.rp-cd.nc{cursor:default}
.rp-panel{background:rgba(255,255,255,.8);border:1px solid #edf1f7;border-radius:22px;overflow-x:auto;box-shadow:0 8px 28px rgba(15,23,42,.05)}
.rp-fb{display:flex;align-items:center;gap:10px;padding:14px 18px;border-bottom:1px solid #edf1f7;flex-wrap:wrap}.rp-fb .grow{flex:1}
.rp-fb input{padding:9px 12px;border:1px solid #e2e8f0;border-radius:12px;font-size:13px;width:210px;max-width:100%;font-family:inherit}
.rp-t{width:100%;border-collapse:collapse;font-size:13px}.rp-t th{background:#f1f5fb;text-align:left;padding:11px 12px;font-size:10.5px;letter-spacing:.05em;color:#64748b;text-transform:uppercase;white-space:nowrap}.rp-t td{padding:11px 12px;border-top:1px solid #edf1f7;white-space:nowrap}
.rp-t .r{text-align:right}.rp-t tr.rp-click{cursor:pointer}.rp-t tr.rp-click:hover td{background:#f8fbff}.rp-t td small{display:block;color:#94a3b8;font-size:11px}
.rp-link{color:#2563EB;font-weight:600;white-space:nowrap}
.rp-pill{display:inline-block;padding:3px 11px;border-radius:99px;font-size:11.5px;font-weight:600}.rp-pill.red{background:#FEE2E2;color:#991B1B}.rp-pill.amber{background:#FEF3C7;color:#78350F}.rp-pill.blue{background:#DBEAFE;color:#1E3A8A}.rp-pill.green{background:#D1FAE5;color:#065F46}.rp-pill.grey{background:#E5E7EB;color:#374151}
.rp-dot{width:10px;height:10px;border-radius:50%;display:inline-block;margin-right:8px}
.rp-prog{display:inline-block;width:110px;height:9px;border-radius:99px;background:#eef2f7;vertical-align:middle;margin-right:8px;overflow:hidden}.rp-prog i{display:block;height:100%}
.rp-foot{padding:12px 18px;font-size:12px;color:#64748b;border-top:1px solid #edf1f7}
.rp-strip{display:flex;gap:10px;flex-wrap:wrap;margin:0 0 14px;font-size:12.5px;color:#475569}.rp-strip span{background:#fff;border:1px solid #edf1f7;border-radius:99px;padding:6px 13px}.rp-strip b{color:#0f172a}
.rp-bg{position:fixed;inset:0;background:rgba(15,23,42,.38);z-index:70;display:flex;align-items:center;justify-content:center;padding:20px}
.rp-md{position:relative;background:#fff;border-radius:26px;box-shadow:0 30px 80px rgba(15,23,42,.35);width:min(1040px,100%);max-height:calc(100vh - 40px);overflow-y:auto;padding:26px 30px;scrollbar-width:none}.rp-md::-webkit-scrollbar{display:none}
.rp-md.sm{width:min(720px,100%)}.rp-x{position:absolute;top:14px;right:18px;border:0;background:none;font-size:20px;color:#94a3b8;cursor:pointer}
.rp-hd{display:flex;align-items:center;gap:16px;margin-bottom:14px}.rp-av{width:50px;height:50px;border-radius:50%;background:#DBEAFE;display:grid;place-items:center;font-weight:700;color:#1E3A8A;font-size:17px}
.rp-bn{display:flex;align-items:center;gap:14px;padding:12px 18px;border-radius:16px;margin-bottom:16px;border:1px solid}.rp-bn.red{background:#FEE2E2;border-color:#FECACA;color:#7F1D1D}.rp-bn.amber{background:#FEF3C7;border-color:#FDE68A;color:#78350F}.rp-bn.green{background:#DCFCE7;border-color:#BBF7D0;color:#14532D}.rp-bn.grey{background:#F1F5F9;border-color:#E2E8F0;color:#334155}
.rp-cols{display:grid;grid-template-columns:1.25fr 1fr .8fr;gap:26px}@media(max-width:900px){.rp-cols{grid-template-columns:1fr}}
.rp-h{font-size:15px;font-weight:700;margin:0 0 2px}.rp-sub{font-size:12px;color:#64748b;margin-bottom:6px}
.rp-tl{display:grid;grid-template-columns:1fr 1fr;gap:2px 22px}.rp-s{display:flex;gap:10px;padding:7px 0;font-size:12.5px}.rp-s .d{width:22px;height:22px;border-radius:50%;flex:none;display:grid;place-items:center;font-size:11px;font-weight:700;background:#fff;border:2px solid #cbd5e1;color:#94a3b8}
.rp-s.done .d{background:#22C55E;border-color:#22C55E;color:#fff}.rp-s.late .d{background:#F59E0B;border-color:#F59E0B;color:#fff}.rp-s.cur .d{background:#EF4444;border-color:#EF4444;color:#fff;box-shadow:0 0 0 4px #FEE2E2}
.rp-s b{display:block;font-size:13px}.rp-s span{display:block;color:#64748b;font-size:11.5px}.rp-s em{font-style:normal;display:inline-block;margin-top:2px;font-size:11px;font-weight:700;padding:1px 8px;border-radius:99px}.rp-s em.green{background:#DCFCE7;color:#166534}.rp-s em.amber{background:#FEF3C7;color:#92400E}.rp-s em.red{background:#FEE2E2;color:#991B1B}
.rp-is{display:flex;gap:10px;padding:8px 0;border-bottom:1px solid #f1f5f9}.rp-is:last-child{border:0}.rp-is i{width:10px;height:10px;border-radius:50%;margin-top:5px;flex:none}.rp-is b{font-size:13px}.rp-is p{font-size:12px;color:#64748b;margin:1px 0 0}
.rp-kv{display:flex;justify-content:space-between;gap:12px;padding:6px 0;border-bottom:1px solid #f1f5f9;font-size:12.5px}.rp-kv:last-child{border:0}.rp-kv span{color:#64748b}
.rp-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:4px 26px}
.rp-ok{padding:2px 9px;border-radius:99px;font-size:11.5px;font-weight:700}.rp-ok.y{background:#DCFCE7;color:#166534}.rp-ok.n{background:#FEE2E2;color:#991B1B}

.rp-hm-w{overflow-x:auto}
@media(max-width:1400px){
 .rp-bar{gap:8px}.rp-seg button{padding:7px 10px;font-size:12.5px}.rp-btn{padding:8px 11px;font-size:12.5px}.rp-sel{padding:8px 10px}
 .rp-cats{gap:10px}.rp-cat{border-radius:18px;padding:14px 14px 12px}.rp-cat .ic{width:34px;height:34px;font-size:17px;border-radius:11px}
 .rp-cat .l{font-size:13px;margin-top:10px}.rp-cat .n{font-size:26px}.rp-cat small{font-size:11.5px;min-height:0}.rp-cat .tg{right:10px;top:12px}
 .rp-card{padding:14px 14px;border-radius:18px;margin-top:14px}.rp-panel{border-radius:18px}
 .rp-cd{padding:10px 11px;border-radius:14px}.rp-cd .n{font-size:24px}
 .rp-t{font-size:12.5px}.rp-t th,.rp-t td{padding:9px 9px}.rp-hm th{font-size:10px;padding:7px 2px}.rp-c{padding:7px 4px;font-size:12px}.rp-hm td:first-child{font-size:12.5px}
 .rp-fb{padding:10px 12px}.rp-md{padding:20px 20px;border-radius:20px}
}
@media(max-width:1100px){.rp-lg{display:none}.rp-tl{grid-template-columns:1fr}.rp-cols{grid-template-columns:1fr}}
@media(max-width:700px){
 .rp-bar{flex-direction:row}.rp-seg{width:100%;overflow-x:auto}.rp-sel{flex:1;min-width:0}
 .rp-cats{grid-template-columns:repeat(2,minmax(0,1fr))}.rp-mini{grid-template-columns:repeat(2,minmax(0,1fr))}
 .rp-fb input{width:100%}.rp-md{padding:16px 14px;border-radius:16px}.rp-bg{padding:8px}
}
@media print{.rp-bar button,.rp-bar select{display:none}}
`
const PERIODS = [['day', 'Today'], ['week', 'Week'], ['month', 'Month'], ['quarter', 'Quarter'], ['year', 'Year']]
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
function periodLabel(period, on) {
  const d = new Date(on + 'T00:00:00Z')
  const o = { timeZone: 'UTC' }
  if (period === 'day') return d.toLocaleDateString('en-IN', { ...o, day: 'numeric', month: 'short', year: 'numeric' })
  if (period === 'week') return 'Week of ' + d.toLocaleDateString('en-IN', { ...o, day: 'numeric', month: 'short' })
  if (period === 'month') return d.toLocaleDateString('en-IN', { ...o, month: 'long', year: 'numeric' })
  if (period === 'quarter') return 'Q' + (Math.floor(d.getUTCMonth() / 3) + 1) + ' ' + d.getUTCFullYear()
  return String(d.getUTCFullYear())
}
const TN = { green: 'g', amber: 'a', red: 'r' }
const TXT = { green: 'Good', amber: 'Average', red: 'Low' }
const DOT = { green: '#22C55E', amber: '#F59E0B', red: '#EF4444', grey: '#94A3B8' }
const rs = (n) => (n == null ? '—' : '₹' + Math.round(n).toLocaleString('en-IN'))
const lakh = (n) => (n == null ? '—' : Math.abs(n) >= 1e7 ? '₹' + (n / 1e7).toFixed(2) + ' Cr' : Math.abs(n) >= 1e5 ? '₹' + (n / 1e5).toFixed(1) + ' L' : rs(n))
const dash = (v) => (v == null || v === '' ? '—' : v)
const err = (e, d) => e?.response?.data?.detail || d

function downloadCsv(name, header, rows) {
  const q = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"'
  const csv = [header, ...rows].map((r) => r.map(q).join(',')).join('\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' }))
  a.download = name
  a.click()
  URL.revokeObjectURL(a.href)
}

const Seg = ({ value, items, onChange }) => (
  <div className="rp-seg">{items.map(([k, l]) => <button key={k} className={value === k ? 'on' : ''} onClick={() => onChange(k)}>{l}</button>)}</div>
)
const Tag = ({ tone }) => (tone ? <span className={`rp-tag ${TN[tone] || 'x'}`}>{TXT[tone] || ''}</span> : null)
const Crumb = ({ title, back }) => (<div className="rp-crumb"><button onClick={back}>‹ Reports</button> / <b>{title}</b></div>)

function Bar({ period, setPeriod, on, setOn, branch, setBranch, branches, showPeriod, params }) {
  const [busy, setBusy] = useState(false)
  async function excel() {
    setBusy(true)
    try {
      const r = await api.get('/owner/dashboard/export', { params, responseType: 'blob' })
      const a = document.createElement('a')
      a.href = URL.createObjectURL(r.data)
      a.download = `owner-report-${period}-${on}.xlsx`
      a.click()
      URL.revokeObjectURL(a.href)
    } catch (e) { alert('Could not download the Excel file.') }
    setBusy(false)
  }
  return (
    <div className="rp-bar">
      {showPeriod && <Seg value={period} items={PERIODS} onChange={setPeriod} />}
      {showPeriod && <div className="rp-nav"><button onClick={() => setOn(shift(period, on, -1))}>‹</button>{periodLabel(period, on)}<button onClick={() => setOn(shift(period, on, 1))}>›</button></div>}
      <select className="rp-sel" value={branch} onChange={(e) => setBranch(e.target.value)}>
        <option value="">All branches</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
      </select>
      <div style={{ flex: 1 }} />
      <div className="rp-lg"><span><i style={{ background: '#22C55E' }} />Good</span><span><i style={{ background: '#F59E0B' }} />Average</span><span><i style={{ background: '#EF4444' }} />Low</span></div>
      <button className="rp-btn" disabled={busy} onClick={excel}>⬇ Excel</button>
      <button className="rp-btn" onClick={() => window.print()}>⬇ PDF</button>
    </div>
  )
}

// ------------------------------------------------------------------ level 1
function Home({ params, go, openBranch, openCancel }) {
  const nav = useNavigate()
  const [d, setD] = useState(null)
  useEffect(() => { setD(null); api.get('/reports/landing', { params }).then((r) => setD(r.data)).catch(() => setD(false)) }, [params])
  if (d === false) return <div className="hint">Could not load the reports.</div>
  if (!d) return <Loading />
  const c = d.cards
  const cat = (ic, t, n, l1, l2, tone, bg, fg, onClick) => (
    <div className="rp-cat" style={{ background: bg, color: fg }} onClick={onClick} title={`${l1} · ${l2}`}>
      <span className="tg"><Tag tone={tone} /></span><div className="ic">{ic}</div><div className="l">{t}</div><div className="n">{n}</div>
      {/* the two detail lines are hidden for a cleaner card (they show when you hover the card): <small>{l1}<br />{l2}</small> */}
      <div className="go"><span>Open</span><span style={{ fontSize: 18 }}>›</span></div>
    </div>
  )
  // cancelled bookings of the branch in this period: a dash for none, amber for 1, red for 2 or more; click to see who
  const cancelCell = (b) => { const x = b.cells.cancelled || { value: 0 }; return (<td><div className={`rp-c ${TN[x.tone] || ''}`} title={x.detail || ''} style={x.value ? { cursor: 'pointer' } : undefined} onClick={x.value ? () => openCancel(b.branch_id, b.name) : undefined}>{x.value ? x.value : '—'}</div></td>) }
  const cell = (x, pct = true) => (<td><div className={`rp-c ${TN[x.tone] || ''}`} title={x.detail || ''}>{x.value == null ? '–' : x.value + (pct ? '%' : '')}</div></td>)
  return (
    <>
      <div className="rp-cats">
        {cat('📈', 'Leads and sales', c.sales.bookings, c.sales.target ? `bookings of ${c.sales.target} target` : 'bookings', `${c.sales.leads} leads · ${c.sales.walkins} walk-ins`, c.sales.tone, '#E0E7FF', '#3730A3', () => go('funnel', 'booking'))}
        {cat('🏍', 'Test rides', c.testrides.pct == null ? '—' : c.testrides.pct + '%', 'of leads got a ride', `target ${c.testrides.target}% · ${c.testrides.rides} rides`, c.testrides.tone, '#EDE9FE', '#4C1D95', () => go('funnel', 'testride'))}
        {cat('🚚', 'Delivery journey', c.delivery.over3, 'customers waiting over 3 days', c.delivery.slowest ? `${c.delivery.slowest} is the slowest step` : 'all steps on target', c.delivery.tone, '#FFE4E6', '#9F1239', () => go('journey'))}
        {cat('👥', 'Employees', c.people.need, 'PBAs below 60% of target', 'PBA · CRE · GM', c.people.tone, '#E0F2FE', '#075985', () => go('people', 'pba'))}
        {cat('₹', 'Money', lakh(c.money.outstanding), 'still to collect', `${lakh(c.money.collected)} collected`, c.money.tone, '#FFEDD5', '#7C2D12', () => go('money'))}
        {/* HIDDEN FOR NOW (to be added later): the Stock card, replaced by Cancellations
        {cat('📦', 'Stock', c.stock.vehicles, 'bikes in stock', `${c.stock.out_of_stock} accessories out of stock`, c.stock.tone, '#F1F5F9', '#334155', () => nav('/stock'))}
        */}
        {c.cancel && cat('↩', 'Cancellations', c.cancel.count, c.cancel.pct == null ? 'bookings cancelled before delivery' : `${c.cancel.pct}% of bookings cancelled`, `${rs(c.cancel.amount)} paid by these customers`, c.cancel.tone, '#FCE7F3', '#831843', () => openCancel())}
      </div>
      <div className="rp-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <div><h3>Branch leaderboard</h3><div className="sub" style={{ margin: 0 }}>Green, amber or red against the target. Click a branch for its full performance. {d.label}</div></div>
          <div style={{ fontSize: 13, color: '#64748b' }}>Overall: <b>{d.overall ? TXT[d.overall] : '—'}</b></div>
        </div>
        <div style={{ overflowX: 'auto', marginTop: 12 }}>
          <table className="rp-hm">
            <thead><tr><th>Branch</th><th>Leads contacted</th><th>Test-ride rate</th><th>Bookings</th><th>Cancelled</th><th>Insurance on time</th><th>RTO on time</th><th>Delivery on time</th>{/* <th>Overall</th> */}</tr></thead>
            <tbody>{d.board.map((b) => (
              <tr key={b.branch_id}>
                <td><button onClick={() => openBranch(b.branch_id, b.name)}>{b.name}</button></td>
                {cell(b.cells.contacted)}{cell(b.cells.testride)}{cell(b.cells.bookings, false)}{cancelCell(b)}{cell(b.cells.insurance)}{cell(b.cells.rto)}{cell(b.cells.delivery)}
                {/* HIDDEN FOR NOW (to be added later, per the client's requirement): the Overall column
                <td><div className={`rp-c ${TN[b.overall] || ''}`}>{b.overall ? TXT[b.overall] : '–'}</div></td>
                */}
              </tr>))}
              {!d.board.length && <tr><td colSpan={8} style={{ padding: 18, color: '#64748b' }}>No branches yet.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="rp-foot" style={{ border: 0, padding: '10px 0 0' }}>Target for a coloured box: contacted 90%, test rides 30%, on-time 90%, bookings against the branch target. A dash means there is nothing to measure yet.</div>
      </div>
    </>
  )
}

// ------------------------------------------------------------------ level 2: delivery journey
const STEP_COL = { payment: ['#FEF3C7', '#78350F'], insurance: ['#CCFBF1', '#115E59'], rto: ['#FFE4E6', '#9F1239'], invoicing: ['#DCFCE7', '#166534'], delivery: ['#E0F2FE', '#0C4A6E'], cancelled: ['#F1F5F9', '#334155'] }
function Journey({ branch, preset, back, openLead }) {
  const [step, setStep] = useState(null)
  const [d, setD] = useState(null)
  const [by, setBy] = useState('customers')
  const [q, setQ] = useState('')
  const [pba, setPba] = useState(preset || '')
  const [grp, setGrp] = useState(null)
  useEffect(() => {
    setD((x) => (step ? null : x))
    api.get('/reports/journey', { params: { ...(step ? { step } : {}), ...(branch ? { branch_id: branch } : {}) } })
      .then((r) => { if (!step) { const red = r.data.cards.find((c) => c.tone === 'red' && c.key !== 'cancelled'); setStep(red ? red.key : 'payment') } else setD(r.data) })
      .catch(() => setD(false))
  }, [step, branch])
  useEffect(() => { setGrp(null); setBy('customers') }, [step])
  if (d === false) return <div className="hint">Could not load.</div>
  const cards = d?.cards
  const rows = (d?.rows || []).filter((r) => (!q || (r.customer + r.mobile + r.enquiry_no).toLowerCase().includes(q.toLowerCase())) && (!pba || r.pba === pba)
    && (!grp || (r[grp.key] || '—') === grp.name))
  const pbas = [...new Set((d?.rows || []).map((r) => r.pba).filter(Boolean))]
  const label = cards?.find((c) => c.key === step)?.label || ''
  const GV = { 'pba-wise': ['pba', 'PBA'], 'branch-wise': ['branch', 'Branch'], models: ['model', 'Model'] }
  const groups = by === 'pba-wise' ? d?.groups.pba : by === 'branch-wise' ? d?.groups.branch : by === 'models' ? d?.groups.model : null
  return (
    <>
      <Crumb title="Delivery journey" back={back} />
      {cards && (
        <div className="rp-mini">{cards.map((c) => (
          <div key={c.key} className={`rp-cd${step === c.key ? ' sel' : ''}`} style={{ background: STEP_COL[c.key][0], color: STEP_COL[c.key][1] }} onClick={() => setStep(c.key)}>
            <i className="d" style={{ background: DOT[c.tone] }} /><div className="l">{c.label.replace('Pending ', '')}</div><div className="n">{c.count}</div>
            <small>{c.key === 'cancelled' ? 'cancelled bookings' : <>waiting · oldest {dash(c.oldest_days)} d<br />average {dash(c.avg_days)} d{c.target_days ? ` · target ${c.target_days}` : ''}</>}</small>
          </div>))}</div>
      )}
      <div className="rp-panel">
        <div className="rp-fb">
          <Seg value={by} onChange={setBy} items={[['customers', 'Customers'], ['pba-wise', 'PBA-wise'], ['branch-wise', 'Branch-wise'], ['models', 'Models']]} />
          <input placeholder="Search name / phone" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className="rp-sel" value={pba} onChange={(e) => setPba(e.target.value)}><option value="">All PBAs</option>{pbas.map((p) => <option key={p}>{p}</option>)}</select>
          {grp && <button className="rp-btn" onClick={() => setGrp(null)}>{grp.name} ✕</button>}
          <div className="grow" />
          <button className="rp-btn" disabled={!rows.length} onClick={() => downloadCsv(`${step}-customers.csv`, ['Customer', 'Mobile', 'Branch', 'PBA', 'Model', 'Waiting (days)', 'Reason'], rows.map((r) => [r.customer, r.mobile, r.branch, r.pba, r.model, r.days, r.reason]))}>⬇ Export Excel</button>
        </div>
        {!d ? <Loading /> : by === 'customers' ? (
          <>
            <div style={{ overflowX: 'auto' }}>
              <table className="rp-t"><thead><tr><th>Customer</th><th>Branch</th><th>PBA</th><th>Model</th><th>Waiting{label ? ` (${label.replace('Pending ', '')})` : ''}</th><th>Reason</th><th /></tr></thead>
                <tbody>{rows.map((r) => (
                  <tr key={r.lead_id} className="rp-click" onClick={() => openLead(r.lead_id)}>
                    <td><b>{r.customer}</b><small>{r.mobile}</small></td><td>{dash(r.branch)}</td><td>{dash(r.pba)}</td><td>{dash(r.model)}</td>
                    <td>{r.days == null ? '—' : <span className={`rp-pill ${r.tone}`}>{r.days} d</span>}</td><td>{dash(r.reason)}</td><td className="r rp-link">Preview ›</td>
                  </tr>))}
                  {!rows.length && <tr><td colSpan={7} style={{ padding: 22, color: '#64748b' }}>No customers here.</td></tr>}
                </tbody></table>
            </div>
            <div className="rp-foot">Showing {rows.length} of {d.total} · {label} · the reason is worked out from what is still missing on the customer's file</div>
          </>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="rp-t"><thead><tr><th>{GV[by][1]}</th><th className="r">Customers</th><th className="r">Stuck over 7 days</th><th className="r">Average wait</th><th className="r">Oldest</th><th /></tr></thead>
              <tbody>{(groups || []).map((g) => (
                <tr key={g.name} className="rp-click" onClick={() => { setGrp({ key: GV[by][0], name: g.name }); setBy('customers') }}>
                  <td><b>{g.name}</b></td><td className="r">{g.count}</td><td className="r">{g.over7 ? <b style={{ color: '#B91C1C' }}>{g.over7}</b> : 0}</td><td className="r">{g.avg_days} d</td><td className="r">{g.oldest_days} d</td><td className="r rp-link">Customers ›</td>
                </tr>))}
                {!groups?.length && <tr><td colSpan={6} style={{ padding: 22, color: '#64748b' }}>Nothing here.</td></tr>}
              </tbody></table>
          </div>
        )}
      </div>
    </>
  )
}

// ------------------------------------------------------------------ level 2: leads and sales / test rides
const FCOL = ['#E0F2FE', '#E0E7FF', '#EDE9FE', '#F3E8FF', '#DCFCE7', '#CCFBF1', '#D1FAE5', '#FEF3C7', '#FEE2E2']
function Funnel({ params, preset, back, openLead }) {
  const [step, setStep] = useState(preset || 'enquiry')
  const [d, setD] = useState(null)
  const [by, setBy] = useState('customers')
  const [q, setQ] = useState('')
  useEffect(() => { setD(null); api.get('/reports/funnel', { params: { ...params, step } }).then((r) => setD(r.data)).catch(() => setD(false)) }, [params, step])
  if (d === false) return <div className="hint">Could not load.</div>
  const rows = (d?.rows || []).filter((r) => !q || (r.customer + r.mobile + r.enquiry_no).toLowerCase().includes(q.toLowerCase()))
  const lostCol = step === 'lost'
  return (
    <>
      <Crumb title="Leads and sales" back={back} />
      {d && <div className="rp-mini">{d.cards.map((c, i) => (
        <div key={c.key} className={`rp-cd${step === c.key ? ' sel' : ''}`} style={{ background: FCOL[i % FCOL.length], color: '#1e293b' }} onClick={() => setStep(c.key)}>
          <div className="l">{c.label}</div><div className="n">{c.count}</div><small>{c.pct == null ? ' ' : c.pct + '% of enquiries'}</small></div>))}</div>}
      {d && (
        <div className="rp-strip">
          <span>Response: average <b>{d.response.average_hours == null ? '—' : d.response.average_hours + ' h'}</b> · <b>{dash(d.response.within_3h_pct)}%</b> called within 3 h</span>
          {d.response.buckets.map((b) => <span key={b.label}>{b.label} <b>{b.count}</b></span>)}
          {d.lost_reasons.length > 0 && <span>Why leads are lost: {d.lost_reasons.map((r) => `${r.name} ${r.count}`).join(' · ')}</span>}
        </div>)}
      <div className="rp-panel">
        <div className="rp-fb">
          <Seg value={by} onChange={setBy} items={[['customers', 'Customers'], ['branch', 'Branch-wise']]} />
          <input placeholder="Search name / phone" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="grow" />
          <button className="rp-btn" disabled={!rows.length} onClick={() => downloadCsv(`${step}-leads.csv`, ['Enquiry', 'Customer', 'Mobile', 'Branch', 'PBA', 'Model', 'Enquiry date', 'Stage'], rows.map((r) => [r.enquiry_no, r.customer, r.mobile, r.branch, r.pba, r.model, r.enquiry_at, r.stage]))}>⬇ Export Excel</button>
        </div>
        {!d ? <Loading /> : by === 'customers' ? (
          <>
            <div style={{ overflowX: 'auto' }}>
              <table className="rp-t"><thead><tr><th>Customer</th><th>Branch</th><th>PBA</th><th>Model</th><th>Enquiry</th><th>{lostCol ? 'Lost reason' : 'Stage'}</th><th /></tr></thead>
                <tbody>{rows.map((r) => (
                  <tr key={r.lead_id} className="rp-click" onClick={() => openLead(r.lead_id)}>
                    <td><b>{r.customer}</b><small>{r.mobile}</small></td><td>{dash(r.branch)}</td><td>{dash(r.pba)}</td><td>{dash(r.model)}</td><td>{fmtDateTime(r.enquiry_at)}</td>
                    <td>{lostCol ? dash(r.lost_reason) : <span className="rp-pill blue">{(r.stage || '').replace(/_/g, ' ')}</span>}</td><td className="r rp-link">Preview ›</td>
                  </tr>))}
                  {!rows.length && <tr><td colSpan={7} style={{ padding: 22, color: '#64748b' }}>No customers here.</td></tr>}
                </tbody></table>
            </div>
            <div className="rp-foot">Showing {rows.length} of {d.total} · {d.label}</div>
          </>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="rp-t"><thead><tr><th>Branch</th><th className="r">Enquiries</th><th className="r">Followed up</th><th className="r">Test ride</th><th className="r">Quotation</th><th className="r">Booked</th><th className="r">Approved</th><th className="r">Delivered</th><th className="r">Booked %</th><th className="r">Delivered %</th></tr></thead>
              <tbody>{d.branches.map((b) => (<tr key={b.branch_id}><td><b>{b.branch}</b></td><td className="r">{b.enquiry}</td><td className="r">{b.followup}</td><td className="r">{b.testride}</td><td className="r">{b.quotation}</td><td className="r">{b.booking}</td><td className="r">{b.approved}</td><td className="r">{b.delivered}</td><td className="r">{dash(b.booking_pct)}%</td><td className="r">{dash(b.delivered_pct)}%</td></tr>))}</tbody></table>
          </div>
        )}
      </div>
    </>
  )
}

// ------------------------------------------------------------------ level 2: people
function People({ params, kindInit, back, go, openLead, openPerson }) {
  const [kind, setKind] = useState(kindInit || 'pba')
  const [d, setD] = useState(null)
  useEffect(() => { setD(null); api.get('/reports/people', { params: { ...params, kind } }).then((r) => setD(r.data)).catch(() => setD(false)) }, [params, kind])
  if (d === false) return <div className="hint">Could not load.</div>
  const c = d?.cards
  const cd = (k, l, n, s1, s2, tone, bg, fg, on) => (
    <div className={`rp-cd${kind === k ? ' sel' : ''}`} style={{ background: bg, color: fg }} onClick={on}><i className="d" style={{ background: DOT[tone] || DOT.grey }} />
      <div className="l">{l}</div><div className="n">{n}</div><small>{s1}<br />{s2}</small></div>)
  const bar = (v) => (<><span className="rp-prog"><i style={{ width: Math.min(100, v) + '%', background: DOT[v >= 90 ? 'green' : v >= 60 ? 'amber' : 'red'] }} /></span><b>{v}%</b></>)
  return (
    <>
      <Crumb title="Employees" back={back} />
      {c && (
        <div className="rp-mini" style={{ gridAutoColumns: 'minmax(0,1fr)' }}>
          {cd('pba', 'PBA', c.pba.count, `${c.pba.need} need attention`, c.pba.weakest ? `weakest: ${c.pba.weakest}` : ' ', c.pba.need ? 'red' : 'green', '#E0F2FE', '#075985', () => setKind('pba'))}
          {cd('cre', 'CRE', c.cre.count, `${c.cre.need} need attention`, c.cre.weakest ? `weakest: ${c.cre.weakest}` : ' ', c.cre.need ? 'red' : 'green', '#EDE9FE', '#4C1D95', () => setKind('cre'))}
          {cd('gm', 'GM', TXT[c.gm.tone] || '—', (c.gm.target_pct == null ? 'no booking target set' : `booking target ${c.gm.target_pct}%`), `follow-up SLA ${dash(c.gm.sla_pct)}%`, c.gm.tone, '#FEF3C7', '#78350F', () => setKind('gm'))}
          {cd('lost', 'Lost leads', c.lost, 'see the reasons', ' ', c.lost ? 'amber' : 'green', '#FEE2E2', '#991B1B', () => go('funnel', 'lost'))}
        </div>)}
      <div className="rp-panel">
        <div className="rp-fb"><b>{kind === 'pba' ? 'PBA performance' : kind === 'cre' ? 'CRE performance' : 'GM performance'}</b><span style={{ color: '#64748b', fontSize: 12.5 }}>{kind === 'gm' ? 'how the dealership is being run' : 'weakest first · open Preview for everything about one person'}</span><div className="grow" />
          {kind !== 'gm' && d && <button className="rp-btn" onClick={() => downloadCsv(`${kind}-report.csv`, kind === 'pba' ? ['PBA', 'Branch', 'Leads', 'Bookings', 'Target', 'Achievement %', 'Conversion %', 'Stuck customers'] : ['CRE', 'Branches', 'Leads', 'Contacted %', 'Overdue', 'Lost'],
            (kind === 'pba' ? d.pba.map((r) => [r.name, r.branch, r.leads, r.bookings, r.target, r.achievement_pct, r.conversion_pct, r.stuck]) : d.cre.map((r) => [r.name, r.branches, r.total, r.contacted_pct, r.overdue, r.lost])))}>⬇ Export Excel</button>}</div>
        {!d ? <Loading /> : kind === 'pba' ? (
          <div style={{ overflowX: 'auto' }}><table className="rp-t"><thead><tr><th>PBA</th><th>Branch</th><th>Booking target</th><th className="r">Bookings</th><th className="r">Conversion</th><th className="r">Customers stuck</th><th /></tr></thead>
            <tbody>{d.pba.map((r) => (<tr key={r.id} className="rp-click" onClick={() => openPerson('pba', r)}>
              <td><i className="rp-dot" style={{ background: DOT[r.tone] || DOT.grey }} /><b>{r.name}</b></td><td>{dash(r.branch)}</td>
              <td>{r.achievement_pct == null ? <span style={{ color: '#94a3b8' }}>No target</span> : bar(r.achievement_pct)}</td>
              <td className="r">{r.bookings}{r.target ? ` / ${r.target}` : ''}</td><td className="r">{dash(r.conversion_pct)}%</td><td className="r">{r.stuck ? <b style={{ color: '#B91C1C' }}>{r.stuck}</b> : 0}</td><td className="r rp-link">Preview ›</td></tr>))}
              {!d.pba.length && <tr><td colSpan={7} style={{ padding: 22, color: '#64748b' }}>No PBAs.</td></tr>}</tbody></table></div>
        ) : kind === 'cre' ? (
          <div style={{ overflowX: 'auto' }}><table className="rp-t"><thead><tr><th>CRE</th><th>Branches</th><th className="r">Leads</th><th>Contacted</th><th className="r">Overdue</th><th className="r">Quotations</th><th className="r">Test rides<small>booked / done</small></th><th className="r">Conversion</th><th className="r">Lost</th><th /></tr></thead>
            <tbody>{d.cre.map((r) => (<tr key={r.id} className="rp-click" onClick={() => openPerson('cre', r)}>
              <td><i className="rp-dot" style={{ background: DOT[r.tone] || DOT.grey }} /><b>{r.name}</b></td><td>{dash(r.branches)}</td><td className="r">{r.total}</td>
              <td>{r.contacted_pct == null ? '—' : bar(r.contacted_pct)}</td><td className="r">{r.overdue ? <b style={{ color: '#B91C1C' }}>{r.overdue}</b> : 0}</td><td className="r">{r.quotations}</td>
              <td className="r">{r.tr_scheduled} / {r.tr_completed}</td><td className="r">{dash(r.conversion_pct)}%</td><td className="r">{r.lost}</td><td className="r rp-link">Preview ›</td></tr>))}
              {!d.cre.length && <tr><td colSpan={10} style={{ padding: 22, color: '#64748b' }}>No CREs.</td></tr>}</tbody></table></div>
        ) : (
          <table className="rp-t"><thead><tr><th>What the GM is responsible for</th><th className="r">Now</th><th className="r">Target</th><th>Status</th><th>Note</th></tr></thead>
            <tbody>{d.gm.map((g) => (<tr key={g.label}><td><b>{g.label}</b></td><td className="r">{dash(g.now)}</td><td className="r">{g.target}</td><td>{g.tone ? <span className={`rp-tag ${TN[g.tone]}`}>{TXT[g.tone]}</span> : '—'}</td><td style={{ color: '#64748b' }}>{g.note}</td></tr>))}</tbody></table>
        )}
      </div>
    </>
  )
}

// ------------------------------------------------------------------ level 2: money
function Money({ params, back, openBranch }) {
  const [d, setD] = useState(null)
  useEffect(() => { setD(null); api.get('/reports/money', { params }).then((r) => setD(r.data)).catch(() => setD(false)) }, [params])
  if (d === false) return <div className="hint">Could not load.</div>
  const a = d?.accounting
  const cd = (l, n, s1, s2, bg, fg, tone) => (<div className="rp-cd nc" style={{ background: bg, color: fg }}><i className="d" style={{ background: DOT[tone] || DOT.grey }} /><div className="l">{l}</div><div className="n">{n}</div><small>{s1}<br />{s2}</small></div>)
  return (
    <>
      <Crumb title="Money" back={back} />
      {a && <div className="rp-mini">
        {cd('Collected', lakh(a.collection), `${a.collection_growth == null ? '' : (a.collection_growth >= 0 ? '▲ ' : '▼ ') + Math.abs(a.collection_growth) + '% vs last period'}`, ' ', '#DCFCE7', '#166534', 'green')}
        {cd('Outstanding', lakh(a.outstanding), 'customers owe us', ' ', '#FEF3C7', '#78350F', 'amber')}
        {cd('Booked value', lakh(a.booked_value), 'on-road price of bookings', ' ', '#E0E7FF', '#3730A3')}
        {cd('Payables', lakh(a.payables), `${a.payables_count ?? 0} bills`, `${lakh(a.due_week)} due this week`, '#FFEDD5', '#7C2D12', a.due_week ? 'amber' : 'green')}
        {cd('Cancelled', lakh(a.cancelled_amount), `${a.cancelled} bookings`, ' ', '#F1F5F9', '#334155')}
      </div>}
      <div className="rp-panel">
        <div className="rp-fb"><b>Branch-wise accounting</b><span style={{ color: '#64748b', fontSize: 12.5 }}>same figures as the Accounts department</span><div className="grow" />
          {d && <button className="rp-btn" onClick={() => downloadCsv('accounting-branch-wise.csv', ['Branch', 'Booked value', 'Collected', 'Outstanding', 'Paid', 'Part paid', 'Pending', 'Cancelled', 'Cancelled amount'], d.branches.map((b) => [b.name, b.booked_value, b.booking_amount, b.outstanding, b.pay_paid, b.pay_partial, b.pay_pending, b.cancelled, b.cancelled_amount]))}>⬇ Export Excel</button>}</div>
        {!d ? <Loading /> : (
          <div style={{ overflowX: 'auto' }}><table className="rp-t"><thead><tr><th>Branch</th><th className="r">Booked value</th><th className="r">Collected</th><th className="r">Outstanding</th><th>Payment status<small>paid / part / pending</small></th><th className="r">Cancelled</th><th /></tr></thead>
            <tbody>{d.branches.map((b) => (<tr key={b.name} className="rp-click" onClick={() => openBranch(b.branch_id, b.name)}><td><b>{b.name}</b></td><td className="r">{rs(b.booked_value)}</td><td className="r">{rs(b.booking_amount)}</td><td className="r">{rs(b.outstanding)}</td>
              <td>{b.pay_paid} / {b.pay_partial} / {b.pay_pending}</td><td className="r">{b.cancelled} · {rs(b.cancelled_amount)}</td><td className="r rp-link">Preview ›</td></tr>))}</tbody></table></div>
        )}
        <div className="rp-foot">Refunds, bank reconciliation and vendor bills are on the Accounts page.</div>
      </div>
    </>
  )
}

// ------------------------------------------------------------------ level 3: pop-ups
const Modal = ({ onClose, small, children }) => (
  <div className="rp-bg" onClick={onClose}><div className={`rp-md${small ? ' sm' : ''}`} onClick={(e) => e.stopPropagation()}><button className="rp-x" onClick={onClose} aria-label="Close">✕</button>{children}</div></div>
)

function LeadModal({ id, onClose }) {
  const nav = useNavigate()
  const [d, setD] = useState(null)
  const [msg, setMsg] = useState('')
  useEffect(() => { api.get(`/reports/lead/${id}`).then((r) => setD(r.data)).catch((e) => setMsg(err(e, 'Could not load this customer.'))) }, [id])
  if (!d) return <Modal onClose={onClose} small>{msg ? <div className="hint">{msg}</div> : <Loading />}</Modal>
  const b = d.banner
  const ini = (d.customer || '?').split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase()
  return (
    <Modal onClose={onClose}>
      <div className="rp-hd"><div className="rp-av">{ini}</div><div><div style={{ fontSize: 19, fontWeight: 700 }}>{d.customer} <span className="rp-pill blue" style={{ marginLeft: 6 }}>{(d.stage || '').replace(/_/g, ' ')}</span></div>
        <div style={{ fontSize: 12.5, color: '#64748b', marginTop: 2 }}>{d.mobile} · {dash(d.branch)} · {d.enquiry_no} · {dash(d.model)} · PBA {dash(d.pba)} · {d.source} · {d.days_since} days since the enquiry</div></div></div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', margin: '-4px 0 8px' }}><button className="rp-btn pri" onClick={() => { onClose(); nav(`/handoff/${id}`) }}>Open full file ›</button></div>
      <div className={`rp-bn ${b.tone}`}><span style={{ fontSize: 20 }}>{b.tone === 'green' ? '✓' : '⚠'}</span><div style={{ flex: 1 }}><b>{b.title}</b>{b.text ? <> · {b.text}</> : null}{b.next && <div style={{ fontSize: 12, marginTop: 2 }}>{b.next}</div>}</div></div>
      <div className="rp-cols">
        <div><div className="rp-h">Journey</div><div className="rp-sub">Green on time · amber a delay · red late</div>
          <div className="rp-tl">{d.steps.map((s, i) => (
            <div key={s.key} className={`rp-s ${s.state}`}><div className="d">{s.state === 'done' ? '✓' : i + 1}</div><div><b>{s.title}</b>
              {(s.when || s.meta) && <span>{s.when ? fmtDateTime(s.when) : ''}{s.when && s.meta ? ' · ' : ''}{s.meta}</span>}{s.note && <span>{s.note}</span>}{s.flag && <em className={s.flag[0]}>{s.flag[1]}</em>}</div></div>))}</div></div>
        <div><div className="rp-h">Issues found</div><div className="rp-sub">Checked automatically from this customer's history</div>
          {d.issues.length ? d.issues.map((i, k) => (<div key={k} className="rp-is"><i style={{ background: DOT[i.tone === 'grey' ? 'grey' : i.tone] }} /><div><b>{i.title}</b><p>{i.detail}</p></div></div>)) : <div style={{ fontSize: 13, color: '#166534' }}>No issues found.</div>}
          <div className="rp-h" style={{ marginTop: 16 }}>Latest activity</div>
          {d.activity.length ? d.activity.map((a, k) => (<div key={k} className="rp-kv"><span><b style={{ color: '#0f172a' }}>{a.who}</b> {a.text}</span><span style={{ whiteSpace: 'nowrap' }}>{fmtDateTime(a.at)}</span></div>)) : <div style={{ fontSize: 12.5, color: '#64748b' }}>Nothing yet.</div>}</div>
        <div><div className="rp-h">Money</div>
          {[['On-road price', rs(d.money.on_road)], ['Discount', d.money.discount ? rs(d.money.discount) : '—'], ['Paid', rs(d.money.paid)], ['Balance', rs(d.money.balance)]].map(([k, v]) => (<div key={k} className="rp-kv"><span>{k}</span><b>{v}</b></div>))}
          <div className="rp-h" style={{ marginTop: 16 }}>Documents</div>
          {d.documents.map((x) => (<div key={x.label} className="rp-kv"><span>{x.label}</span><span className={`rp-ok ${x.ok ? 'y' : 'n'}`}>{x.ok ? 'Done' : 'Missing'}</span></div>))}</div>
      </div>
    </Modal>
  )
}

function CancelModal({ params, branchId, branchName, onClose, openLead }) {
  const [d, setD] = useState(null)
  useEffect(() => { api.get('/reports/cancellations', { params: { ...params, ...(branchId ? { branch_id: branchId } : {}) } }).then((r) => setD(r.data)).catch(() => setD(false)) }, [params, branchId])
  return (
    <Modal onClose={onClose}>
      <div className="rp-hd"><div><div style={{ fontSize: 19, fontWeight: 700 }}>Cancellations{d ? ` — ${d.label}` : ''}</div>
        <div style={{ fontSize: 12.5, color: '#64748b' }}>Bookings cancelled before delivery · {branchName || 'all branches'}</div></div></div>
      {d === false ? <div className="hint">Could not load.</div> : !d ? <Loading /> : (
        <>
          <div className="rp-grid" style={{ marginTop: 6 }}>
            {[['Cancelled', d.total], ['Of the period\'s bookings', d.pct == null ? '—' : `${d.pct}% of ${d.bookings}`], ['Paid by these customers', rs(d.paid)], ['Furthest stage reached', dash(d.furthest)]].map(([k, v]) => (<div key={k} className="rp-kv"><span>{k}</span><b>{v}</b></div>))}
          </div>
          {d.reasons.length > 0 && (<div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '10px 0 4px' }}>{d.reasons.map((r) => (<span key={r.reason} style={{ fontSize: 12, background: '#f1f5f9', borderRadius: 20, padding: '4px 11px', color: '#475569' }}>{r.reason} <b style={{ color: '#0f172a' }}>{r.count}</b></span>))}</div>)}
          {d.rows.length === 0 ? <div className="hint" style={{ padding: 18 }}>No booking was cancelled in this period.</div> : (
            <div style={{ overflowX: 'auto', marginTop: 8 }}>
              <table className="rp-t"><thead><tr><th>Customer</th><th>Booking</th><th>Branch</th><th>PBA</th><th>Reached</th><th className="r">Paid</th><th>Reason</th><th>Date</th><th></th></tr></thead>
                <tbody>{d.rows.map((r) => (
                  <tr key={r.lead_id}><td><b>{r.customer}</b><div style={{ fontSize: 11.5, color: '#64748b' }}>{r.mobile}</div></td><td>{r.booking_no}</td><td>{dash(r.branch)}</td><td>{dash(r.pba)}</td><td>{dash(r.reached)}</td>
                    <td className="r">{rs(r.paid)}</td><td>{dash(r.reason)}</td><td style={{ whiteSpace: 'nowrap' }}>{fmtDate(r.date)}</td>
                    <td><button className="rp-btn" onClick={() => openLead(r.lead_id)}>Journey ›</button></td></tr>))}
                </tbody></table>
            </div>)}
        </>)}
    </Modal>
  )
}

function BranchModal({ b, params, onClose, onCustomers }) {
  const [d, setD] = useState(null)
  useEffect(() => { api.get('/owner/dashboard', { params: { period: params.period, on: params.on, branch_id: b.id } }).then((r) => setD(r.data)).catch(() => setD(false)) }, [b.id, params.period, params.on])
  const r = d && d.branches[0]
  const kv = r ? [['Leads', r.leads], ['Bookings', `${r.bookings}${r.target ? ` of ${r.target}` : ''}`], ['Achievement', r.achievement_pct == null ? '—' : r.achievement_pct + '%'], ['Invoiced', r.invoiced], ['Delivered', r.delivered],
    ['Test rides', r.test_rides], ['Conversion', dash(r.conversion_pct) + '%'], ['Vehicles in stock', r.stock_vehicles], ['Booked stock', r.booked_stock], ['Insurance pending', r.ins_pending], ['RTO pending', r.rto_pending],
    ['Invoice pending', r.invoice_pending], ['Delivery pending', r.delivery_pending], ['Booking amount', rs(r.booking_amount)], ['Booked value', rs(r.booked_value)], ['Outstanding', rs(r.outstanding)],
    ['Payment (paid / part / pending)', `${r.pay_paid} / ${r.pay_partial} / ${r.pay_pending}`], ['Cancelled', `${r.cancelled} · ${rs(r.cancelled_amount)}`]] : []
  return (
    <Modal onClose={onClose} small>
      <div className="rp-hd"><div><div style={{ fontSize: 19, fontWeight: 700 }}>{b.name}</div><div style={{ fontSize: 12.5, color: '#64748b' }}>{d && d.label} · {r && r.code}</div></div></div>
      {d === false ? <div className="hint">Could not load.</div> : !d ? <Loading /> : (
        <>
          <div className="rp-grid">{kv.map(([k, v]) => (<div key={k} className="rp-kv"><span>{k}</span><b>{v}</b></div>))}</div>
          {d.pba.length > 0 && (<><div className="rp-h" style={{ marginTop: 16 }}>PBAs in this branch</div>
            <table className="rp-t"><thead><tr><th>PBA</th><th className="r">Leads</th><th className="r">Bookings</th><th className="r">Delivered</th><th className="r">Conversion</th></tr></thead>
              <tbody>{d.pba.map((p) => (<tr key={p.user_id}><td><b>{p.name}</b></td><td className="r">{p.leads}</td><td className="r">{p.bookings}</td><td className="r">{p.delivered}</td><td className="r">{dash(p.conversion_pct)}%</td></tr>))}</tbody></table></>)}
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}><button className="rp-btn pri" onClick={onCustomers}>See its waiting customers ›</button></div>
        </>)}
    </Modal>
  )
}

function PersonModal({ p, onClose, onCustomers }) {
  const r = p.row
  const kv = p.kind === 'pba'
    ? [['Branch', dash(r.branch)], ['Leads', r.leads], ['Bookings', `${r.bookings}${r.target ? ` of ${r.target}` : ''}`], ['Achievement', r.achievement_pct == null ? 'No target' : r.achievement_pct + '%'], ['Bookings last period', r.bookings_prev],
      ['Invoiced', r.invoiced], ['Delivered', r.delivered], ['Booking amount', rs(r.booking_amount)], ['Outstanding', rs(r.outstanding)], ['Payment (paid / part / pending)', `${r.pay_paid} / ${r.pay_partial} / ${r.pay_pending}`],
      ['Insurance (done / pending)', `${r.ins_done} / ${r.ins_pending}`], ['RTO (done / pending)', `${r.rto_done} / ${r.rto_pending}`], ['Test rides (booked / done)', `${r.test_rides} / ${r.test_rides_done}`],
      ['Cancelled', r.cancelled], ['Conversion', dash(r.conversion_pct) + '%'], ['Customers stuck over 7 days', r.stuck]]
    : [['Branches', dash(r.branches)], ['Leads', r.total], ['Contacted', `${r.contacted} (${dash(r.contacted_pct)}%)`], ['Qualified', r.qualified], ['Test rides booked', r.tr_booked], ['Test rides completed', r.tr_completed],
      ['Quotations', r.quotations], ['Booked', r.booked], ['Delivered', r.delivered], ['Lost', r.lost], ['Calls made', r.calls], ['Calls connected', r.calls_connected], ['Follow-up pending', r.pending],
      ['Overdue follow-ups', r.overdue], ['Conversion', dash(r.conversion_pct) + '%'], ['Follow-up completion', dash(r.followup_completion_pct) + '%']]
  return (
    <Modal onClose={onClose} small>
      <div className="rp-hd"><div className="rp-av">{r.name.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase()}</div><div><div style={{ fontSize: 19, fontWeight: 700 }}>{r.name} {r.tone && <span className={`rp-tag ${TN[r.tone]}`} style={{ marginLeft: 6 }}>{TXT[r.tone]}</span>}</div><div style={{ fontSize: 12.5, color: '#64748b' }}>{p.kind === 'pba' ? 'PBA' : 'CRE'}</div></div></div>
      <div className="rp-grid">{kv.map(([k, v]) => (<div key={k} className="rp-kv"><span>{k}</span><b>{v}</b></div>))}</div>
      {p.kind === 'pba' && r.name !== 'Unassigned' && <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}><button className="rp-btn pri" onClick={onCustomers}>See waiting customers ›</button></div>}
    </Modal>
  )
}

// ------------------------------------------------------------------ the page
export default function ReportsPage() {
  const [view, setView] = useState('home')
  const [sub, setSub] = useState(null)
  const [pbaPreset, setPbaPreset] = useState('')
  const [period, setPeriod] = useState('month')
  const [on, setOn] = useState(today())
  const [branch, setBranch] = useState('')
  const [branches, setBranches] = useState([])
  const [lead, setLead] = useState(null)
  const [br, setBr] = useState(null)
  const [person, setPerson] = useState(null)
  const [canc, setCanc] = useState(null)       // {id, name} of the branch, or {} for all branches
  const params = useMemo(() => ({ period, on, ...(branch ? { branch_id: branch } : {}) }), [period, on, branch])
  useEffect(() => { api.get('/reports/branches').then((r) => setBranches(r.data)).catch(() => {}) }, [])
  const go = (v, s = null, preset = '') => { setView(v); setSub(s); setPbaPreset(preset) }
  const back = () => go('home')
  return (
    <Layout title="Reports" sub="Owner report and KPIs in one place">
      <style>{CSS}</style>
      <Bar period={period} setPeriod={setPeriod} on={on} setOn={setOn} branch={branch} setBranch={setBranch} branches={branches} showPeriod={view !== 'journey'} params={params} />
      {view === 'home' && <Home params={params} go={go} openBranch={(id, name) => setBr({ id, name })} openCancel={(id, name) => setCanc({ id, name })} />}
      {view === 'journey' && <Journey key={pbaPreset} branch={branch} preset={pbaPreset} back={back} openLead={setLead} />}
      {view === 'funnel' && <Funnel key={sub} params={params} preset={sub} back={back} openLead={setLead} />}
      {view === 'people' && <People params={params} kindInit={sub} back={back} go={go} openLead={setLead} openPerson={(kind, row) => setPerson({ kind, row })} />}
      {view === 'money' && <Money params={params} back={back} openBranch={(id, name) => setBr({ id: id || branches.find((b) => b.name === name)?.id, name })} />}
      {canc && <CancelModal params={params} branchId={canc.id || undefined} branchName={canc.name} onClose={() => setCanc(null)} openLead={setLead} />}
      {lead && <LeadModal id={lead} onClose={() => setLead(null)} />}
      {br && <BranchModal b={br} params={params} onClose={() => setBr(null)} onCustomers={() => { setBranch(String(br.id)); setBr(null); go('journey') }} />}
      {person && <PersonModal p={person} onClose={() => setPerson(null)} onCustomers={() => { const n = person.row.name; setPerson(null); go('journey', null, n) }} />}
    </Layout>
  )
}
