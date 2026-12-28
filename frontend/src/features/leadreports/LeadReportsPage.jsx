// Lead reports: ONE report for PBA and CRE (they work the same lead).
// Landing (cards, each with PBA / CRE chips) -> section page (table by PBA / CRE / PBA + CRE / Branch / Model) -> customer list -> one lead's timeline.
import { Fragment, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Layout from '../../components/Layout'
import { Loading } from '../../components/ui'
import api from '../../lib/api'
import { useAuth } from '../../lib/auth'

const istNow = () => new Date(Date.now() + 330 * 60 * 1000)
const thisMonth = () => istNow().toISOString().slice(0, 7)
const shiftMonth = (m, n) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo - 1 + n, 1)).toISOString().slice(0, 7) }
const monthRange = (m) => { const [y, mo] = m.split('-').map(Number); const last = new Date(Date.UTC(y, mo, 0)).getUTCDate(); return { date_from: `${m}-01`, date_to: `${m}-${String(last).padStart(2, '0')}` } }
const monthLabel = (m) => new Date(m + '-01T00:00:00Z').toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const TONES = { indigo: ['#E0E7FF', '#3730A3'], green: ['#DCFCE7', '#166534'], red: ['#FEE2E2', '#991B1B'], amber: ['#FEF3C7', '#92400E'], violet: ['#EDE9FE', '#4C1D95'], blue: ['#DBEAFE', '#1E40AF'] }
const VIEWS = [['pba', 'PBA'], ['cre', 'CRE'], ['pba_cre', 'PBA + CRE'], ['branch', 'Branch'], ['model', 'Model']]
const fmtDT = (s) => (s ? new Date(s).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true }) : '')
const fmtD = (s) => (s ? new Date(s).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : '—')

