// PBA follow-up ratio (Owner / GM / Admin dashboard): per PBA, follow-ups done / follow-ups due in the period.
// A row opens that PBA's follow-up history (side panel); a history row opens the customer's journey pop-up.
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Loading } from '../../components/ui'
import api from '../../lib/api'
import { LeadModal, LR_CSS } from '../leadreports/LeadReportsPage'

const col = (p) => (p == null ? '#94A3B8' : p >= 90 ? '#2E9E6B' : p >= 60 ? '#D97706' : '#D85B4A')
const BTAG = [['#E4EFFB', '#1E3A8A'], ['#DFF3E9', '#065F46'], ['#EDE5FB', '#4C1D95'], ['#FDEBD3', '#9A3412'], ['#E0F2FE', '#075985'], ['#FCE7F3', '#9D174D']]
const ST = { DONE_ON_TIME: ['Done on time', '#DFF3E9', '#065F46'], DONE_LATE: ['Done late', '#FDEBD3', '#9A3412'], OVERDUE: ['Overdue', '#FBE0DB', '#B42318'], PENDING: ['Upcoming', '#E4EFFB', '#1E3A8A'] }
const OPP = (n) => (n || '').replace(' LEAD', '')
const OPPC = { HOT: '#D85B4A', WARM: '#D97706', COLD: '#2563EB' }
const fd = (s) => (s ? new Date(s).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) : '—')

const CSS = `
.fr-tg{display:inline-flex;border:1px solid #e2e8f0;border-radius:99px;padding:3px;background:#fff}.fr-tg button{border:0;background:none;padding:5px 13px;border-radius:99px;font:inherit;font-size:12px;font-weight:600;color:#64748b;cursor:pointer}.fr-tg .on{background:#0f172a;color:#fff}
.fr-row{display:grid;grid-template-columns:minmax(150px,230px) 1fr 140px 16px;align-items:center;gap:16px;padding:8px 10px;border-radius:12px;cursor:pointer}.fr-row:hover{background:rgba(37,99,235,.06)}
.fr-nm{font-weight:600;font-size:13.5px;color:#0f172a}.fr-bt{display:inline-block;margin-top:2px;padding:1px 9px;border-radius:99px;font-size:10.5px;font-weight:700}
.fr-tr{height:11px;border-radius:7px;background:#eef2f7;position:relative}.fr-fl{height:11px;border-radius:7px}.fr-mk{position:absolute;left:60%;top:-3px;bottom:-3px;border-left:1.5px dashed #94a3b8}
.fr-vl{text-align:right;font-size:12.5px;color:#64748b}.fr-vl b{font-size:14.5px}
.fr-lg{display:flex;gap:18px;flex-wrap:wrap;font-size:12px;color:#475569;font-weight:600;padding:10px 10px 0;margin-top:6px;border-top:1px solid #eef2f7}
.fr-ov{position:fixed;inset:0;background:rgba(15,23,42,.38);z-index:60;display:flex;justify-content:flex-end}
.fr-dr{width:min(780px,100%);height:100%;background:#fff;box-shadow:-20px 0 60px rgba(15,23,42,.22);padding:22px 24px;overflow:auto}
.fr-chip{padding:6px 13px;border-radius:99px;font:inherit;font-size:12px;font-weight:700;border:1px solid #e2e8f0;background:#fff;color:#475569;cursor:pointer}.fr-chip.on{background:#0f172a;border-color:#0f172a;color:#fff}
.fr-bx{border:1px solid #e6ecf4;border-radius:14px;padding:10px 13px}.fr-bx small{display:block;font-size:10px;font-weight:800;letter-spacing:.05em;color:#6B7F96}.fr-bx b{font-size:24px}
.fr-t{width:100%;border-collapse:collapse;font-size:13px}.fr-t th{text-align:left;font-size:10.5px;letter-spacing:.05em;color:#6B7F96;padding:6px 8px}.fr-t td{padding:9px 8px;border-top:1px solid #eef2f7;vertical-align:top}.fr-t tr.ck{cursor:pointer}.fr-t tr.ck:hover{background:#f5f9ff}
.fr-pill{display:inline-block;padding:2px 10px;border-radius:99px;font-size:11.5px;font-weight:700;white-space:nowrap}
`

