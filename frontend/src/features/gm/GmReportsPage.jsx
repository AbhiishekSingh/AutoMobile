// GM — PBA Reports / CRE Reports. Every heading of the GM requirement is a section with real numbers
// (summary tables) or the customer list behind it. Whole report or one heading -> Excel / PDF.
import { alertDialog } from '../../components/Dialog'
import { Fragment, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../../lib/api'
import Layout from '../../components/Layout'
import { Empty, Loading } from '../../components/ui'

const iso = (d) => d.toISOString().slice(0, 10)
const today = new Date()
const PRESETS = {
  today: () => [iso(today), iso(today)],
  week: () => { const d = new Date(today); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return [iso(d), iso(today)] },
  month: () => [iso(new Date(today.getFullYear(), today.getMonth(), 2)).slice(0, 8) + '01', iso(today)],
  year: () => [`${today.getFullYear()}-01-01`, iso(today)],
}
const Sel = ({ value, onChange, children, w = 160 }) => <select className="input" style={{ maxWidth: w }} value={value} onChange={(e) => onChange(e.target.value)}>{children}</select>
const EMPTY = { branch_id: '', pba_id: '', cre_id: '', model_id: '', source: '', insurance_status: '', rto_status: '', delivery_status: '', opportunity_status_id: '', disposition_id: '' }
const SRC = [['', 'All sources'], ['WALKIN', 'Walkin'], ['CSV', 'LeadSquare']]

export default function GmReportsPage({ kind }) {
  const isPba = kind === 'pba'
  const [period, setPeriod] = useState('month')
  const [range, setRange] = useState(PRESETS.month())
  const [f, setF] = useState({ branch_id: '', pba_id: '', cre_id: '', model_id: '', source: '', insurance_status: '', rto_status: '', delivery_status: '', opportunity_status_id: '', disposition_id: '' })
  const [data, setData] = useState(null)
  const [sel, setSel] = useState('')
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState('')
  const params = useMemo(() => ({ date_from: range[0], date_to: range[1], ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)) }), [range, f])

  useEffect(() => {
    setData(null)
    api.get(`/gm/reports/${kind}`, { params }).then((r) => { setData(r.data); setSel((s) => (r.data.sections.some((x) => x.key === s) ? s : '')) }).catch(() => setData(false))
  }, [kind, params])
  useEffect(() => { setSel(''); setQ('') }, [kind])

  const section = data?.sections?.find((s) => s.key === sel)
  const rows = useMemo(() => {
    if (!section) return []
    const t = q.trim().toLowerCase()
    return t ? section.rows.filter((r) => Object.values(r).some((v) => String(v ?? '').toLowerCase().includes(t))) : section.rows
  }, [section, q])

  async function download(fmt, key) {
    setBusy(fmt + (key || 'all'))
    try {
      const r = await api.get(`/gm/reports/${kind}/export`, { params: { ...params, fmt, ...(key ? { section: key } : {}) }, responseType: 'blob' })
      const a = document.createElement('a'); a.href = URL.createObjectURL(r.data)
      a.download = `gm-${kind}-report${key ? '-' + key : ''}-${range[0]}-${range[1]}.${fmt}`; a.click()
    } catch { alertDialog({ title: 'Download failed', message: 'Could not download the report. Please try again.', tone: 'danger' }) } finally { setBusy('') }
  }
  const set = (k) => (v) => setF({ ...f, [k]: v })
  const moreCount = ['model_id', 'insurance_status', 'rto_status', 'delivery_status', 'opportunity_status_id', 'disposition_id', 'source'].filter((k) => f[k]).length
  const o = data?.options || {}
  const cell = (c, r) => {
    const v = r[c.key]
    if (v === null || v === undefined || v === '') return c.num ? '—' : '—'
    if (c.num && typeof v === 'number') return (/(pct|%)/i.test(c.key + c.label) ? `${v}%` : v.toLocaleString('en-IN'))
    return String(v)
  }

  return (
    <Layout title={isPba ? 'PBA Reports' : 'CRE Reports'} sub={isPba ? 'All PBAs — numbers and customer lists for every report heading' : 'All CREs — numbers and customer lists for every report heading'}>
      <div className="card no-print" style={{ marginBottom: 14, overflow: 'visible' }}><div className="card-pad" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <style>{'.gm-pop > summary::-webkit-details-marker{display:none}'}</style>
        <Sel w={130} value={period} onChange={(v) => { setPeriod(v); if (v !== 'custom') setRange(PRESETS[v]()) }}>
          <option value="today">Today</option><option value="week">This week</option><option value="month">This month</option><option value="year">This year</option><option value="custom">Custom dates</option></Sel>
        {period === 'custom' && <>
          <input className="input" type="date" style={{ maxWidth: 145 }} value={range[0]} max={range[1]} onChange={(e) => e.target.value && setRange([e.target.value, range[1]])} />
          <span>to</span>
          <input className="input" type="date" style={{ maxWidth: 145 }} value={range[1]} min={range[0]} onChange={(e) => e.target.value && setRange([range[0], e.target.value])} /></>}
        {period !== 'custom' && <span className="muted-note" style={{ whiteSpace: 'nowrap' }}>{range[0].split('-').reverse().join('-')} to {range[1].split('-').reverse().join('-')}</span>}
        <Sel w={150} value={f.branch_id} onChange={set('branch_id')}><option value="">All branches</option>{o.branches?.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Sel>
        {isPba
          ? <Sel w={150} value={f.pba_id} onChange={set('pba_id')}><option value="">All PBAs</option>{o.pbas?.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Sel>
          : <Sel w={150} value={f.cre_id} onChange={set('cre_id')}><option value="">All CREs</option>{o.cres?.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Sel>}

        <details className="gm-pop" style={{ position: 'relative' }}>
          <summary className="btn btn-outline btn-sm" style={{ listStyle: 'none', cursor: 'pointer', whiteSpace: 'nowrap' }}>More filters{moreCount ? ` (${moreCount})` : ''} ▾</summary>
          <div style={{ position: 'absolute', zIndex: 30, top: '110%', left: 0, width: 280, background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, boxShadow: '0 8px 24px rgba(0,0,0,.12)', padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {isPba ? <>
              <Sel w="100%" value={f.model_id} onChange={set('model_id')}><option value="">All models</option>{o.models?.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Sel>
              <Sel w="100%" value={f.insurance_status} onChange={set('insurance_status')}><option value="">Insurance: any</option><option value="PENDING">Pending</option><option value="IN_PROGRESS">In progress</option><option value="COMPLETED">Completed</option></Sel>
              <Sel w="100%" value={f.rto_status} onChange={set('rto_status')}><option value="">RTO: any</option><option value="PENDING">Pending</option><option value="IN_PROCESS">In process</option><option value="REGISTERED">Registered</option></Sel>
              <Sel w="100%" value={f.delivery_status} onChange={set('delivery_status')}><option value="">Delivery: any</option><option value="PENDING">Pending</option><option value="DELIVERED">Delivered</option></Sel>
            </> : <>
              <Sel w="100%" value={f.opportunity_status_id} onChange={set('opportunity_status_id')}><option value="">All opportunity status</option>{o.opportunity?.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Sel>
              <Sel w="100%" value={f.disposition_id} onChange={set('disposition_id')}><option value="">All dispositions</option>{o.dispositions?.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Sel>
            </>}
            <Sel w="100%" value={f.source} onChange={set('source')}>{SRC.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Sel>
          </div>
        </details>
        {(moreCount > 0 || f.branch_id || f.pba_id || f.cre_id) && <button className="btn btn-sm" style={{ whiteSpace: 'nowrap' }} onClick={() => setF(EMPTY)}>Reset</button>}
        <span style={{ flex: 1 }} />
        <details className="gm-pop" style={{ position: 'relative' }}>
          <summary className="btn btn-primary btn-sm" style={{ listStyle: 'none', cursor: 'pointer', whiteSpace: 'nowrap' }}>Download all ▾</summary>
          <div style={{ position: 'absolute', zIndex: 30, top: '110%', right: 0, width: 190, background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, boxShadow: '0 8px 24px rgba(0,0,0,.12)', padding: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <button className="btn btn-outline btn-sm" disabled={!!busy || !data} onClick={() => download('xlsx')}>{busy === 'xlsxall' ? 'Preparing…' : 'Excel (all headings)'}</button>
            <button className="btn btn-outline btn-sm" disabled={!!busy || !data} onClick={() => download('pdf')}>{busy === 'pdfall' ? 'Preparing…' : 'PDF (all headings)'}</button>
          </div>
        </details>
      </div></div>

      {data === null ? <Loading /> : data === false ? <div className="hint">Could not load the report.</div> : (<>
        {!section && <Home data={data} kind={kind} onPick={(k) => { setSel(k); setQ('') }} />}
        {section && <div className="no-print" style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 12, flexWrap: 'wrap' }}>
          <button className="btn btn-outline btn-sm" onClick={() => { setSel(''); setQ('') }}>← All headings</button>
          <select className="input" style={{ maxWidth: 320 }} value={sel} onChange={(e) => { setSel(e.target.value); setQ('') }}>
            {GROUPS[kind].map(([g, keys]) => <optgroup key={g} label={g}>{keys.map((k) => { const x = data.sections.find((y) => y.key === k); return x ? <option key={k} value={k}>{x.title}</option> : null })}</optgroup>)}
          </select></div>}
        {section && <Section key={section.key} section={section} rows={rows} q={q} setQ={setQ} cell={cell} busy={busy} download={download} params={params} kind={kind} />}
      </>)}
    </Layout>
  )
}

const isPct = (c) => /(pct|%)/i.test(c.key + c.label)
const show = (c, v) => (v === null || v === undefined || v === '' ? '—' : typeof v === 'number' ? (isPct(c) ? `${v}%` : v.toLocaleString('en-IN')) : String(v))

// A summary heading: totals on top, a clean table, and every number (that has customers behind it) opens the customer list below.
function Section({ section, rows, q, setQ, cell, busy, download, params, kind }) {
  const summary = section.kind === 'summary'
  const dr = section.drill
  const vcols = section.view ? section.columns.filter((c) => section.view.includes(c.key)) : section.columns
  const nums = section.columns.filter((c) => c.num)
  const total = section.rows.find((r) => r.name === 'TOTAL')
  const tiles = (dr ? nums.filter((c) => dr.cols.includes(c.key)) : nums.filter((c) => !isPct(c))).slice(0, 6)
  const [pick, setPick] = useState(null)       // { title, scope, ident, metric }
  const [list, setList] = useState(null)
  const [lq, setLq] = useState('')
  const [metric, setMetric] = useState(dr?.cols[0])
  useEffect(() => { setPick(null); setList(null) }, [section.key, params])
  useEffect(() => {
    if (!pick) return
    setList(null); setLq('')
    api.get(`/gm/reports/${kind}/drill`, { params: { ...params, scope: dr.scope, ident: pick.ident, metric: pick.metric } }).then((r) => setList(r.data)).catch(() => setList({ columns: [], rows: [] }))
  }, [pick])   // eslint-disable-line
  const open = (c, r) => setPick({ ident: String(r._id), metric: c.key, title: `${r.name === 'TOTAL' ? 'All' : r[section.columns[0].key]} — ${c.label}` })
  const canOpen = (c, r) => dr && dr.cols.includes(c.key) && Number(r[c.key]) > 0 && r._id !== undefined
  const lv = list?.view ? list.columns.filter((c) => list.view.includes(c.key)) : (list?.columns || [])
  const lrows = (list?.rows || []).filter((r) => !lq.trim() || Object.values(r).some((v) => String(v ?? '').toLowerCase().includes(lq.trim().toLowerCase())))

  const head = (
    <div className="card-header" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
      <h3 style={{ margin: 0 }}>{section.title}</h3>
      <span style={{ flex: 1 }} />
      {!summary && <input className="input" style={{ maxWidth: 200 }} placeholder="Search in this list" value={q} onChange={(e) => setQ(e.target.value)} />}
      <button className="btn btn-outline btn-sm" disabled={!!busy} onClick={() => download('xlsx', section.key)}>{busy === 'xlsx' + section.key ? '…' : 'Excel'}</button>
      <button className="btn btn-outline btn-sm" disabled={!!busy} onClick={() => download('pdf', section.key)}>{busy === 'pdf' + section.key ? '…' : 'PDF'}</button>
    </div>)
  const link = { background: 'none', border: 0, padding: '2px 8px', borderRadius: 6, cursor: 'pointer', color: '#1d4ed8', fontWeight: 700, fontSize: 14, textDecoration: 'underline', textUnderlineOffset: 3 }

  return (
    <div>
      <div className="card" style={{ marginBottom: 14 }}>{head}
        {section.note && <div className="muted-note" style={{ padding: '8px 16px 0' }}>{section.note}</div>}
        {summary && total && tiles.length > 0 && <div className="card-pad" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(130px,1fr))', gap: 10 }}>
          {tiles.map((c) => (<div key={c.key} onClick={() => { if (dr) { setMetric(c.key); if (canOpen(c, total)) open(c, total) } }} style={{ background: '#f1f5f9', borderRadius: 10, padding: '10px 12px', cursor: canOpen(c, total) ? 'pointer' : 'default',
              outline: dr && metric === c.key ? '2px solid #1d4ed8' : 'none' }}>
            <div className="muted-note">{c.label}</div><div style={{ fontSize: 26, fontWeight: 700, color: '#0f2a5c' }}>{show(c, total[c.key])}</div></div>))}
        </div>}
        {summary && dr && (<div className="card-pad" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          {rows.filter((r) => r.name !== 'TOTAL').map((r, i) => { const on = pick && pick.ident === String(r._id)
            return (<button key={i} onClick={() => open(nums.find((c) => c.key === metric) || nums[0], r)}
              style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '9px 16px', borderRadius: 24, cursor: 'pointer', fontWeight: 600, fontSize: 14,
                       border: '1px solid ' + (on ? '#1d4ed8' : '#d6dde8'), background: on ? '#e8eefc' : '#fff', color: '#0f172a' }}>
              {r[section.columns[0].key]}
              <span style={{ background: '#0f2a5c', color: '#fff', borderRadius: 12, padding: '1px 9px', fontSize: 12 }}>{r[metric] ?? 0}</span></button>) })}
          {!rows.filter((r) => r.name !== 'TOTAL').length && <span className="muted-note">Nothing in this range.</span>}
        </div>)}
        {(!summary || !dr) && (
        <div className="table-wrap"><table className="data-table">
          <thead><tr>{vcols.map((c) => <th key={c.key} style={c.num ? { textAlign: 'right' } : undefined}>{c.label}</th>)}<th /></tr></thead>
          <tbody>{rows.map((r, i) => { const key = 'm' + i; return (
            <Fragment key={i}><tr style={r.name === 'TOTAL' ? { fontWeight: 700, background: '#f1f5f9' } : undefined}>
              {vcols.map((c, j) => <td key={c.key} className={j === 0 ? 'cell-primary' : undefined} style={c.num ? { textAlign: 'right' } : undefined}>
                {summary && canOpen(c, r) ? <button style={link} title="Show these customers" onClick={() => open(c, r)}>{show(c, r[c.key])}</button> : cell(c, r)}</td>)}
              <td style={{ whiteSpace: 'nowrap' }}>{section.kind === 'customers' && r.lead_id && <Link className="btn btn-outline btn-sm" to={`/handoff/${r.lead_id}`}>Open</Link>}</td>
            </tr>
            </Fragment>) })}</tbody></table>
          {!rows.length && <Empty>Nothing in this range.</Empty>}</div>
        )}
        {dr && !pick && <div className="muted-note" style={{ padding: '4px 16px 12px' }}>Click a name to see that person's customers. Click a box above to switch what is counted.</div>}
      </div>

      {pick && <div className="card" style={{ borderTop: '3px solid #1d4ed8' }}>
        <div className="card-header" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <h3 style={{ margin: 0 }}>{pick.title} <span className="muted-note">({list ? list.rows.length : '…'} customers)</span></h3><span style={{ flex: 1 }} />
          <input className="input" style={{ maxWidth: 200 }} placeholder="Search customers" value={lq} onChange={(e) => setLq(e.target.value)} />
          <button className="btn btn-outline btn-sm" onClick={() => setPick(null)}>Close</button></div>
        {list === null ? <Loading /> : (<div className="table-wrap"><table className="data-table">
          <thead><tr>{lv.map((c) => <th key={c.key} style={c.num ? { textAlign: 'right' } : undefined}>{c.label}</th>)}<th /></tr></thead>
          <tbody>{lrows.map((r, i) => { const key = 'd' + i; return (<Fragment key={i}><tr>{lv.map((c, j) => <td key={c.key} className={j === 0 ? 'cell-primary' : undefined} style={c.num ? { textAlign: 'right' } : undefined}>{show(c, r[c.key])}</td>)}
            <td style={{ whiteSpace: 'nowrap' }}><Link className="btn btn-outline btn-sm" to={`/handoff/${r.lead_id}`}>Open</Link></td></tr></Fragment>) })}</tbody></table>
          {!lrows.length && <Empty>No customers.</Empty>}</div>)}
      </div>}
    </div>)
}

// ---------- Home: every heading as a tile (grouped), each with its main number ----------
const GROUPS = {
  pba: [['Leads & performance', ['pba_leads', 'branch', 'target', 'model_wise']],
        ['Bookings & deliveries', ['open_bookings', 'booked', 'invoiced', 'delivered', 'payment', 'cancelled', 'customer_status', 'pending_delivery']],
        ['Insurance & RTO', ['ins_pending', 'ins_done', 'rto_pending', 'rto_done']],
        ['Test rides & quotations', ['tr_sched', 'tr_done', 'quotations']],
        ['Follow-ups', ['followups']]],
  cre: [['Leads & conversion', ['cre_leads', 'conversion', 'contacted', 'tracking']],
        ['Calls & follow-ups', ['followup_report', 'calls', 'pending', 'overdue', 'remarks']],
        ['Test ride follow-up', ['tr_sched', 'tr_done']],
        ['Outcome & feedback', ['closed', 'lost', 'future', 'feedback']]],
}
const BAD = new Set(['ins_pending', 'rto_pending', 'overdue', 'pending_delivery', 'cancelled', 'lost'])   // red when there is something
const GOOD = new Set(['delivered', 'ins_done', 'rto_done', 'booked', 'invoiced'])
const money = (n) => `Rs ${Math.round(n).toLocaleString('en-IN')}`

function tileOf(s, kind) {
  const tot = s.rows.find((r) => r.name === 'TOTAL')
  const items = s.rows.filter((r) => r.name !== 'TOTAL')
  const sum = (k) => items.reduce((a, r) => a + (Number(r[k]) || 0), 0)
  const n = s.rows.length
  switch (s.key) {
    case 'pba_leads': return { v: tot?.leads ?? 0, l: 'total leads', sub: `${tot?.booked ?? 0} booked · ${tot?.conversion_pct ?? 0}% conversion` }
    case 'branch': return { v: items.length, l: 'branches', sub: `${tot?.leads ?? 0} leads · ${tot?.booked ?? 0} booked` }
    case 'target': return { v: `${tot?.achieved ?? 0} / ${tot?.target ?? 0}`, l: 'booked vs target', pct: tot?.pct, sub: tot?.target ? `${tot.pct}% achieved` : 'No target set' }
    case 'model_wise': return { v: items.length, l: 'models', sub: items[0] ? `Top: ${items[0].name} (${items[0].booked})` : 'No enquiries' }
    case 'payment': return { v: money(sum('outstanding')), l: 'outstanding', sub: `${money(sum('paid'))} received · ${n} customers`, tone: sum('outstanding') > 0 ? 'warn' : 'ok' }
    case 'followups': { const sc = sum('scheduled'), ov = sum('overdue'); const pct = sc ? Math.round((sc - ov) * 100 / sc) : 100
      return { v: `${pct}%`, l: 'compliance', pct, sub: `${ov} overdue of ${sc} scheduled`, tone: pct >= 75 ? 'ok' : pct >= 40 ? 'warn' : 'bad' } }
    case 'cre_leads': return { v: tot?.total ?? 0, l: 'total leads', sub: `${tot?.booked ?? 0} booked · ${tot?.contacted ?? 0} contacted` }
    case 'conversion': return { v: `${tot?.conversion_pct ?? 0}%`, l: 'lead conversion', pct: tot?.conversion_pct, sub: `${tot?.booked ?? 0} booked of ${tot?.total ?? 0}` }
    case 'contacted': return { v: `${tot?.contacted_pct ?? 0}%`, l: 'contacted', pct: tot?.contacted_pct, sub: `${tot?.not_contacted ?? 0} not contacted yet`, tone: (tot?.not_contacted ?? 0) > 0 ? 'warn' : 'ok' }
    case 'tracking': return { v: n, l: 'statuses tracked', sub: 'Opportunity status & disposition' }
    case 'followup_report': return { v: tot?.pending ?? 0, l: 'follow-ups pending', sub: `${tot?.overdue ?? 0} overdue · ${tot?.followup_completion_pct ?? 0}% completed`, tone: (tot?.overdue ?? 0) > 0 ? 'warn' : 'ok' }
    case 'calls': return { v: tot?.calls ?? 0, l: 'calls made', sub: `${tot?.calls_connected ?? 0} connected` }
    default: { const c = s.count
      return { v: c, l: s.kind === 'customers' ? 'customers' : 'rows', sub: s.note || '', tone: BAD.has(s.key) ? (c > 0 ? 'bad' : 'ok') : GOOD.has(s.key) ? 'good' : 'plain' } }
  }
}
const PENDING = new Set(['open_bookings', 'payment', 'pending', 'followup_report'])   // orange when there is something
const LEVEL = { red: { bg: '#e5484d', fg: '#fff' }, orange: { bg: '#f08c00', fg: '#fff' }, green: { bg: '#1f9d55', fg: '#fff' }, grey: { bg: '#eef1f6', fg: '#64748b' } }
const AVA = ['#fde68a', '#bfdbfe', '#fbcfe8', '#bbf7d0', '#fed7aa']
const initials = (n) => String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase()
const isEmpty = (v) => v === 0 || v === '0' || v === '0 / 0' || v === 'Rs 0' || v === '0%'

function Home({ data, kind, onPick }) {
  const [q, setQ] = useState('')
  const [flt, setFlt] = useState('all')
  const items = []
  GROUPS[kind].forEach(([g, keys], gi) => keys.forEach((k) => {
    const s = data.sections.find((x) => x.key === k); if (!s) return
    const t = tileOf(s, kind)
    const empty = isEmpty(t.v)
    const names = s.rows.filter((r) => r.name !== 'TOTAL').map((r) => r.customer || r.name || r.cre).filter(Boolean)
    const red = !empty && (t.tone === 'bad' || (BAD.has(k) && s.count > 0) || (t.pct != null && t.pct < 40 && t.tone !== 'ok'))
    const orange = !red && !empty && (t.tone === 'warn' || PENDING.has(k))
    const level = empty ? 'grey' : red ? 'red' : orange ? 'orange' : 'green'
    items.push({ k, s, t, g, gi, level, empty, bad: red, pending: orange, done: GOOD.has(k) && !empty, people: [...new Set(names)].slice(0, 3) })
  }))
  const counts = { all: items.length, bad: items.filter((i) => i.bad).length, pending: items.filter((i) => i.pending).length, done: items.filter((i) => i.done).length }
  const shown = items.filter((i) => (flt === 'all' || (flt === 'bad' && i.bad) || (flt === 'pending' && i.pending) || (flt === 'done' && i.done))
    && (!q.trim() || (i.s.title + ' ' + i.g).toLowerCase().includes(q.trim().toLowerCase())))
  const chip = (k, l) => (<button key={k} onClick={() => setFlt(k)} style={{ padding: '7px 16px', borderRadius: 20, cursor: 'pointer', fontSize: 13, fontWeight: 600, border: '1px solid ' + (flt === k ? '#0f2a5c' : '#d6dde8'),
    background: flt === k ? '#0f2a5c' : '#fff', color: flt === k ? '#fff' : '#334155' }}>{l} ({counts[k]})</button>)
  return (
    <div>
      <div className="no-print" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
        <input className="input" style={{ flex: '1 1 260px', maxWidth: 420, borderRadius: 20 }} placeholder="🔍  Find a report heading…" value={q} onChange={(e) => setQ(e.target.value)} />
        {chip('all', 'All')}{chip('bad', 'Needs attention')}{chip('pending', 'Pending')}{chip('done', 'Completed')}
        <span style={{ display: 'flex', gap: 12, fontSize: 12, color: '#475569', marginLeft: 6 }}>
          {[['#e5484d', 'Critical'], ['#f08c00', 'Pending / watch'], ['#1f9d55', 'On track'], ['#cbd5e1', 'Nothing']].map(([c, l]) => <span key={l} style={{ display: 'flex', alignItems: 'center', gap: 5 }}><i style={{ width: 11, height: 11, borderRadius: 3, background: c, display: 'inline-block' }} />{l}</span>)}</span>
      </div>
      {GROUPS[kind].map(([gname]) => { const inG = shown.filter((i) => i.g === gname); if (!inG.length) return null
        return (<div key={gname} style={{ marginBottom: 22 }}>
        <div style={{ fontWeight: 700, color: '#475569', fontSize: 13, textTransform: 'uppercase', letterSpacing: .5, margin: '0 0 10px 4px', display: 'flex', alignItems: 'center', gap: 8 }}>
          {gname}<span style={{ flex: 1, height: 1, background: '#dbe2ec' }} /></div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(230px,1fr))', gap: 14 }}>
        {inG.map(({ k, s, t, g, level, bad, empty, people }) => {
          const c = LEVEL[level]
          return (
            <div key={k} onClick={() => onPick(k)} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onPick(k)}
              style={{ background: c.bg, color: c.fg, border: c.line ? `1px solid ${c.line}` : 'none', borderRadius: 26, padding: '16px 18px', minHeight: 158, cursor: 'pointer', position: 'relative',
                       display: 'flex', flexDirection: 'column', justifyContent: 'space-between', boxShadow: empty ? 'none' : '0 4px 14px rgba(15,23,42,.10)', transition: 'transform .12s' }}
              onMouseEnter={(e) => { e.currentTarget.style.transform = 'translateY(-3px)' }} onMouseLeave={(e) => { e.currentTarget.style.transform = 'none' }}>
              <div>
                <div style={{ fontSize: 12, opacity: .75 }}>{g}</div>
                <div style={{ fontSize: 15, fontWeight: 600, marginTop: 4, paddingRight: 44, lineHeight: 1.25 }}>{s.title}</div>
              </div>
              <span style={{ position: 'absolute', top: 14, right: 14, width: 40, height: 40, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16,
                             background: bad || !empty ? 'rgba(255,255,255,.22)' : 'rgba(0,0,0,.06)', border: '1px solid rgba(255,255,255,.35)' }}>↗</span>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 8 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 28, fontWeight: 700, lineHeight: 1.1 }}>{t.v} <span style={{ fontSize: 12, fontWeight: 500, opacity: .8 }}>{t.l}</span></div>
                  {t.pct != null && <div style={{ background: 'rgba(255,255,255,.3)', borderRadius: 4, height: 5, margin: '5px 0 2px', width: 110 }}><div style={{ width: `${Math.min(100, Math.max(3, t.pct))}%`, background: c.fg, height: 5, borderRadius: 4 }} /></div>}
                  <div style={{ fontSize: 11.5, opacity: .8, marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 150 }}>{t.sub}</div>
                </div>
                <div style={{ display: 'flex' }}>{people.map((n, i) => (<span key={n} title={n} style={{ width: 30, height: 30, borderRadius: '50%', background: AVA[i % AVA.length], color: '#334155', fontSize: 11, fontWeight: 700,
                  display: 'flex', alignItems: 'center', justifyContent: 'center', border: '2px solid #fff', marginLeft: i ? -10 : 0 }}>{initials(n)}</span>))}</div>
              </div>
            </div>)
        })}
      </div></div>) })}
      {!shown.length && <div className="card"><Empty>No heading matches.</Empty></div>}
    </div>)
}