const CSS = `
.lr{--ink:#0f172a;--mut:#64748b}
.lr-sub{color:var(--mut);font-size:13.5px;margin:2px 0 14px}
.lr-bar{display:flex;align-items:center;gap:10px;margin-bottom:14px;flex-wrap:wrap}
.lr-nav{display:flex;align-items:center;gap:6px;background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:4px 6px;font-weight:600;white-space:nowrap}
.lr-nav button{border:0;background:none;font-size:18px;cursor:pointer;padding:2px 8px;color:#475569}
.lr-sel{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:9px 12px;font-weight:600;font-family:inherit;font-size:13.5px;max-width:170px}
.lr-btn{border:1px solid #e2e8f0;background:#fff;border-radius:12px;padding:9px 14px;font-size:13.5px;font-weight:600;color:var(--ink);cursor:pointer;font-family:inherit;white-space:nowrap}
.lr-btn:hover{background:#f8fafc}.lr-btn:disabled{opacity:.5;cursor:default}
.lr-seg{display:inline-flex;background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:3px;flex-wrap:wrap}
.lr-seg button{border:0;background:none;padding:8px 15px;border-radius:11px;font-weight:600;font-size:13.5px;color:#334155;cursor:pointer;font-family:inherit}.lr-seg button.on{background:#2563eb;color:#fff}
.lr-grp{font-size:12px;font-weight:700;color:#64748b;text-transform:uppercase;letter-spacing:.05em;margin:16px 0 8px}
.lr-cards{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.lr-c{border-radius:18px;padding:14px 16px;text-align:left;border:2px solid transparent;cursor:pointer;font-family:inherit;min-width:0;transition:transform .12s,box-shadow .12s}
.lr-c:hover{transform:translateY(-2px);box-shadow:0 10px 24px rgba(15,23,42,.1)}.lr-c.sel{border-color:#2563eb}
.lr-c .l{font-weight:700;font-size:14px}.lr-c .n{font-size:30px;font-weight:700;margin:6px 0 4px;line-height:1}.lr-c small{display:block;font-size:12px;opacity:.85;min-height:15px}
.lr-w{display:flex;gap:6px;margin-top:8px;flex-wrap:wrap}.lr-tag{display:inline-block;border-radius:8px;padding:2px 8px;font-size:11px;font-weight:700;white-space:nowrap}
.lr-tp{background:#DBEAFE;color:#1E40AF}.lr-tc{background:#FCE7F3;color:#9D174D}
.lr-crumb{color:#2563eb;font-weight:600;margin:0 0 12px;font-size:14px}.lr-crumb button{border:0;background:none;color:#2563eb;font-weight:600;cursor:pointer;font-family:inherit;font-size:14px;padding:0}.lr-crumb b{color:var(--ink)}
.lr-minis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:14px}
.lr-card{background:#fff;border-radius:20px;box-shadow:0 8px 28px rgba(15,23,42,.05);margin-bottom:14px;overflow:hidden}
.lr-ch{padding:14px 18px 8px;display:flex;gap:12px;align-items:center;flex-wrap:wrap}.lr-ch>div:first-child{flex:1;min-width:220px}
.lr-h{font-size:16px;font-weight:700;color:var(--ink)}.lr-hs{font-size:12.5px;color:var(--mut);margin-top:1px}
.lr-tw{overflow-x:auto;padding:0 6px 8px}
.lr-t{width:100%;border-collapse:collapse;font-size:13.5px}
.lr-t th{font-size:10.5px;text-transform:uppercase;letter-spacing:.04em;color:#64748b;text-align:right;padding:9px 12px;background:#f1f5fb;white-space:nowrap}
.lr-t th.l,.lr-t td.l{text-align:left}.lr-t th:first-child{border-radius:12px 0 0 12px}.lr-t th:last-child{border-radius:0 12px 12px 0}
.lr-t td{padding:10px 12px;text-align:right;border-bottom:1px solid #f1f5f9;color:var(--ink)}.lr-t td:first-child{font-weight:600;text-align:left}
.lr-t tr.tot td{font-weight:800;background:#f8fafc;border-bottom:0}.lr-t tr.ck{cursor:pointer}.lr-t tr.ck:hover td{background:#f8fbff}
.lr-num{border:0;background:none;font:inherit;font-weight:700;color:#2563eb;cursor:pointer;padding:2px 6px;border-radius:8px}.lr-num:hover{background:#eff6ff}.lr-num.z{color:#94a3b8;font-weight:500;cursor:default}.lr-num.z:hover{background:none}
.lr-in{border:1px solid #e2e8f0;border-radius:12px;padding:9px 12px;font-size:13.5px;font-family:inherit;min-width:180px}
.lr-empty{padding:26px;text-align:center;color:#94a3b8;font-size:13.5px}
.lr-ft{color:var(--mut);font-size:12px;margin:10px 2px}.lr-ft a{color:#2563eb;font-weight:600}
.lr-st{display:inline-block;border-radius:8px;padding:3px 9px;font-size:11.5px;font-weight:700;background:#f1f5f9;color:#475569;white-space:nowrap}
.lr-ov{position:fixed;inset:0;background:rgba(15,23,42,.45);z-index:200;display:flex;align-items:flex-start;justify-content:center;padding:24px 16px;overflow:auto}
.lr-dlg{background:#fff;border-radius:22px;width:min(1040px,100%);box-shadow:0 30px 80px rgba(0,0,0,.3);padding:20px 22px;max-height:calc(100vh - 48px);overflow:auto}
.lr-x{border:1px solid #e2e8f0;background:#fff;border-radius:12px;width:38px;height:38px;cursor:pointer;font-size:16px;flex:none}
.lr-hd{display:flex;justify-content:space-between;gap:12px;align-items:center}
.lr-av{width:50px;height:50px;border-radius:50%;background:#DBEAFE;color:#1E40AF;font-weight:700;display:grid;place-items:center;flex:none}
.lr-3{display:grid;grid-template-columns:1fr 1fr 1.6fr;gap:10px;margin:14px 0}.lr-3>div{border-radius:16px;padding:10px 16px;min-width:0}
.lr-3 .k{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.04em}.lr-3 .v{font-size:17px;font-weight:700;margin-top:2px}.lr-3 small{font-size:12px;opacity:.85}
.lr-tl{position:relative;padding-left:36px;margin-top:14px}
.lr-it{position:relative;padding:0 0 14px}.lr-it:before{content:"";position:absolute;left:-23px;top:26px;bottom:-4px;width:3px;background:#e2e8f0}.lr-it:last-child:before{display:none}
.lr-d{position:absolute;left:-36px;top:1px;width:26px;height:26px;border-radius:50%;color:#fff;font-weight:700;font-size:12px;text-align:center;line-height:26px}
.lr-d.p{background:#2563EB}.lr-d.c{background:#DB2777}.lr-d.s{background:#22C55E}.lr-d.r{background:#EF4444}.lr-d.t{background:#CBD5E1}.lr-d.a{background:#F59E0B}
.lr-it b{font-size:14px}.lr-it small{display:block;color:#64748b;font-size:12px;margin-top:1px}.lr-q{margin-top:4px;background:#f8fafc;border-radius:10px;padding:6px 10px;font-size:12.5px}
.lr-it.todo b{color:#94a3b8}.lr-fl{display:inline-block;margin-left:6px;padding:1px 8px;border-radius:8px;font-size:11px;font-weight:700;background:#FEF3C7;color:#92400E}
@media(max-width:1100px){.lr-cards,.lr-minis{grid-template-columns:repeat(2,minmax(0,1fr))}.lr-3{grid-template-columns:1fr}}
@media(max-width:560px){.lr-c .n{font-size:24px}.lr-sel{max-width:none;flex:1}}
@media print{.lr-bar button,.lr-seg,.lr-sel{display:none}}
`

