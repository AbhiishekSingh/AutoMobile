// Home dashboard for the Owner, Admin and GM: a summary of every page in their sidebar.
//   Owner / Admin : performance tracker, target charts, approvals, then a card per page (Admin also gets Users / Sync / Activity)
//   GM            : the lighter version - performance tracker and a few page cards
// All numbers come from GET /owner/home (server decides what each role may see).
import { Fragment, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import Layout from '../../components/Layout'
import Pager from '../../components/Pager'
import { Empty, Loading, fmtDateTime } from '../../components/ui'
import api from '../../lib/api'
import DrillModal from './DrillModal'
import FollowupRatio from './FollowupRatio'
import { LeadModal, LR_CSS } from '../leadreports/LeadReportsPage'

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
.hd-ck{cursor:pointer}.hd-ck:hover{filter:brightness(.97);box-shadow:0 0 0 2px #93c5fd inset}.hd-big.hd-ck:hover,.hd-sub.hd-ck:hover{color:#2563eb;box-shadow:none;filter:none}
.hd-today{flex:1 1 230px;min-width:0;display:flex;flex-direction:column}
.hd-today .it{background:rgba(255,255,255,.52);border:1px solid rgba(255,255,255,.72);border-radius:14px;padding:10px 14px;display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px}
.hd-today .it small{font-size:11px;color:#475569;font-weight:500;line-height:1.2}
.hd-today .it b{font-size:22px;font-weight:600;line-height:1}
.hd-ap{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}
.hd-ap>div{border-radius:18px;padding:14px;display:flex;flex-direction:column;justify-content:space-between;gap:8px;min-height:92px;cursor:pointer}
.hd-ap b{font-size:24px;font-weight:600;line-height:1.1}.hd-ap span{font-size:12px;font-weight:500;opacity:.9;line-height:1.3}
.hd-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(270px,1fr));gap:14px;margin-bottom:14px}
.hd-grid>div{display:flex;min-width:0}.hd-grid>div>.hd-card{flex:1}
.hd-tts{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:14px}.hd-tt{border-radius:16px;padding:14px 16px;display:flex;gap:12px;align-items:center;min-width:0}.hd-tt{transition:transform .12s,box-shadow .12s}.hd-tt:hover{transform:translateY(-2px);box-shadow:0 8px 22px rgba(15,23,42,.1)}.hd-tt .ic{width:42px;height:42px;border-radius:50%;background:rgba(255,255,255,.7);display:flex;align-items:center;justify-content:center;font-size:19px;flex:none}.hd-tt .l{font-size:11.5px;font-weight:700;letter-spacing:.03em;text-transform:uppercase;opacity:.9}.hd-tt .n{font-size:26px;font-weight:700;line-height:1.15}.hd-tt .s{font-size:12px;opacity:.85;margin-top:2px}.hd-tp{height:6px;border-radius:6px;background:rgba(255,255,255,.65);overflow:hidden;margin-top:6px}.hd-tp i{display:block;height:100%;background:currentColor}@media(max-width:1100px){.hd-tts{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:560px){.hd-tts{grid-template-columns:1fr}}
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
.hd-sc{padding:18px 20px}
.hd-sh{display:flex;align-items:center;gap:10px;margin-bottom:16px;min-height:32px}
.hd-si{width:32px;height:32px;border-radius:10px;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.hd-si svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
.hd-st{flex:1;min-width:0;font-size:14px;font-weight:600;color:#0f172a;display:flex;align-items:center;gap:6px;white-space:nowrap}
.hd-st>span:first-child{overflow:hidden;text-overflow:ellipsis}
.hd-st .hd-tag{margin-left:0;flex-shrink:0}
.hd-sc .hd-big{font-size:30px;letter-spacing:-.02em;display:flex;align-items:baseline;gap:7px;white-space:nowrap}
.hd-sc .hd-big em{font-style:normal;font-size:15px;font-weight:500;color:#475569;letter-spacing:0}
.hd-sc .hd-sub{font-size:12.5px;margin-top:5px;min-height:18px}
.hd-sc .hd-bar{margin-top:12px;height:7px}
.hd-sc .hd-kv{display:block;margin-top:14px;padding-top:4px}
.hd-kv .r{display:flex;justify-content:space-between;align-items:center;gap:14px;min-height:36px;border-bottom:1px solid rgba(203,213,225,.5);font-size:12.5px}
.hd-kv .r:last-child{border-bottom:0}
.hd-kv .r span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#64748b}
.hd-kv .r b{max-width:62%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:right;color:#0f172a;font-weight:600}
.hd-mt{display:flex;flex-direction:column;width:100%}
.hd-mt .sum{display:flex;justify-content:space-between;align-items:baseline;gap:8px;padding:2px 4px 10px;font-size:12px;color:#64748b}
.hd-mt .sum b{font-size:20px;font-weight:600;color:#0f172a;margin-right:5px}
.hd-mr{padding:7px 4px;border-top:1px solid rgba(203,213,225,.5)}
.hd-mr .h{display:flex;align-items:center;gap:10px}
.hd-mr .nm{flex:1;min-width:0;font-size:13px;font-weight:600;color:#0f172a;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hd-mr .qt{font-size:12px;color:#64748b;white-space:nowrap}.hd-mr .qt b{color:#0f172a;font-weight:600}
.hd-mr .pc{min-width:46px;text-align:center;font-size:11px;font-weight:700;padding:2px 8px;border-radius:99px}
.hd-mr .tr{height:6px;border-radius:99px;background:rgba(203,213,225,.65);margin-top:5px;overflow:hidden}
.hd-mr .tr i{display:block;height:100%;border-radius:99px}
.hd-mt .more{align-self:center;margin-top:6px}
.hd-tr{display:grid;grid-template-columns:minmax(260px,5fr) minmax(300px,7fr);gap:14px;margin-bottom:14px}
.hd-tr .rt{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:10px}
.hd-tr .rt div{border-radius:14px;padding:9px 10px;text-align:center}
.hd-tr .rt b{display:block;font-size:20px;font-weight:600;line-height:1.1}
.hd-tr .rt span{display:block;font-size:10.5px;margin-top:3px;line-height:1.25}
.hd-tr .rt small{display:block;font-size:10px;opacity:.75;margin-top:2px}
@media(max-width:820px){.hd-tr{grid-template-columns:1fr}}
.hd-fill{flex:1;min-height:200px;position:relative;width:100%}.hd-fill>div.in{position:absolute;inset:0}
.hd-none{flex:1;display:flex;align-items:center;justify-content:center;text-align:center;color:#94a3b8;font-size:12.5px;padding:8px}
`

const IC = {
  Stock: ['M21 8l-9-5-9 5v8l9 5 9-5V8z M3 8l9 5 9-5 M12 13v8', '#DBEAFE', '#1D4ED8'],
  Accounts: ['M3 7h16a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V7z M3 7l2.5-3H17 M16 14h2', '#D1FAE5', '#047857'],
  'Deal workflow': ['M4 4h6v5H4z M14 15h6v5h-6z M7 9v3a2 2 0 002 2h5', '#FEF3C7', '#B45309'],
  'KPI view': ['M5 20V11 M12 20V4 M19 20v-6', '#EDE9FE', '#6D28D9'],
  Insurance: ['M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z M9 12l2 2 4-4', '#CCFBF1', '#0F766E'],
  RTO: ['M5 3h14v18H5z M9 8h6 M9 12h6 M9 16h3', '#E0F2FE', '#0369A1'],
  ATW: ['M12 7v5l3 2 M21 12a9 9 0 11-18 0 9 9 0 0118 0z', '#FFE4E6', '#BE123C'],
  'PBA Reports': ['M12 12a4 4 0 100-8 4 4 0 000 8z M4 21c0-4 4-6 8-6s8 2 8 6', '#E0E7FF', '#4338CA'],
  'CRE Reports': ['M4 14v-2a8 8 0 0116 0v2 M4 14a2 2 0 002 2h1v-5H6a2 2 0 00-2 2z M20 14a2 2 0 01-2 2h-1v-5h1a2 2 0 012 2z', '#FFEDD5', '#C2410C'],
  Users: ['M12 12a4 4 0 100-8 4 4 0 000 8z M4 21c0-4 4-6 8-6s8 2 8 6', '#E2E8F0', '#334155'],
  'Sync failures': ['M21 12a9 9 0 01-15.5 6.2 M3 12A9 9 0 0118.5 5.8 M18 2v4h-4 M6 22v-4h4', '#FEE2E2', '#B91C1C'],
  'Activity log': ['M3 12h4l3-8 4 16 3-8h4', '#E2E8F0', '#334155'],
}

function Card({ title, tag, big, sub, rows = [], to, linkText = 'View all ↗', nav, bar, drill, subDrill, go }) {
  const ic = IC[title] || IC.Users
  const m = typeof big === 'string' ? big.match(/^(\S+) (pending|requests?)$/) : null
  return (
    <div className="hd-card hd-sc">
      <div className="hd-sh">
        <span className="hd-si" style={{ background: ic[1], color: ic[2] }}><svg viewBox="0 0 24 24"><path d={ic[0]} /></svg></span>
        <span className="hd-st"><span>{title}</span></span>
        {to && <button type="button" className="hd-link" onClick={() => nav(to)}>{linkText}</button>}
      </div>
      <div className={'hd-big' + (drill ? ' hd-ck' : '')} title={drill ? 'Click to see the customers' : undefined} onClick={drill ? () => go(drill) : undefined}>{m ? <>{m[1]}<em>{m[2]}</em></> : big}{tag && <span className={'hd-tag ' + tag[1]} style={{ marginLeft: 'auto', alignSelf: 'center' }}>{tag[0]}</span>}</div>
      <div className={'hd-sub' + (subDrill ? ' hd-ck' : '')} title={subDrill ? 'Click to see the customers' : undefined} onClick={subDrill ? () => go(subDrill) : undefined}>{sub}</div>
      <div className="hd-bar" style={{ visibility: bar == null ? 'hidden' : 'visible' }}><i style={{ width: Math.max(0, Math.min(100, bar || 0)) + '%' }} /></div>
      {rows.length > 0 && <div className="hd-kv">{rows.map(([a, b]) => (<div className="r" key={a}><span title={a}>{a}</span><b title={String(b)}>{b}</b></div>))}</div>}
    </div>)
}

// Model-wise targets as a ranked list: name, booked / target, progress bar and % pill
const TONE = { g: ['#059669', '#D1FAE5', '#065F46'], a: ['#D97706', '#FEF3C7', '#78350F'], r: ['#F87171', '#FEE2E2', '#991B1B'], n: ['#CBD5E1', '#E2E8F0', '#475569'] }
function ModelRows({ models, achieved, total, nav, max = 4, go }) {
  const rows = [...models].sort((x, y) => (y.target || 0) - (x.target || 0) || (y.achieved || 0) - (x.achieved || 0))
  const overall = total ? Math.round((achieved || 0) * 100 / total) : null
  return (
    <div className="hd-mt">
      <div className="sum"><span><b>{n0(achieved)}</b>{total ? `of ${n0(total)} booked` : 'booked'}</span>{overall != null && <span>{overall}% overall</span>}</div>
      {rows.slice(0, max).map((m) => {
        const t = m.target || 0, a = m.achieved || 0
        const pct = t ? Math.min(100, Math.round(a * 100 / t)) : null
        const tone = TONE[pct == null || a === 0 ? 'n' : pct >= 75 ? 'g' : pct >= 40 ? 'a' : 'r']
        return (
          <div className="hd-mr hd-ck" key={m.model} title="Click to see the bookings of this model" onClick={() => go('booked', m.model)}>
            <div className="h">
              <span className="nm" title={m.model}>{m.model}</span>
              <span className="qt"><b>{n0(a)}</b> / {t ? n0(t) : '—'}</span>
              <span className="pc" style={{ background: tone[1], color: tone[2] }}>{pct == null ? 'No target' : pct + '%'}</span>
            </div>
            <div className="tr"><i style={{ width: (pct == null ? (a ? 100 : 0) : pct) + '%', background: tone[0] }} /></div>
          </div>)
      })}
      {rows.length > max && <button type="button" className="hd-link more" onClick={() => nav('/targets')}>+{rows.length - max} more models ↗</button>}
    </div>)
}

export default function HomeDashboardPage() {
  const nav = useNavigate()
  const [period, setPeriod] = useState('month')
  const [on, setOn] = useState(today())
  const [branch, setBranch] = useState('')
  const [d, setD] = useState(null)
  const [tick, setTick] = useState(0)
  const [qv, setQv] = useState(null)               // customer quick view (journey pop-up) opened from the list under the tracker
  const [drill, setDrill] = useState(null)         // 'open' | 'booked' | 'invoiced' | 'delivered'
  const [dd, setDd] = useState(null)
  const [dm, setDm] = useState(null)             // customers behind a card / chart: { metric, model }
  const go = (metric, model) => setDm({ metric, model })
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
  const full = d.role === 'OWNER' || d.role === 'ADMIN' || d.role === 'GM'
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
          <div className="it hd-ck" onClick={() => go('followups')} title="Click to see the customers"><small>FOLLOW-UPS DUE</small><b>{n0(d.today?.followups_due)}</b></div>
          <div className="it hd-ck" style={{ marginBottom: 0 }} onClick={() => go('quotes')} title="Click to see the customers"><small>QUOTATIONS SHARED</small><b style={{ color: '#2563EB' }}>{n0(d.today?.quotations_shared)}</b></div>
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
          <tbody>{drillPage.map((r) => (<tr key={r.lead_id} style={{ cursor: 'pointer' }} onClick={() => setQv(r.lead_id)}>
            <td className="cell-primary">{r.customer}<div className="muted-note">{r.phone}{r.model ? ' · ' + r.model : ''}</div></td>
            <td>{r.enquiry_no}</td><td>{(r.branch || '—').replace(/^\s*S\.?\s*K\.?\s*KTM\s*/i, '')}</td><td>{r.pba || '—'}</td>
            <td className="cell-muted">{r.detail}</td>
            <td style={{ textAlign: 'right' }}><button type="button" className="btn btn-outline btn-sm" onClick={(e) => { e.stopPropagation(); setQv(r.lead_id) }}>Quick view ›</button></td>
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
  // ---- the four target tiles (same look as the Targets page) ----
  const tgTiles = (() => {
    if (!tg) return null
    const a = new Date(on + 'T00:00:00Z'), t0 = new Date(today() + 'T00:00:00Z')
    let st, en
    if (period === 'month') { st = Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), 1); en = Date.UTC(a.getUTCFullYear(), a.getUTCMonth() + 1, 1) }
    else if (period === 'quarter') { const q = Math.floor(a.getUTCMonth() / 3) * 3; st = Date.UTC(a.getUTCFullYear(), q, 1); en = Date.UTC(a.getUTCFullYear(), q + 3, 1) }
    else { st = Date.UTC(a.getUTCFullYear(), 0, 1); en = Date.UTC(a.getUTCFullYear() + 1, 0, 1) }
    const DAY = 86400000, total = Math.round((en - st) / DAY)
    const gone = Math.min(total, Math.max(0, Math.floor((t0.getTime() - st) / DAY) + 1))
    const left = Math.max(0, total - gone), expected = Math.round(gone * 100 / total)
    const T = tg.target_total, A = tg.achieved, todo = T ? Math.max(T - A, 0) : null
    const label = period === 'month' ? 'this month' : period === 'quarter' ? 'this quarter' : 'this year'
    const tile = (bg, fg, ic, l, n, sub, bar, to, metric) => (
      <div className="hd-tt" role="link" tabIndex={0} title={metric ? 'Click to see the customers' : 'Open the Targets page'} style={{ background: bg, color: fg, cursor: 'pointer' }} onClick={() => (metric ? go(metric) : nav('/targets?tab=' + to))} onKeyDown={(e) => e.key === 'Enter' && (metric ? go(metric) : nav('/targets?tab=' + to))}><span className="ic">{ic}</span>
        <div style={{ flex: 1, minWidth: 0 }}><div className="l">{l}</div><div className="n">{n}</div>
          {bar != null && <div className="hd-tp"><i style={{ width: Math.min(100, bar) + '%' }} /></div>}<div className="s">{sub}</div></div></div>)
    return (
      <div className="hd-tts">
        {tile('#DBEAFE', '#1E3A8A', '🎯', `Achieved ${label}`, <>{A} <span style={{ fontSize: 13, fontWeight: 500 }}>{T ? `of ${T} target` : 'bookings'}</span></>, T ? `${tg.pct}% achieved` : 'No targets set yet', T ? tg.pct : null, 'showroom', 'booked')}
        {tile('#D1FAE5', '#065F46', '📈', 'Achievement', T ? tg.pct + '%' : '—', `Expected by today: ${expected}%`, null, 'showroom', 'booked')}
        {tile('#EDE9FE', '#4C1D95', '📅', 'Days left', left, T && left ? `~${Math.ceil(todo / left)} bookings a day to hit target` : T ? 'Period is over' : 'Set targets to see the daily pace', null, 'pba')}
        {tile('#FEF3C7', '#78350F', '🏍️', 'Still to book', todo == null ? '—' : todo, 'Click to see who is behind', null, 'pba')}
      </div>)
  })()
  const charts = full && (
    <>
    <div className="hd-ch">
      <div className="hd-card">
        <div className="hd-ct"><span>Target Tracker - Model Wise</span><button type="button" className="hd-link" onClick={() => nav('/targets')}>Targets ↗</button></div><div className="hd-panel" style={{ justifyContent: 'flex-start' }}>
        {!tg ? <div className="hd-none">Targets are monthly - choose Monthly, Quarterly or Yearly.</div>
          : !tg.models.length ? <div className="hd-none">No bookings or targets in this period.</div> : (<>
            <ModelRows models={tg.models} achieved={tg.achieved} total={tg.target_total} nav={nav} go={go} />
            {noTarget && <div className="muted-note" style={{ textAlign: 'center' }}>No targets are set for this period. <button type="button" className="hd-link" onClick={() => nav('/targets')}>Set targets ↗</button></div>}
          </>)}
        </div>
      </div>
      <div className="hd-card">
        <div className="hd-ct">Total Sales of Vehicles</div>
        {!tg ? <div className="hd-panel"><div className="hd-none">Choose Monthly, Quarterly or Yearly.</div></div> : (<>
          <div className="hd-pills">
            <span className="hd-ck" onClick={() => go('booked')} style={{ background: '#D1FAE5', color: '#065F46' }}>Achieved {tg.achieved}</span>
            <span style={{ background: '#DBEAFE', color: '#1E3A8A' }}>To be achieved {tg.to_achieve == null ? '—' : tg.to_achieve}</span>
            <span className="hd-ck" onClick={() => go('cancelled')} style={{ background: '#FEE2E2', color: '#991B1B' }}>Cancelled {tg.cancelled}</span>
          </div>
          <div className="hd-panel">
            {sliceTotal > 0 ? (
              <div className="hd-fill">
                <div className="in"><ResponsiveContainer width="100%" height="100%">
                  <PieChart><Pie data={slices.map(([name, value]) => ({ name, value }))} dataKey="value" innerRadius="58%" outerRadius="86%" paddingAngle={1} stroke="none" style={{ cursor: 'pointer' }} onClick={(s) => (s.name === 'Achieved' ? go('booked') : s.name === 'Cancelled' ? go('cancelled') : nav('/targets?tab=pba'))}>
                    {slices.map(([name, , color]) => <Cell key={name} fill={color} />)}</Pie><Tooltip /></PieChart>
                </ResponsiveContainer></div>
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
          <div className="hd-fill"><div className="in"><ResponsiveContainer width="100%" height="100%">
            <LineChart data={yr} margin={{ top: 14, right: 10, left: -18, bottom: 0 }}>
              <CartesianGrid stroke="#eef1f6" vertical={false} />
              <XAxis dataKey="month" tick={{ fontSize: 10.5, fill: '#94a3b8' }} />
              <YAxis tick={{ fontSize: 10.5, fill: '#94a3b8' }} allowDecimals={false} />
              <Tooltip />
              <Legend iconType="plainline" wrapperStyle={{ fontSize: 11 }} />
              <Line type="monotone" dataKey="achieved" name="Achieved" stroke="#059669" strokeWidth={2.5} dot={{ r: 3 }} connectNulls={false} />
              {hasYrTarget && <Line type="monotone" dataKey="target" name="Target" stroke="#2563EB" strokeWidth={2.5} strokeDasharray="6 5" dot={false} />}
            </LineChart>
          </ResponsiveContainer></div></div>) : <div className="hd-none">No data yet.</div>}
        </div>
      </div>
    </div>
    </>)

  // ---- test ride analysis (Owner, GM and Admin) ----
  const TR = C.test_rides
  const trSlices = TR ? [['Completed', TR.completed, '#059669'], ['Booked', TR.booked, '#2563EB'], ['Rescheduled', TR.rescheduled, '#F59E0B'], ['Cancelled', TR.cancelled, '#ef4444']] : []
  const pc = (v) => (v == null ? '—' : v + '%')
  const testRides = TR && (
    <div className="hd-tr">
      <div className="hd-card">
        <div className="hd-ct"><span>Test Ride Analysis<small style={{ marginLeft: 6, fontWeight: 400, color: '#94a3b8' }}>· {TR.total} in this period</small></span>
          <button type="button" className="hd-link" onClick={() => nav('/lead-reports')}>CRE reports ↗</button></div>
        <div className="rt">
          {[[pc(TR.ride_rate), 'Enquiry → test ride', `${n0(TR.riders)} of ${n0(TR.enquiries)} enquiries`, '#E0F2FE', '#075985', 'tr_riders'],
            [pc(TR.completion_rate), 'Rides completed', `${n0(TR.completed)} of ${n0(TR.total - TR.cancelled)} not cancelled`, '#D1FAE5', '#065F46', 'tr_completed'],
            [pc(TR.conversion_rate), 'Test ride → booking', `${n0(TR.booked_after_ride)} of ${n0(TR.done_customers)} riders`, '#EDE9FE', '#4C1D95', 'tr_converted']].map(([v, l, sub, bg, fg, mt]) => (
            <div key={l} className="hd-ck" title="Click to see the customers" onClick={() => go(mt)} style={{ background: bg, color: fg }}><b>{v}</b><span>{l}</span><small>{sub}</small></div>))}
        </div>
        <div className="hd-panel">
          {TR.total > 0 ? (<>
            <div className="hd-fill"><div className="in"><ResponsiveContainer width="100%" height="100%">
              <PieChart><Pie data={trSlices.map(([name, value]) => ({ name, value }))} dataKey="value" innerRadius="58%" outerRadius="86%" paddingAngle={1} stroke="none" style={{ cursor: 'pointer' }} onClick={(s) => go('tr_' + s.name.toLowerCase())}>
                {trSlices.map(([name, , color]) => <Cell key={name} fill={color} />)}</Pie><Tooltip /></PieChart>
            </ResponsiveContainer></div>
              <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
                <b style={{ fontSize: 22, color: '#0f172a' }}>{TR.total}</b><span className="muted-note">Test rides</span></div></div>
            <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap', fontSize: 11.5, color: '#475569', marginTop: 4 }}>
              {trSlices.map(([name, v, color]) => <span key={name} className="hd-ck" onClick={() => go('tr_' + name.toLowerCase())}><i style={{ display: 'inline-block', width: 9, height: 9, borderRadius: '50%', background: color, marginRight: 5 }} />{name} ({v})</span>)}</div>
          </>) : <div className="hd-none">No test rides in this period.</div>}
        </div>
      </div>
      <div className="hd-card">
        <div className="hd-ct"><span>Test Rides by Model<small style={{ marginLeft: 6, fontWeight: 400, color: '#94a3b8' }}>· top {TR.by_model.length || 0}</small></span></div>
        <div className="hd-panel">
          {TR.by_model.length ? (
            <div className="hd-fill" style={{ minHeight: 260 }}><div className="in"><ResponsiveContainer width="100%" height="100%">
              <BarChart data={TR.by_model} layout="vertical" margin={{ top: 4, right: 14, left: 4, bottom: 0 }}>
                <CartesianGrid stroke="#eef1f6" horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 10.5, fill: '#94a3b8' }} />
                <YAxis type="category" dataKey="model" width={96} tick={{ fontSize: 11, fill: '#475569' }} interval={0} />
                <Tooltip cursor={{ fill: 'rgba(148,163,184,.12)' }} />
                <Legend iconType="circle" wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="completed" style={{ cursor: 'pointer' }} onClick={(b) => go('tr_completed', b.model || (b.payload && b.payload.model))} name="Completed" stackId="a" fill="#059669" />
                <Bar dataKey="booked" style={{ cursor: 'pointer' }} onClick={(b) => go('tr_booked', b.model || (b.payload && b.payload.model))} name="Booked" stackId="a" fill="#2563EB" />
                <Bar dataKey="rescheduled" style={{ cursor: 'pointer' }} onClick={(b) => go('tr_rescheduled', b.model || (b.payload && b.payload.model))} name="Rescheduled" stackId="a" fill="#F59E0B" />
                <Bar dataKey="cancelled" style={{ cursor: 'pointer' }} onClick={(b) => go('tr_cancelled', b.model || (b.payload && b.payload.model))} name="Cancelled" stackId="a" fill="#ef4444" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer></div></div>) : <div className="hd-none">No test rides in this period.</div>}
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
    add('accounts', AC && <Card nav={nav} title="Accounts" big={lakh(AC.collected)} sub="Collected in this period" to="/accounts" go={go} drill="acc_dues" subDrill="acc_collected"
      rows={[['Outstanding', lakh(AC.outstanding)], ['Bookings with dues', n0(AC.with_dues)]]} />)
  }
  if (full) add('kpi', KP && <Card nav={nav} title="KPI view" big={KP.booked_pct == null ? '—' : KP.booked_pct + '%'} sub="Of enquiries got booked" to="/owner/kpi" go={go} drill="enquiries"
    rows={[['Enquiries', n0(KP.enquiries)], ['Booked', n0(KP.booked)], ['Delivered', n0(KP.delivered)]]} />)
  add('insurance', IN && <Card nav={nav} title="Insurance" big={`${n0(IN.pending)} pending`} sub={`${n0(IN.completed)} completed in this period`} to="/insurance" go={go} drill="ins_pending" subDrill="ins_done"
    rows={[['Waiting longest', dur(IN.longest_hours)], ['Policies expiring in 30 days', n0(IN.expiring)]]} />)
  add('rto', RT && <Card nav={nav} title="RTO" big={`${n0(RT.pending)} pending`} sub={`${n0(RT.registered)} registered in this period`} to="/gm/rto" go={go} drill="rto_pending" subDrill="rto_done"
    rows={[['Waiting longest', dur(RT.longest_hours)]]} />)
  add('atw', AT && <Card nav={nav} title="ATW" big={`${n0(AT.pending)} request${AT.pending === 1 ? '' : 's'}`} sub={`${n0(AT.approved)} approved in this period`} to="/gm/atw" go={go} drill="atw_pending" subDrill="atw_approved"
    rows={[['Waiting for the Owner', n0(AT.pending)]]} />)
  add('pba', (PB || CR) && <Card nav={nav} title="Lead Reports" big={PB && PB.conversion_pct != null ? PB.conversion_pct + '%' : '—'} sub="Enquiry to booking" to="/lead-reports"
    rows={[['Top PBA', PB && PB.top_name ? `${PB.top_name} (${PB.top_bookings})` : '—'], ['Test rides completed', n0(CR && CR.test_rides_done)], ['Delivered, final review due', n0(CR && CR.reviews_due)]]} />)
  add('cre', null)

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

      {full && tgTiles}
      {tracker}
      {drillPanel}
      {charts}
      {full && <FollowupRatio params={params} />}
      {testRides}
      {approvals}
      <div className="hd-grid">{cards}</div>
      {adminCards}
      {qv && <div className="lr"><style>{LR_CSS}</style><LeadModal id={qv} onClose={() => setQv(null)} /></div>}
      {dm && <DrillModal drill={dm} params={params} onClose={() => setDm(null)} />}
      </div>
    </Layout>)
}
