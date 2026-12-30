// Leads screen: Today's / Pending / Completed / Overdue follow-ups. A card opens that list in a pop-up.
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { Empty, Loading } from '../../components/ui'
import api from '../../lib/api'

const I = (d) => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{d}</svg>
const CARDS = [
  ['today', "Today's follow-ups", 'due today', '#2563EB', '#DBE8FC', I(<><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M9 3v4M15 3v4" /></>)],
  ['pending', 'Pending follow-ups', 'coming up, not due yet', '#D97706', '#FDF0C8', I(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>)],
  ['completed', 'Completed follow-ups', 'done', '#2E9E6B', '#D3F5E4', I(<><circle cx="12" cy="12" r="9" /><path d="M8 12.5l3 3 5-6" /></>)],
  ['overdue', 'Overdue follow-ups', 'due date passed, not done', '#D85B4A', '#FBE0DB', I(<><circle cx="12" cy="12" r="9" /><path d="M12 7v6M12 16.5v.5" /></>)],
]
const ST = { DONE_ON_TIME: ['Done on time', '#DFF3E9', '#065F46'], DONE_LATE: ['Done late', '#FDEBD3', '#9A3412'], OVERDUE: ['Overdue', '#FBE0DB', '#B42318'], PENDING: ['Pending', '#E4EFFB', '#1E3A8A'] }
const fd = (s) => (s ? new Date(s).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—')

const CSS = `
.fu-g{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.fu-c{border-radius:14px;padding:16px 18px;display:flex;align-items:center;gap:14px;cursor:pointer;border:2px solid transparent;min-height:96px;transition:box-shadow .15s}
.fu-c:hover{box-shadow:0 6px 18px rgba(15,23,42,.08)}
.fu-c .ic{width:48px;height:48px;border-radius:50%;background:#fff;display:flex;align-items:center;justify-content:center;flex:none}
.fu-c small{display:block;font-size:11.5px;font-weight:800;letter-spacing:.04em}.fu-c b{display:block;font-size:30px;line-height:1.15;color:#0f172a}.fu-c span{font-size:12px;color:#64748b}
@media(max-width:1100px){.fu-g{grid-template-columns:repeat(2,minmax(0,1fr))}}
.fu-ov{position:fixed;inset:0;background:rgba(15,23,42,.45);z-index:200;display:flex;align-items:flex-start;justify-content:center;padding:24px 16px;overflow:auto}
.fu-dl{background:#fff;border-radius:18px;width:min(1100px,100%);box-shadow:0 30px 80px rgba(15,23,42,.35);overflow:hidden}
.fu-t{width:100%;border-collapse:collapse;font-size:13.5px}.fu-t th{text-align:left;font-size:11px;letter-spacing:.05em;color:#6B7F96;padding:10px 14px;background:#f8fafc}.fu-t td{padding:12px 14px;border-top:1px solid #eef2f7;vertical-align:top}
.fu-t tr.ck{cursor:pointer}.fu-t tr.ck:hover{background:#f5f9ff}
.fu-pill{display:inline-block;padding:3px 11px;border-radius:99px;font-size:11.5px;font-weight:700;white-space:nowrap}
`

function Popup({ kind, params, onClose }) {
  const nav = useNavigate()
  const meta = CARDS.find((c) => c[0] === kind)
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const [d, setD] = useState(null)
  useEffect(() => { setPage(1) }, [kind])
  useEffect(() => {
    setD(null)
    const t = setTimeout(() => api.get('/leads/followup-list', { params: { ...params, kind, search: q || undefined, page, page_size: 10 } }).then((r) => setD(r.data)).catch(() => setD(false)), q ? 300 : 0)
    return () => clearTimeout(t)
  }, [kind, params, q, page])
  const pages = d ? Math.max(1, Math.ceil(d.total / d.page_size)) : 1
  return createPortal(
    <div className="fu-ov" onClick={onClose}>
      <div className="fu-dl" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '16px 20px', flexWrap: 'wrap' }}>
          <div style={{ fontWeight: 800, fontSize: 17 }}>{meta[1]} {d && <span style={{ fontWeight: 500, color: '#64748b', fontSize: 14 }}>({d.total})</span>}</div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <input className="input" style={{ minWidth: 240 }} placeholder="Search name, phone or enquiry no." value={q} onChange={(e) => { setQ(e.target.value); setPage(1) }} />
            <button type="button" onClick={onClose} aria-label="Close" style={{ border: 0, background: 'none', fontSize: 20, color: '#94a3b8', cursor: 'pointer' }}>✕</button>
          </div>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="fu-t">
            <thead><tr><th>CUSTOMER</th><th>PHONE</th><th>MODEL</th><th>OPPORTUNITY</th><th>{kind === 'completed' ? 'WAS DUE' : 'DUE ON'}</th><th>STATUS</th><th>LAST NOTE</th><th /></tr></thead>
            <tbody>
              {d && d.rows.map((r) => { const [t, bg, fg] = ST[r.status]; return (
                <tr key={r.lead_id + r.due} className="ck" onClick={() => nav(`/leads/${r.lead_id}`)}>
                  <td style={{ fontWeight: 600 }}>{r.customer_name}<div className="muted-note" style={{ fontWeight: 400 }}>{r.enquiry_no}</div></td>
                  <td>{r.contact_masked}</td><td>{r.model_name || '—'}</td><td>{r.opportunity_status || '—'}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{fd(r.due)}</td>
                  <td><span className="fu-pill" style={{ background: bg, color: fg }}>{t}</span>{r.days_over != null && <div style={{ color: '#B42318', fontSize: 12, fontWeight: 600, marginTop: 3 }}>{r.days_over} day{r.days_over === 1 ? '' : 's'} overdue</div>}</td>
                  <td style={{ color: '#475569', fontSize: 12.5 }}>{r.last_note || '—'}</td>
                  <td style={{ color: '#2563eb', fontWeight: 600, whiteSpace: 'nowrap' }}>Open ›</td>
                </tr>) })}
            </tbody>
          </table>
          {d === null && <Loading />}
          {d === false && <Empty>Could not load the follow-ups.</Empty>}
          {d && d.rows.length === 0 && <Empty>No follow-ups here.</Empty>}
        </div>
        {d && d.total > 0 && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 20px', fontSize: 13, color: '#64748b', borderTop: '1px solid #eef2f7' }}>
            <span>Showing {(page - 1) * d.page_size + 1} to {Math.min(page * d.page_size, d.total)} of {d.total}</span>
            <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <button type="button" className="btn btn-outline btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>‹ Prev</button>
              <b>{page} / {pages}</b>
              <button type="button" className="btn btn-outline btn-sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next ›</button>
            </span>
          </div>)}
      </div>
    </div>, document.body)
}

export default function FollowupCards({ params }) {
  const [c, setC] = useState(null)
  const [open, setOpen] = useState(null)
  useEffect(() => { api.get('/leads/followup-cards', { params }).then((r) => setC(r.data)).catch(() => setC(false)) }, [params])
  if (c === false) return null
  return (
    <div className="lp-pipe">
      <style>{CSS}</style>
      <div className="lp-h">Follow-ups</div>
      <div className="lp-hs">Click a card to see those customers</div>
      <div className="fu-g">
        {CARDS.map(([k, label, sub, col, bg, ico]) => (
          <div key={k} className="fu-c" style={{ background: bg + '99' }} onClick={() => setOpen(k)}>
            <span className="ic" style={{ color: col }}>{ico}</span>
            <div><small style={{ color: col }}>{label.toUpperCase()}</small><b>{c ? (c[k] ?? 0).toLocaleString('en-IN') : '—'}</b><span>{sub}</span></div>
          </div>))}
      </div>
      {open && <Popup kind={open} params={params} onClose={() => setOpen(null)} />}
    </div>
  )
}