const Chips = ({ who, show }) => (
  <div className="lr-w">
    {show !== 'cre' && <span className="lr-tag lr-tp">PBA {who.pba ?? '—'}</span>}
    {show !== 'pba' && <span className="lr-tag lr-tc">CRE {who.cre ?? '—'}</span>}
  </div>
)

function Cards({ cards, show, onPick, sel }) {
  return (
    <>
      {cards.map((c) => {
        const [bg, fg] = TONES[c.tone] || TONES.indigo
        return (
          <button key={c.key} className={`lr-c${sel === c.key ? ' sel' : ''}`} style={{ background: bg, color: fg }} onClick={() => onPick(c)}>
            <div className="l">{c.title}</div><div className="n">{c.value}</div><small>{c.sub}</small>
            <Chips who={c.who} show={show} />
          </button>
        )
      })}
    </>
  )
}

function LeadModal({ id, onClose }) {
  const nav = useNavigate()
  const { user } = useAuth()
  // the whole customer file: Owner / GM / Admin have the file page; the CRE works on the lead page
  const fullFile = ['OWNER', 'GM', 'ADMIN'].includes(user?.role) ? `/handoff/${id}` : user?.role === 'CRE' ? `/leads/${id}` : null
  const [d, setD] = useState(null)
  const [tab, setTab] = useState('all')
  useEffect(() => { api.get(`/lead-reports/lead/${id}`).then((r) => setD(r.data)).catch(() => setD(false)) }, [id])
  const ev = useMemo(() => {
    if (!d) return []
    if (tab === 'pba') return d.events.filter((e) => e.role === 'PBA' || e.key === 'enquiry')
    if (tab === 'cre') return d.events.filter((e) => e.role === 'CRE' || e.key === 'enquiry')
    if (tab === 'fu') return d.events.filter((e) => e.key === 'call' || e.key === 'review')
    return d.events
  }, [d, tab])
  const bt = d && d.banner ? ({ red: ['#FEE2E2', '#991B1B'], amber: ['#FEF3C7', '#92400E'], green: ['#DCFCE7', '#166534'], grey: ['#F1F5F9', '#475569'] }[d.banner.tone] || ['#F1F5F9', '#475569']) : null
  const dot = (e, n) => {
    if (e.state === 'done') return [e.role === 'PBA' ? 'p' : e.role === 'CRE' ? 'c' : 's', '✓']
    if (e.state === 'late') return ['a', '!']
    if (e.state === 'cur') return [e.key === 'ride' || e.key === 'review' ? 'a' : 'r', n]
    return ['t', n]
  }
  return (
    <div className="lr-ov" onClick={onClose}>
      <div className="lr-dlg" onClick={(e) => e.stopPropagation()}>
        {d === null && <Loading />}
        {d === false && <div className="lr-empty">Could not load this customer.</div>}
        {d && (
          <>
            <div className="lr-hd">
              <div style={{ display: 'flex', gap: 14, alignItems: 'center', minWidth: 0 }}>
                <div className="lr-av">{(d.customer || '?').split(' ').map((x) => x[0]).slice(0, 2).join('').toUpperCase()}</div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 20, fontWeight: 700 }}>{d.customer} <span className="lr-st">{(d.stage || '').replace(/_/g, ' ')}</span></div>
                  <div style={{ color: '#64748b', fontSize: 12.5, marginTop: 2 }}>{[d.mobile, d.branch, d.model, d.enquiry_no, `${d.days_since} days since enquiry`].filter(Boolean).join(' · ')}</div>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                {fullFile && <button className="lr-btn" style={{ background: '#2563eb', color: '#fff', borderColor: '#2563eb' }} onClick={() => { onClose(); nav(fullFile) }}>Open full file ›</button>}
                <button className="lr-x" onClick={onClose} aria-label="Close">✕</button>
              </div>
            </div>
            {d.facts && (
              <div style={{ display: 'flex', gap: '6px 22px', flexWrap: 'wrap', fontSize: 12.5, color: '#475569', margin: '2px 0 10px' }}>
                {d.facts.opportunity && <span>Opportunity: <b style={{ color: '#0f172a' }}>{d.facts.opportunity}</b></span>}
                {d.facts.paid != null && <span>Paid so far: <b style={{ color: '#0f172a' }}>₹{Math.round(d.facts.paid).toLocaleString('en-IN')}</b></span>}
                <span>Last follow-up: <b style={{ color: '#0f172a' }}>{d.facts.last_call ? `${fmtDT(d.facts.last_call)}${d.facts.last_call_by ? ' · ' + d.facts.last_call_by : ''}` : 'none yet'}</b></span>
                {d.facts.next_followup && <span>Next follow-up: <b style={{ color: '#0f172a' }}>{fmtDT(d.facts.next_followup)}</b></span>}
              </div>)}
            <div className="lr-3">
              <div style={{ background: '#DBEAFE', color: '#1E40AF' }}><div className="k">PBA</div><div className="v">{d.pba || '—'}</div><small>Test ride · quotation · booking · delivery</small></div>
              <div style={{ background: '#FCE7F3', color: '#9D174D' }}><div className="k">CRE</div><div className="v">{d.cre || 'Not assigned yet'}</div><small>Calls · follow-ups · after-delivery review</small></div>
              {bt && <div style={{ background: bt[0], color: bt[1] }}><div className="k">Where it is now</div><div className="v" style={{ fontSize: 15 }}>{d.banner.title}</div><small>{[d.banner.text, d.banner.next].filter(Boolean).join(' · ')}</small></div>}
            </div>
            <div className="lr-seg">
              {[['all', 'Full journey'], ['pba', 'PBA only'], ['cre', 'CRE only'], ['fu', 'Follow-ups & review']].map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
            </div>
            <div className="lr-tl">
              {ev.map((e, i) => {
                const [cls, mark] = dot(e, i + 1)
                return (
                  <div key={i} className={`lr-it${e.state === 'todo' ? ' todo' : ''}`}>
                    <span className={`lr-d ${cls}`}>{mark}</span>
                    <b>{e.title}</b>
                    {e.role && <span className={`lr-tag ${e.role === 'PBA' ? 'lr-tp' : 'lr-tc'}`} style={{ marginLeft: 6 }}>{e.role}{e.actor ? ` · ${e.actor}` : ''}</span>}
                    {e.flag && <span className="lr-fl">{e.flag}</span>}
                    <small>{[fmtDT(e.when), e.meta].filter(Boolean).join(' · ')}</small>
                    {e.detail && <div className="lr-q">{e.detail}</div>}
                  </div>
                )
              })}
              {!ev.length && <div className="lr-empty">Nothing here yet for this customer.</div>}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

function ListModal({ q, params, onClose, onLead }) {
  const [d, setD] = useState(null)
  const [s, setS] = useState('')
  useEffect(() => { api.get('/lead-reports/leads', { params: { ...params, card: q.card, row: q.row } }).then((r) => setD(r.data)).catch(() => setD(false)) }, [q, params])
  const rows = useMemo(() => {
    if (!d) return []
    const t = s.trim().toLowerCase()
    return t ? d.rows.filter((r) => `${r.customer} ${r.phone} ${r.enquiry_no}`.toLowerCase().includes(t)) : d.rows
  }, [d, s])
  return (
    <div className="lr-ov" onClick={onClose}>
      <div className="lr-dlg" onClick={(e) => e.stopPropagation()}>
        <div className="lr-hd">
          <div><div className="lr-h" style={{ fontSize: 18 }}>{d ? d.card.title : 'Customers'}{q.name ? ` — ${q.name}` : ''}</div><div className="lr-hs">{d ? `${d.total} customer${d.total === 1 ? '' : 's'} · click a row to see the whole journey` : ''}</div></div>
          <div style={{ display: 'flex', gap: 8 }}><input className="lr-in" placeholder="Search name / phone" value={s} onChange={(e) => setS(e.target.value)} /><button className="lr-x" onClick={onClose} aria-label="Close">✕</button></div>
        </div>
        {d === null && <Loading />}
        {d === false && <div className="lr-empty">Could not load the list.</div>}
        {d && (
          <div className="lr-tw" style={{ marginTop: 10 }}>
            <table className="lr-t">
              <thead><tr><th className="l">Customer</th><th className="l">Phone</th><th className="l">Branch</th><th className="l">PBA</th><th className="l">CRE</th><th className="l">Stage</th><th>Days</th><th>Next follow-up</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.lead_id} className="ck" onClick={() => onLead(r.lead_id)}>
                    <td>{r.customer}</td><td className="l">{r.phone}</td><td className="l">{r.branch}</td>
                    <td className="l">{r.pba ? <span className="lr-tag lr-tp">{r.pba}</span> : '—'}</td><td className="l">{r.cre ? <span className="lr-tag lr-tc">{r.cre}</span> : '—'}</td>
                    <td className="l"><span className="lr-st">{r.stage}</span></td><td>{r.days}</td><td>{fmtD(r.next_followup_at)}</td>
                  </tr>
                ))}
                {!rows.length && <tr><td colSpan={8} className="lr-empty">No customers.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

export default function LeadReportsPage() {
  const [month, setMonth] = useState(thisMonth())
  const [branch, setBranch] = useState('')
  const [pba, setPba] = useState('')
  const [cre, setCre] = useState('')
  const [show, setShow] = useState('all')            // all | pba | cre   (which chips / cards to show on the landing)
  const [d, setD] = useState(null)
  const [sec, setSec] = useState(null)               // { group, card }
  const [view, setView] = useState('pba_cre')
  const [sd, setSd] = useState(null)
  const [list, setList] = useState(null)             // { card, row, name }
  const [lead, setLead] = useState(null)
  const [busy, setBusy] = useState(false)

  const params = useMemo(() => ({ ...monthRange(month), ...(branch ? { branch_id: branch } : {}), ...(pba ? { pba_id: pba } : {}), ...(cre ? { cre_id: cre } : {}) }), [month, branch, pba, cre])
  useEffect(() => { setD(null); api.get('/lead-reports', { params }).then((r) => setD(r.data)).catch(() => setD(false)) }, [params])
  useEffect(() => {
    if (!sec) return
    setSd(null)
    api.get(`/lead-reports/section/${sec.group}`, { params: { ...params, view } }).then((r) => setSd(r.data)).catch(() => setSd(false))
  }, [sec, view, params])

  const exportXlsx = async () => {
    setBusy(true)
    try {
      const r = await api.get('/lead-reports/export', { params: { ...params, view, group: sec ? sec.group : 0 }, responseType: 'blob' })
      const a = document.createElement('a'); a.href = URL.createObjectURL(r.data); a.download = `lead-reports-${month}.xlsx`; a.click(); URL.revokeObjectURL(a.href)
    } catch { /* ignore */ }
    setBusy(false)
  }

  const o = d ? d.options : { branches: [], pbas: [], cres: [] }
  const toolbar = (
    <div className="lr-bar">
      <div className="lr-nav"><button onClick={() => setMonth(shiftMonth(month, -1))}>‹</button><span>{monthLabel(month)}</span><button onClick={() => setMonth(shiftMonth(month, 1))}>›</button></div>
      <select className="lr-sel" value={branch} onChange={(e) => setBranch(e.target.value)}><option value="">All branches</option>{o.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
      <select className="lr-sel" value={pba} onChange={(e) => setPba(e.target.value)}><option value="">All PBAs</option>{o.pbas.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
      <select className="lr-sel" value={cre} onChange={(e) => setCre(e.target.value)}><option value="">All CREs</option>{o.cres.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
      <div style={{ flex: 1 }} />
      <button className="lr-btn" disabled={busy} onClick={exportXlsx}>⬇ Excel</button>
      <button className="lr-btn" onClick={() => window.print()}>⬇ PDF</button>
    </div>
  )

  const head = (<><div className="lr-sub">One report for every lead. PBA and CRE work the same customer, so their numbers sit side by side.</div></>)

  if (d === false) return <Layout title="Lead reports"><div className="hint">Could not load the report.</div></Layout>

  let body
  if (!d) body = <Loading />
  else if (!sec) {
    const vis = d.cards.filter((c) => show === 'all' || (show === 'pba' ? c.who.pba != null : c.who.cre != null))
    body = (
      <>
        <div className="lr-seg">{[['all', 'Everyone'], ['pba', 'PBA view'], ['cre', 'CRE view']].map(([k, l]) => <button key={k} className={show === k ? 'on' : ''} onClick={() => setShow(k)}>{l}</button>)}</div>
        {d.groups.map((g, i) => {
          const cs = vis.filter((c) => c.group === g.id)
          if (!cs.length) return null
          return (
            <Fragment key={g.id}>
              <div className="lr-grp">{i + 1} · {g.title}</div>
              <div className="lr-cards"><Cards cards={cs} show={show} onPick={(c) => { setSec({ group: g.id, card: c.key }); setView('pba_cre') }} /></div>
            </Fragment>
          )
        })}
        <div className="lr-ft">{d.total} leads enquired in {monthLabel(month)}. Click a card for the table behind it. A customer's PBA is the person the lead is assigned to; the CRE is the one who has called the customer most.</div>
      </>
    )
  } else {
    const gname = d.groups.find((g) => g.id === sec.group)?.title
    body = (
      <>
        <div className="lr-crumb"><button onClick={() => { setSec(null); setSd(null) }}>‹ Lead reports</button> &nbsp;/&nbsp; <b>{gname}</b></div>
        {!sd ? <Loading /> : (
          <>
            <div className="lr-minis"><Cards cards={sd.cards} show="all" sel={sec.card} onPick={(c) => { setSec({ ...sec, card: c.key }); setList({ card: c.key, row: 'all', name: '' }) }} /></div>
            <div className="lr-card">
              <div className="lr-ch">
                <div><div className="lr-h">{gname} — who is doing what</div><div className="lr-hs">The PBA runs the sale; the CRE calls and follows up. Click any number for the customers behind it.</div></div>
                <div className="lr-seg">{VIEWS.map(([k, l]) => <button key={k} className={view === k ? 'on' : ''} onClick={() => setView(k)}>{l}</button>)}</div>
              </div>
              <div className="lr-tw">
                <table className="lr-t">
                  <thead><tr><th className="l">{view === 'cre' ? 'CRE' : view === 'branch' ? 'Branch' : view === 'model' ? 'Model' : 'PBA'}</th>{view === 'pba_cre' && <th className="l">CRE</th>}{sd.columns.map((c) => <th key={c.key}>{c.label}</th>)}</tr></thead>
                  <tbody>
                    {sd.rows.map((r) => (
                      <tr key={r.key}>
                        <td>{r.name}</td>
                        {view === 'pba_cre' && <td className="l">{r.cre ? <span className="lr-tag lr-tc">{r.cre}</span> : <span style={{ color: '#94a3b8' }}>—</span>}</td>}
                        {sd.columns.map((c) => {
                          const n = r.cells[c.key]
                          return <td key={c.key}><button className={`lr-num${n ? '' : ' z'}`} disabled={!n} onClick={() => setList({ card: c.key, row: r.key, name: r.name })}>{n}</button></td>
                        })}
                      </tr>
                    ))}
                    {!sd.rows.length && <tr><td colSpan={9} className="lr-empty">No leads in this period.</td></tr>}
                    <tr className="tot"><td>All</td>{view === 'pba_cre' && <td />}{sd.columns.map((c) => <td key={c.key}><button className="lr-num" style={{ color: '#0f172a' }} onClick={() => setList({ card: c.key, row: 'all', name: '' })}>{sd.totals[c.key]}</button></td>)}</tr>
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </>
    )
  }

  return (
    <Layout title="Lead reports">
      <style>{CSS}</style>
      <div className="lr">
        {head}
        {toolbar}
        {body}
        {list && <ListModal q={list} params={params} onClose={() => setList(null)} onLead={(id) => setLead(id)} />}
        {lead && <LeadModal id={lead} onClose={() => setLead(null)} />}
      </div>
    </Layout>
  )
}

export { LeadModal, CSS as LR_CSS }