function History({ uid, params, onClose }) {
  const [status, setStatus] = useState('ALL')
  const [page, setPage] = useState(1)
  const [d, setD] = useState(null)
  const [lead, setLead] = useState(null)
  useEffect(() => { setPage(1) }, [status])
  useEffect(() => {
    setD(null)
    api.get('/owner/followup-ratio/' + uid, { params: { ...params, status: status === 'ALL' ? undefined : status, page } }).then((r) => setD(r.data)).catch(() => setD(false))
  }, [uid, params, status, page])
  const s = d && d.summary
  const pages = d ? Math.max(1, Math.ceil(d.total / d.size)) : 1
  const chips = d ? [['ALL', 'All'], ['DONE_ON_TIME', 'Done on time'], ['DONE_LATE', 'Done late'], ['OVERDUE', 'Overdue'], ['PENDING', 'Upcoming']] : []
  const maxW = d ? Math.max(1, ...d.weeks.map((w) => w.ratio || 0)) : 1
  return (
    <div className="fr-ov" onClick={onClose}>
      <div className="fr-dr" onClick={(e) => e.stopPropagation()}>
        {d === null && <Loading />}
        {d === false && <div className="hint">Could not load the follow-ups.</div>}
        {d && (<>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
              <div style={{ width: 48, height: 48, borderRadius: '50%', background: '#E4EFFB', color: '#2563EB', fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {d.user.name.split(' ').map((w) => w[0]).slice(0, 2).join('')}</div>
              <div><div style={{ fontSize: 18, fontWeight: 800 }}>{d.user.name}</div>
                <div className="muted-note">PBA · {d.user.branch || '—'} · {d.label}</div></div>
            </div>
            <button type="button" onClick={onClose} aria-label="Close" style={{ border: 0, background: 'none', fontSize: 20, color: '#94a3b8', cursor: 'pointer' }}>✕</button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr) 1.3fr', gap: 10, margin: '16px 0' }}>
            <div className="fr-bx"><small>DUE</small><b>{s.due}</b></div>
            <div className="fr-bx"><small>DONE</small><b style={{ color: '#2E9E6B' }}>{s.done}</b></div>
            <div className="fr-bx"><small>OVERDUE</small><b style={{ color: '#D85B4A' }}>{s.overdue}</b></div>
            <div className="fr-bx"><small>RATIO</small><b style={{ color: col(s.ratio) }}>{s.ratio == null ? '—' : s.ratio + '%'}</b></div>
            <div className="fr-bx"><small>RATIO BY WEEK</small>
              <div style={{ display: 'flex', alignItems: 'flex-end', height: 38, gap: 4, marginTop: 4 }}>
                {d.weeks.map((w) => (
                  <div key={w.label} title={`${w.label}: ${w.ratio == null ? '—' : w.ratio + '%'} of ${w.due}`} style={{ flex: 1, textAlign: 'center' }}>
                    <div style={{ height: Math.max(3, 30 * (w.ratio || 0) / maxW), background: col(w.ratio), borderRadius: '4px 4px 0 0' }} /></div>))}
                {!d.weeks.length && <span className="muted-note">—</span>}
              </div></div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
            {chips.map(([k, l]) => <button key={k} type="button" className={'fr-chip' + (status === k ? ' on' : '')} onClick={() => setStatus(k)}>{l} {d.counts[k]}</button>)}
          </div>
          <table className="fr-t">
            <thead><tr><th>DUE ON</th><th>CUSTOMER</th><th>OUTCOME</th><th>STATUS</th><th>NEXT</th></tr></thead>
            <tbody>
              {d.rows.map((r, i) => { const [t, bg, fg] = ST[r.status]; return (
                <tr key={r.lead_id + '-' + i} className="ck" onClick={() => setLead(r.lead_id)}>
                  <td style={{ whiteSpace: 'nowrap' }}>{fd(r.due)}</td>
                  <td><b>{r.customer}</b><div className="muted-note" style={{ fontSize: 11.5 }}>{r.model || '—'}{r.opportunity && <> · <b style={{ color: OPPC[OPP(r.opportunity)] || '#64748b' }}>{OPP(r.opportunity)}</b></>}</div></td>
                  <td style={{ color: '#475569', fontSize: 12.5 }}>{r.outcome || '—'}</td>
                  <td><span className="fr-pill" style={{ background: bg, color: fg }}>{t}</span></td>
                  <td style={{ whiteSpace: 'nowrap', color: '#64748b' }}>{r.status === 'OVERDUE' || r.status === 'PENDING' ? '—' : r.next ? fd(r.next) : <span style={{ color: '#B42318', fontWeight: 600 }}>not set</span>}</td>
                </tr>) })}
              {!d.rows.length && <tr><td colSpan={5} className="muted-note" style={{ textAlign: 'center', padding: 24 }}>No follow-ups here.</td></tr>}
            </tbody>
          </table>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, fontSize: 12.5, color: '#64748b' }}>
            <span>{d.total ? `${(page - 1) * d.size + 1}–${Math.min(d.total, page * d.size)} of ${d.total}` : ''} · click a row to see the customer's journey ›</span>
            <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <button type="button" className="btn btn-outline btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>‹ Prev</button>
              <b>{page} / {pages}</b>
              <button type="button" className="btn btn-outline btn-sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next ›</button>
            </span>
          </div>
        </>)}
      </div>
      {lead && <div className="lr" onClick={(e) => e.stopPropagation()}><style>{LR_CSS}</style><LeadModal id={lead} onClose={() => setLead(null)} /></div>}
    </div>
  )
}

