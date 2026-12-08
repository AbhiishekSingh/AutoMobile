// Home dashboard for the Owner, Admin and GM: a summary of every page in their sidebar.
//   Owner / Admin : performance tracker, target charts, approvals, then a card per page (Admin also gets Users / Sync / Activity)
//   GM            : the lighter version - performance tracker and a few page cards
// All numbers come from GET /owner/home (server decides what each role may see).
import { Fragment, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CartesianGrid, Bar, BarChart, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import Layout from '../../components/Layout'
import Pager from '../../components/Pager'
import { Empty, Loading, fmtDateTime } from '../../components/ui'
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
const dur = (h) => (h == null ? '—' : h >= 48 ? `${Math.floor(h / 24)} d ${Math.round(h % 24)} h` : `${Math.round(h)} h`)
const lakh = (v) => (v == null ? '—' : v >= 10000000 ? `₹ ${(v / 10000000).toFixed(2)} Cr` : v >= 100000 ? `₹ ${(v / 100000).toFixed(1)} L` : '₹ ' + Number(v).toLocaleString('en-IN'))
const n0 = (v) => (v == null ? '—' : Number(v).toLocaleString('en-IN'))

const TILES = [
  { key: 'open', label: 'Open bookings', field: 'open_bookings', bg: '#DBEAFE', color: '#1E3A8A', icon: '+', hint: 'Booked and not yet delivered (live count)' },
  { key: 'booked', label: 'Booked', field: 'booked', bg: '#D1FAE5', color: '#065F46', icon: '✓', hint: 'Bookings made in the chosen period' },
  { key: 'invoiced', label: 'Invoiced', field: 'invoiced', bg: '#EDE9FE', color: '#4C1D95', icon: '↗', hint: 'Invoices made in the chosen period' },
  { key: 'delivered', label: 'Delivered', field: 'delivered', bg: '#FEF3C7', color: '#78350F', icon: '→', hint: 'Bikes delivered in the chosen period' },
]

const CSS = `
.content:has(.hd-wrap){padding:0!important}
.hd-wrap{background:linear-gradient(120deg,#e8eef8 0%,#f8fafc 50%,#f3efe6 100%);border-radius:0;padding:18px 22px 72px;min-height:100%;color:#0f172a}
.hd-card{background:rgba(255,255,255,.62);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);border:1px solid rgba(255,255,255,.82);box-shadow:0 8px 28px rgba(15,23,42,.04);border-radius:22px;padding:16px 18px;min-width:0;display:flex;flex-direction:column}
.hd-panel{background:rgba(255,255,255,.52);border:1px solid rgba(255,255,255,.72);border-radius:14px;padding:10px;flex:1;min-height:170px;display:flex;flex-direction:column;justify-content:center;min-width:0}
.hd-ct{font-size:14px;font-weight:600;color:#0f172a;margin-bottom:12px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}
.hd-ct small{display:block;font-size:11px;font-weight:400;color:#64748b;margin-top:1px}
.hd-pill{font-size:11px;font-weight:500;color:#334155;background:rgba(255,255,255,.75);border:1px solid rgba(203,213,225,.8);border-radius:99px;padding:3px 10px;cursor:pointer;font-family:inherit;white-space:nowrap}
.hd-pill:hover{background:#fff}
.hd-link{font-size:11px;font-weight:500;color:#334155;background:rgba(255,255,255,.75);border:1px solid rgba(203,213,225,.8);border-radius:99px;padding:3px 10px;cursor:pointer;font-family:inherit;white-space:nowrap}
.hd-link:hover{background:#fff}
.hd-filter{display:flex;flex-wrap:wrap;align-items:center;gap:6px;background:rgba(255,255,255,.62);border:1px solid rgba(255,255,255,.82);border-radius:99px;padding:4px 6px}
.hd-filter button.p{border:0;background:transparent;font-size:12px;color:#475569;padding:5px 12px;border-radius:99px;cursor:pointer;font-family:inherit}
.hd-filter button.p.on{background:#020617;color:#fff;font-weight:600}
.hd-filter .sep{width:1px;height:16px;background:rgba(148,163,184,.5);margin:0 4px}
.hd-filter input,.hd-filter select{border:0;background:transparent;font-size:12px;font-weight:500;color:#334155;font-family:inherit;outline:none;padding:4px 2px}
.hd-filter .nv{border:0;background:transparent;color:#94a3b8;cursor:pointer;font-size:14px;padding:0 4px}
.hd-top{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin-bottom:14px}
.hd-live{font-size:11px;color:#64748b;display:flex;align-items:center;gap:6px}.hd-live i{width:8px;height:8px;border-radius:50%;background:#10b981;display:inline-block}
.hd-row{display:grid;gap:14px;margin-bottom:14px}
.hd-trk{display:flex;flex-wrap:wrap;gap:12px;align-items:stretch}
.hd-tiles{flex:4 1 460px;display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:12px;min-width:0}
.hd-tile{border:0;border-radius:18px;padding:14px;cursor:pointer;font-family:inherit;display:flex;flex-direction:column;justify-content:space-between;gap:10px;min-height:118px;text-align:left;transition:transform .15s}
.hd-tile:hover{transform:scale(1.015)}
.hd-tile .t{display:flex;justify-content:space-between;align-items:flex-start;gap:6px}
.hd-tile .l{font-size:10.5px;font-weight:600;letter-spacing:.7px;text-transform:uppercase;opacity:.9;line-height:1.25}
.hd-tile .ic{width:24px;height:24px;border-radius:50%;border:1px solid currentColor;opacity:.55;display:flex;align-items:center;justify-content:center;font-size:12px;flex-shrink:0}
.hd-tile .n{font-size:34px;font-weight:600;letter-spacing:-.02em;line-height:1}
.hd-today{flex:1 1 230px;min-width:0;display:flex;flex-direction:column}
.hd-today .it{background:rgba(255,255,255,.52);border:1px solid rgba(255,255,255,.72);border-radius:14px;padding:10px 14px;display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px}
.hd-today .it small{font-size:11px;color:#475569;font-weight:500;line-height:1.2}
.hd-today .it b{font-size:22px;font-weight:600;line-height:1}
.hd-ap{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}
.hd-ap>div{border-radius:18px;padding:14px;display:flex;flex-direction:column;justify-content:space-between;gap:8px;min-height:92px;cursor:pointer}
.hd-ap b{font-size:24px;font-weight:600;line-height:1.1}.hd-ap span{font-size:12px;font-weight:500;opacity:.9;line-height:1.3}
.hd-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(270px,1fr));gap:14px;margin-bottom:14px}
.hd-grid>div{display:flex;min-width:0}.hd-grid>div>.hd-card{flex:1}
.hd-ch{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:14px;margin-bottom:14px}
.hd-big{font-size:28px;font-weight:600;color:#0f172a;line-height:1.1}
.hd-sub{font-size:12px;color:#64748b;margin-top:3px;min-height:16px}
.hd-bar{height:8px;border-radius:99px;background:rgba(203,213,225,.7);margin-top:10px;overflow:hidden}.hd-bar i{display:block;height:100%;border-radius:99px;background:#2563EB}
.hd-kv{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:7px 12px;font-size:12px;color:#64748b;margin-top:14px;padding-top:12px;border-top:1px solid rgba(203,213,225,.7);align-content:start}
.hd-kv span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.hd-kv b{color:#0f172a;font-weight:600;text-align:right;white-space:nowrap}
.hd-tag{font-size:10px;font-weight:600;padding:2px 8px;border-radius:99px;margin-left:6px}
.hd-red{background:#FEE2E2;color:#991B1B}.hd-amb{background:#FEF3C7;color:#78350F}.hd-grn{background:#D1FAE5;color:#065F46}.hd-gry{background:#e2e8f0;color:#475569}
.hd-pills{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px}
.hd-pills span{padding:3px 10px;border-radius:99px;font-size:11px;font-weight:500}
.hd-none{flex:1;display:flex;align-items:center;justify-content:center;text-align:center;color:#94a3b8;font-size:12.5px;padding:8px}
`

function Card({ title, tag, big, sub, rows = [], to, linkText = 'View all ↗', nav, bar }) {
  return (
    <div className="hd-card">
      <div className="hd-ct"><span>{title}{tag && <span className={'hd-tag ' + tag[1]}>{tag[0]}</span>}</span>
        {to && <button type="button" className="hd-link" onClick={() => nav(to)}>{linkText}</button>}</div>
      <div className="hd-big">{big}</div>
      <div className="hd-sub">{sub}</div>
      {bar != null && <div className="hd-bar"><i style={{ width: Math.max(0, Math.min(100, bar)) + '%' }} /></div>}
      {rows.length > 0 && <div className="hd-kv">{rows.map(([a, b]) => (<Fragment key={a}><span title={a}>{a}</span><b>{b}</b></Fragment>))}</div>}
    </div>)
}

// X-axis label under each pair of bars: the model name and the achievement %
const ModelTick = ({ x, y, payload, rows }) => {
  const r = rows.find((m) => m.model === payload.value)
  const name = String(payload.value || '')
  const short = name.length > 11 ? name.slice(0, 10) + '…' : name
  return (<g transform={`translate(${x},${y})`}>
    <text y={12} textAnchor="middle" fontSize={11} fill="#475569"><title>{name}</title>{short}</text>
    {r?.pct != null && <text y={27} textAnchor="middle" fontSize={11} fontWeight={700} fill={r.pct >= 75 ? '#17803d' : r.pct >= 50 ? '#b45309' : '#b3261e'}>{r.pct}%</text>}
  </g>)
}

export default function HomeDashboardPage() {
  const nav = useNavigate()
  const [period, setPeriod] = useState('month')
  const [on, setOn] = useState(today())
  const [branch, setBranch] = useState('')
  const [d, setD] = useState(null)
  const [tick, setTick] = useState(0)
  const [drill, setDrill] = useState(null)         // 'open' | 'booked' | 'invoiced' | 'delivered'
  const [dd, setDd] = useState(null)
  const [pg, setPg] = useState({ page: 1, size: 25 })
  useEffect(() => { const t = setInterval(() => setTick((n) => n + 1), 60000); return () => clearInterval(t) }, [])
  const params = useMemo(() => ({ period, on, ...(branch ? { branch_id: branch } : {}) }), [period, on, branch])
  useEffect(() => { api.get('/owner/home', { params }).then((r) => setD(r.data)).catch(() => setD(false)) }, [params, tick])
  useEffect(() => { setDrill(null) }, [period, on, branch])
  useEffect(() => {
    if (!drill) { setDd(null); return }
    setDd(null); setPg((p) => ({ ...p, page: 1 }))
    api.get('/owner/home/customers', { params: { ...params, metric: drill } }).then((r) => setDd(r.data)).catch(() => setDd(false))
  }, [drill, params])

  const TITLE = 'DASHBOARD'
  if (d === null) return <Layout title={TITLE}><Loading /></Layout>
  if (d === false) return <Layout title={TITLE}><div className="hint">Could not load the dashboard.</div></Layout>
  const full = d.role === 'OWNER' || d.role === 'ADMIN'
  const isAdmin = d.role === 'ADMIN'
  const T = d.tracker || {}, C = d.cards || {}
  const branchName = branch ? d.branch_options.find((b) => String(b.id) === String(branch))?.name : 'All branches'
  const maxOpen = Math.max(1, T.open_bookings || 0, T.booked || 0, T.invoiced || 0, T.delivered || 0)

  const tracker = (
    <div className="hd-trk" style={{ marginBottom: 14 }}>
      <div className="hd-card" style={{ flex: '4 1 480px' }}>
        <div className="hd-ct"><span>Performance Tracker<small>Click a tile to see the customers</small></span></div>
        <div className="hd-tiles" style={{ flex: 'none' }}>
          {TILES.map((t) => (
            <button type="button" key={t.key} className="hd-tile" title={t.hint} onClick={() => setDrill(drill === t.key ? null : t.key)}
              style={{ background: t.bg, color: t.color, ...(drill === t.key ? { outline: `2px solid ${t.color}`, outlineOffset: 2 } : {}) }}>
              <div className="t"><span className="l">{t.label}</span><span className="ic">{t.icon}</span></div>
              <div className="n">{n0(T[t.field])}</div>
            </button>))}
        </div>
      </div>
      <div className="hd-card hd-today" style={{ flex: '1 1 230px' }}>
        <div className="hd-ct">Today's</div>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
          <div className="it"><small>FOLLOW-UPS DUE</small><b>{n0(d.today?.followups_due)}</b></div>
          <div className="it" style={{ marginBottom: 0 }}><small>QUOTATIONS SHARED</small><b style={{ color: '#2563EB' }}>{n0(d.today?.quotations_shared)}</b></div>
        </div>
      </div>
    </div>)

  // ---- drill-down list under the tracker ----
  const drillRows = dd?.rows || []
  const drillPage = drillRows.slice((pg.page - 1) * pg.size, pg.page * pg.size)
  const drillPanel = drill && (
    <div className="hd-card" style={{ marginBottom: 14 }}>
      <div className="hd-ct"><span>{TILES.find((t) => t.key === drill)?.label}<small>{dd ? dd.total : '…'} customer{dd?.total === 1 ? '' : 's'}</small></span>
        <button type="button" className="hd-link" onClick={() => setDrill(null)}>Close ✕</button></div>
      {dd === null ? <Loading /> : dd === false ? <div className="hint">Could not load the list.</div> : !drillRows.length ? <Empty>No customers.</Empty> : (<>
        <div className="table-wrap"><table className="data-table">
          <thead><tr><th>Customer</th><th>Enquiry</th><th>Branch</th><th>PBA</th><th>Detail</th><th /></tr></thead>
          <tbody>{drillPage.map((r) => (<tr key={r.lead_id}>
            <td className="cell-primary">{r.customer}<div className="muted-note">{r.phone}{r.model ? ' · ' + r.model : ''}</div></td>
            <td>{r.enquiry_no}</td><td>{(r.branch || '—').replace(/^\s*S\.?\s*K\.?\s*KTM\s*/i, '')}</td><td>{r.pba || '—'}</td>
            <td className="cell-muted">{r.detail}</td>
            <td style={{ textAlign: 'right' }}><button type="button" className="btn btn-outline btn-sm" onClick={() => nav(`/handoff/${r.lead_id}`)}>Open</button></td>
          </tr>))}</tbody></table></div>
        <Pager page={pg.page} size={pg.size} total={drillRows.length} onPage={(p) => setPg({ ...pg, page: p })} onSize={(s) => setPg({ page: 1, size: s })} />
      </>)}
    </div>)

  // ---- targets, sales donut, sales line ----
  const tg = d.targets
  const noTarget = tg && !tg.target_total
  const slices = tg ? [['Achieved', tg.achieved, '#059669'], ['To be achieved', tg.to_achieve, '#2563EB'], ['Cancelled', tg.cancelled, '#ef4444']].filter(([, v]) => v != null) : []
  const sliceTotal = slices.reduce((a, [, v]) => a + (v || 0), 0)
  const yr = d.sales_year || []
  const hasYrTarget = yr.some((m) => m.target != null)
  const charts = full && (
    <div className="hd-ch">
      <div className="hd-card">
        <div className="hd-ct"><span>Target Tracker - Model Wise</span><button type="button" className="hd-link" onClick={() => nav('/targets')}>Targets ↗</button></div><div className="hd-panel">
        {!tg ? <div className="hd-none">Targets are monthly - choose Monthly, Quarterly or Yearly.</div>
          : !tg.models.length ? <div className="hd-none">No bookings or targets in this period.</div> : (<>
            <ResponsiveContainer width="100%" height={180}>
              <BarChart data={tg.models} margin={{ top: 14, right: 8, left: -18, bottom: 14 }} barGap={3}>
                <CartesianGrid stroke="#eef1f6" vertical={false} />
                <XAxis dataKey="model" interval={0} height={44} tick={<ModelTick rows={tg.models} />} />
                <YAxis tick={{ fontSize: 10.5, fill: '#94a3b8' }} allowDecimals={false} />
                <Tooltip />
                <Legend iconType="square" wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="target" name="Target" fill="#cbd5e1" radius={[3, 3, 0, 0]} />
                <Bar dataKey="achieved" name="Achieved" fill="#2563EB" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
            {noTarget && <div className="muted-note" style={{ textAlign: 'center' }}>No targets are set for this period. <button type="button" className="hd-link" onClick={() => nav('/targets')}>Set targets ↗</button></div>}
          </>)}
        </div>
      </div>
      <div className="hd-card">
        <div className="hd-ct">Total Sales of Vehicles</div>
        {!tg ? <div className="hd-panel"><div className="hd-none">Choose Monthly, Quarterly or Yearly.</div></div> : (<>
          <div className="hd-pills">
            <span style={{ background: '#D1FAE5', color: '#065F46' }}>Achieved {tg.achieved}</span>
            <span style={{ background: '#DBEAFE', color: '#1E3A8A' }}>To be achieved {tg.to_achieve == null ? '—' : tg.to_achieve}</span>
            <span style={{ background: '#FEE2E2', color: '#991B1B' }}>Cancelled {tg.cancelled}</span>
          </div>
          <div className="hd-panel">
            {sliceTotal > 0 ? (
              <div style={{ position: 'relative' }}>
                <ResponsiveContainer width="100%" height={150}>
                  <PieChart><Pie data={slices.map(([name, value]) => ({ name, value }))} dataKey="value" innerRadius={44} outerRadius={66} paddingAngle={1} stroke="none">
                    {slices.map(([name, , color]) => <Cell key={name} fill={color} />)}</Pie><Tooltip /></PieChart>
                </ResponsiveContainer>
                <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
                  <b style={{ fontSize: 22, color: '#0f172a' }}>{sliceTotal}</b><span className="muted-note">Total</span></div>
              </div>) : <div className="hd-none">No sales yet.</div>}
            <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap', fontSize: 11.5, color: '#475569', minHeight: 20, marginTop: 4 }}>
              {slices.map(([name, v, color]) => <span key={name}><i style={{ display: 'inline-block', width: 9, height: 9, borderRadius: '50%', background: color, marginRight: 5 }} />{name} ({v})</span>)}</div>
          </div>
        </>)}
      </div>
      <div className="hd-card">
        <div className="hd-ct"><span>Total Sales Overview<small>· year to date</small></span></div><div className="hd-panel">
        {yr.length ? (
          <ResponsiveContainer width="100%" height={180}>
            <LineChart data={yr} margin={{ top: 14, right: 10, left: -18, bottom: 0 }}>
              <CartesianGrid stroke="#eef1f6" vertical={false} />
              <XAxis dataKey="month" tick={{ fontSize: 10.5, fill: '#94a3b8' }} />
              <YAxis tick={{ fontSize: 10.5, fill: '#94a3b8' }} allowDecimals={false} />
              <Tooltip />
              <Legend iconType="plainline" wrapperStyle={{ fontSize: 11 }} />
              <Line type="monotone" dataKey="achieved" name="Achieved" stroke="#059669" strokeWidth={2.5} dot={{ r: 3 }} connectNulls={false} />
              {hasYrTarget && <Line type="monotone" dataKey="target" name="Target" stroke="#2563EB" strokeWidth={2.5} strokeDasharray="6 5" dot={false} />}
            </LineChart>
          </ResponsiveContainer>) : <div className="hd-none">No data yet.</div>}
        </div>
      </div>
    </div>)

  // ---- approvals strip (Owner approves; Admin only views) ----
  const A = d.approvals
  const approvals = full && A && (
    <div className="hd-card" style={{ marginBottom: 14 }}>
      <div className="hd-ct"><span>Approvals {A.initial + A.final + A.special > 0
        ? <span className="hd-tag hd-amb">{isAdmin ? 'waiting for the Owner' : 'needs the Owner'}</span> : <span className="hd-tag hd-grn">all clear</span>}</span>
        <button type="button" className="hd-link" onClick={() => nav('/owner')}>{isAdmin ? 'View approvals ↗' : 'Open approvals ↗'}</button></div>
      <div className="hd-ap">
        {[[A.initial, 'Initial pending', '#FEF3C7', '#78350F'], [A.final, 'Final pending', '#DBEAFE', '#1E3A8A'], [A.special, 'Special case pending', '#EDE9FE', '#4C1D95'],
          [A.approved_today, 'Approved today', '#D1FAE5', '#065F46'],
          [A.longest_hours == null ? '—' : dur(A.longest_hours), A.longest_customer ? `Longest waiting - ${A.longest_customer}` : 'Longest waiting', '#FEE2E2', '#991B1B']].map(([n, l, bg, fg]) => (
          <div key={l} role="button" tabIndex={0} style={{ background: bg, color: fg }} onClick={() => nav('/owner')}><b>{n}</b><span>{l}</span></div>))}
      </div>
    </div>)

  // ---- one card per sidebar page ----
  const cards = []
  const add = (key, node) => { if (node) cards.push(<div key={key} style={{ minWidth: 0 }}>{node}</div>) }
  const S = C.stock, AC = C.accounts, DL = C.deal, KP = C.kpi, IN = C.insurance, RT = C.rto, AT = C.atw, PB = C.pba, CR = C.cre
  if (full) {
    add('stock', S && <Card nav={nav} title="Stock" big={n0(S.bikes)} sub="Bikes in stock" to="/stock" bar={S.bikes ? (S.warehouse / S.bikes) * 100 : 0}
      rows={[['Warehouse', n0(S.warehouse)], ['Showrooms', n0(S.showrooms)], ['Accessories out of stock', `${S.accessories_out} of ${S.accessory_items}`]]} />)
    add('accounts', AC && <Card nav={nav} title="Accounts" big={lakh(AC.collected)} sub="Collected in this period" to="/accounts"
      rows={[['Outstanding', lakh(AC.outstanding)], ['Bookings with dues', n0(AC.with_dues)]]} />)
  }
  add('deal', DL && <Card nav={nav} title="Deal workflow" tag={DL.stuck ? ['watch', 'hd-amb'] : null} big={n0(DL.stuck)} sub="Files stuck over 72 hours" to="/workflow"
    rows={[['Files in the workflow', n0(DL.in_workflow)], ['Longest wait', dur(DL.longest_hours)], ['Waiting at', DL.longest_step || '—']]} />)
  if (full) add('kpi', KP && <Card nav={nav} title="KPI view" big={KP.booked_pct == null ? '—' : KP.booked_pct + '%'} sub="Of enquiries got booked" to="/owner/kpi"
    rows={[['Enquiries', n0(KP.enquiries)], ['Booked', n0(KP.booked)], ['Delivered', n0(KP.delivered)]]} />)
  add('insurance', IN && <Card nav={nav} title="Insurance" big={`${n0(IN.pending)} pending`} sub={`${n0(IN.completed)} completed in this period`} to="/insurance"
    rows={[['Waiting longest', dur(IN.longest_hours)], ['Policies expiring in 30 days', n0(IN.expiring)]]} />)
  add('rto', RT && <Card nav={nav} title="RTO" big={`${n0(RT.pending)} pending`} sub={`${n0(RT.registered)} registered in this period`} to="/gm/rto"
    rows={[['Waiting longest', dur(RT.longest_hours)]]} />)
  add('atw', AT && <Card nav={nav} title="ATW" big={`${n0(AT.pending)} request${AT.pending === 1 ? '' : 's'}`} sub={`${n0(AT.approved)} approved in this period`} to="/gm/atw"
    rows={[['Waiting for the Owner', n0(AT.pending)]]} />)
  add('pba', PB && <Card nav={nav} title="PBA Reports" big={PB.conversion_pct == null ? '—' : PB.conversion_pct + '%'} sub="Enquiry to booking" to="/gm/pba-reports"
    rows={[['Top PBA', PB.top_name ? `${PB.top_name} (${PB.top_bookings})` : '—'], ['Active PBAs', n0(PB.active_pbas)]]} />)
  add('cre', CR && <Card nav={nav} title="CRE Reports" big={n0(CR.test_rides_done)} sub="Test rides completed" to="/gm/cre-reports"
    rows={[['Test rides booked', n0(CR.test_rides)], ['Delivered, final review due', n0(CR.reviews_due)]]} />)

  const AD = d.admin
  const adminCards = isAdmin && AD && (
    <div className="hd-grid">
      {AD.users && <Card nav={nav} title="Users" tag={['Admin only', 'hd-gry']} big={n0(AD.users.total)} sub="Active users" to="/admin"
        rows={[['PBA', n0(AD.users.pba)], ['CRE', n0(AD.users.cre)], ['Others', n0(AD.users.others)]]} />}
      {AD.sync && <Card nav={nav} title="Sync failures" tag={['Admin only', AD.sync.open ? 'hd-red' : 'hd-gry']} big={n0(AD.sync.open)} sub="Failures not yet fixed" to="/admin/sync-log"
        rows={[['Last failure', AD.sync.last_at ? fmtDateTime(AD.sync.last_at) : '—']]} />}
      {AD.activity && <Card nav={nav} title="Activity log" tag={['Admin only', 'hd-gry']} big={n0(AD.activity.today)} sub="Changes made today" to="/admin/activity-log"
        rows={[['Most active', AD.activity.top_user || '—']]} />}
    </div>)

  return (
    <Layout title={TITLE} sub={`${branchName} · ${d.label}`}>
      <style>{CSS}</style>
      <div className="hd-wrap">
      <div className="hd-top">
        <div className="hd-filter">
          {PERIODS.map(([k, l]) => <button key={k} type="button" className={'p' + (period === k ? ' on' : '')} onClick={() => setPeriod(k)}>{l}</button>)}
          <span className="sep" />
          <button type="button" className="nv" onClick={() => setOn(shift(period, on, -1))}>‹</button>
          <input type="date" value={on} onChange={(e) => e.target.value && setOn(e.target.value)} />
          <button type="button" className="nv" onClick={() => setOn(shift(period, on, 1))}>›</button>
          <span className="sep" />
          <select value={branch} onChange={(e) => setBranch(e.target.value)}>
            <option value="">All branches</option>{d.branch_options.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
        </div>
        <div className="hd-live"><i />Auto-updates every minute</div>
      </div>

      {tracker}
      {drillPanel}
      {charts}
      {approvals}
      <div className="hd-grid">{cards}</div>
      {adminCards}
      </div>
    </Layout>)
}