export default function FollowupRatio({ params }) {
  const [d, setD] = useState(null)
  const [low, setLow] = useState(true)          // lowest first = who is behind
  const [open, setOpen] = useState(null)
  useEffect(() => { setD(null); api.get('/owner/followup-ratio', { params }).then((r) => setD(r.data)).catch(() => setD(false)) }, [params])
  const rows = d && d.rows ? [...d.rows].sort((a, b) => (low ? 1 : -1) * ((a.ratio ?? 101) - (b.ratio ?? 101))) : []
  return (
    <div className="hd-card" style={{ marginBottom: 14 }}>
      <style>{CSS}</style>
      <div className="hd-ct">
        <span>PBA Follow-up Ratio<small>Follow-ups done ÷ follow-ups due{d && d.label ? ' · ' + d.label : ''}</small></span>
        <span style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <span className="fr-tg"><button type="button" className={low ? '' : 'on'} onClick={() => setLow(false)}>Highest first</button><button type="button" className={low ? 'on' : ''} onClick={() => setLow(true)}>Lowest first</button></span>
          {d && d.average != null && <span style={{ background: '#E4EFFB', color: '#2563EB', fontWeight: 800, fontSize: 12.5, padding: '6px 13px', borderRadius: 12 }}>Team average {d.average}%</span>}
        </span>
      </div>
      <div className="hd-panel" style={{ justifyContent: 'flex-start', minHeight: 0 }}>
        {d === null && <Loading />}
        {d === false && <div className="hd-none">Could not load the follow-up ratio.</div>}
        {d && !rows.length && <div className="hd-none">No follow-ups were due in this period.</div>}
        {rows.map((r) => {
          const c = col(r.ratio), [bg, fg] = BTAG[(r.branch_id || 0) % BTAG.length]
          return (
            <div key={r.user_id} className="fr-row" onClick={() => setOpen(r.user_id)} title="Open this PBA's follow-up history">
              <div><div className="fr-nm">{r.name}</div>{r.branch && <span className="fr-bt" style={{ background: bg, color: fg }}>{r.branch}</span>}</div>
              <div className="fr-tr"><div className="fr-fl" style={{ width: (r.ratio || 0) + '%', background: c }} /><div className="fr-mk" /></div>
              <div className="fr-vl"><b style={{ color: c }}>{r.ratio == null ? '—' : r.ratio + '%'}</b> &nbsp;{r.done} of {r.due}</div>
              <div style={{ color: '#94a3b8', fontSize: 18 }}>›</div>
            </div>)
        })}
        {d && rows.length > 0 && (
          <div className="fr-lg">
            <span><i style={{ background: '#2E9E6B', display: 'inline-block', width: 9, height: 9, borderRadius: '50%', marginRight: 6 }} />90% and above</span>
            <span><i style={{ background: '#D97706', display: 'inline-block', width: 9, height: 9, borderRadius: '50%', marginRight: 6 }} />60% – 89%</span>
            <span><i style={{ background: '#D85B4A', display: 'inline-block', width: 9, height: 9, borderRadius: '50%', marginRight: 6 }} />Below 60%</span>
            <span style={{ marginLeft: 'auto', color: '#94a3b8' }}>Dashed line = 60% · upcoming follow-ups are not counted against a PBA</span>
          </div>)}
      </div>
      {open && createPortal(<History uid={open} params={params} onClose={() => setOpen(null)} />, document.body)}
    </div>
  )
}
