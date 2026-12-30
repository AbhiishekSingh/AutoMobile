// CRE "Delivered" tab: customers whose bike has been handed over, with chassis no and final-review state.
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../../lib/api'
import { Empty, Loading, Pager } from '../../components/ui'
import BranchFilter, { useBranchFilter } from '../../components/BranchFilter'
import ReviewLinks from './ReviewLinks'

const ONE = { display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }
const SUB = { display: 'block', fontSize: 11.5, color: '#64748b', marginTop: 2 }
const TAG = { display: 'inline-block', padding: '1px 8px', borderRadius: 99, fontSize: 11, fontWeight: 600 }
const PAGE = 20

function copyText(t) {
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(t)
  return new Promise((ok) => {   // plain-http fallback
    const a = document.createElement('textarea'); a.value = t; a.style.position = 'fixed'; a.style.opacity = '0'
    document.body.appendChild(a); a.select(); try { document.execCommand('copy') } catch { /* ignore */ } a.remove(); ok()
  })
}
function fmtDay(v) {
  if (!v) return '—'
  const d = new Date(v + 'T00:00:00')
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

export default function CreDeliveredPage({ source = '', onCounts, extraFilter = null }) {
  const [search, setSearch] = useState('')
  const [bucket, setBucket] = useState('')
  const [page, setPage] = useState(1)
  const [rows, setRows] = useState(null)
  const [sum, setSum] = useState(null)
  const [total, setTotal] = useState(0)
  const [copied, setCopied] = useState(null)
  const branch = useBranchFilter()
  const [pop, setPop] = useState(null)   // { lead_id, top, left }: the review-links popup under a row's link button
  useEffect(() => {
    if (!pop) return undefined
    const close = () => setPop(null)
    window.addEventListener('scroll', close, true); window.addEventListener('resize', close)
    return () => { window.removeEventListener('scroll', close, true); window.removeEventListener('resize', close) }
  }, [pop])
  useEffect(() => {
    if (!branch.ready) return
    setRows(null)
    const t = setTimeout(() => {
      api.get('/cre-worklist/delivered', { params: { ...branch.params, source: source || undefined, search: search || undefined, bucket: bucket || undefined, page, page_size: PAGE } })
        .then((r) => { setRows(r.data.rows); setTotal(r.data.total); setSum(r.data.summary); onCounts && onCounts(r.data.summary) }).catch(() => setRows(false))
    }, 250)
    return () => clearTimeout(t)
  }, [source, search, bucket, page, branch.ready, branch.branchId])
  useEffect(() => { setPage(1) }, [source, search, bucket])
  return (
    <>
      {sum && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12, marginBottom: 14 }}>
        {[['', 'All delivered', sum.total, '#2563eb'], ['month', 'Delivered this month', sum.month, '#16a34a'], ['pending', 'Final review pending', sum.pending, '#ea580c'], ['done', 'Final review done', sum.done, '#7c3aed']].map(([k, l, v, c]) => (
          <div key={l} onClick={() => setBucket(k)} style={{ cursor: 'pointer', background: '#fff', border: `2px solid ${bucket === k ? c : '#e5e7eb'}`, borderRadius: 12, padding: '10px 14px' }}>
            <div style={{ fontSize: 12.5, color: '#475569', fontWeight: 600 }}>{l}</div><div style={{ fontSize: 26, fontWeight: 700, color: c }}>{v}</div></div>))}
      </div>}
      <div className="card" style={{ marginBottom: 14 }}><div className="card-pad" style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <input className="input" style={{ maxWidth: 300 }} placeholder="Search name / mobile / lead ID / chassis" value={search} onChange={(e) => setSearch(e.target.value)} />
        <BranchFilter branch={branch} onChange={() => setPage(1)} />
        {extraFilter}
      </div></div>
      <div className="card">
        <div className="card-header"><h3>Delivered customers {Array.isArray(rows) && <span className="muted-note">({total})</span>}</h3></div>
        {rows === null ? <Loading /> : rows === false ? <div className="hint">Could not load.</div> : (
          <div className="table-wrap"><table className="data-table" style={{ width: '100%', fontSize: 13 }}>
            <thead><tr><th>Delivered</th><th>Lead ID</th><th>Customer</th><th>Model</th><th>Chassis no</th><th>Source</th><th>PBA</th><th>Final review</th><th></th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.lead_id}>
                <td style={{ whiteSpace: 'nowrap' }}>{fmtDay(r.delivered_on)}</td>
                <td style={{ whiteSpace: 'nowrap', fontWeight: 600 }}>{r.enquiry_no}</td>
                <td style={{ whiteSpace: 'nowrap' }}><span style={{ ...ONE, maxWidth: 170, fontWeight: 600 }} title={r.customer}>{r.customer}</span>
                  <button type="button" title="Copy number" onClick={() => copyText(r.mobile).then(() => { setCopied(r.lead_id); setTimeout(() => setCopied((c) => (c === r.lead_id ? null : c)), 1400) })}
                    style={{ ...SUB, display: 'flex', alignItems: 'center', gap: 5, background: 'none', border: 0, padding: 0, cursor: 'pointer', font: 'inherit', fontSize: 11.5, color: copied === r.lead_id ? '#16a34a' : '#64748b' }}>
                    {r.mobile}
                    {copied === r.lead_id ? <b title="Copied">✓</b> : <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>}
                  </button></td>
                <td><span style={{ fontWeight: 600 }}>{r.model || '—'}</span><span style={SUB}>{[r.variant, r.colour].filter(Boolean).join(' / ') || '—'}</span></td>
                <td style={{ whiteSpace: 'nowrap' }}>{r.chassis_no || '—'}</td>
                <td style={{ whiteSpace: 'nowrap' }}><span style={{ ...TAG, ...(r.source === 'WALKIN' ? { background: '#dcfce7', color: '#166534' } : { background: '#e0e7ff', color: '#3730a3' }) }}>{r.source === 'WALKIN' ? 'Walkin' : 'LeadSquare'}</span></td>
                <td style={{ lineHeight: 1.25 }}>{r.pba || '—'}</td>
                <td style={{ whiteSpace: 'nowrap' }}><span style={{ ...TAG, ...(r.final_review === 'Done' ? { background: '#dcfce7', color: '#166534' } : { background: '#fef3c7', color: '#92400e' }) }} title={r.final_review_status || 'Not started'}>{r.final_review}</span></td>
                <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                  <button type="button" title="Google review and KTM app links" aria-expanded={pop?.lead_id === r.lead_id}
                    onClick={(e) => { const b = e.currentTarget.getBoundingClientRect(); setPop(pop?.lead_id === r.lead_id ? null : { lead_id: r.lead_id, top: b.bottom + 6, left: Math.max(8, Math.min(b.right - 330, window.innerWidth - 346)) }) }}
                    style={{ height: 32, padding: '0 9px', marginRight: 6, borderRadius: 9, cursor: 'pointer', verticalAlign: 'middle', border: `1px solid ${pop?.lead_id === r.lead_id ? '#2f6fe4' : '#cbd5e1'}`, background: pop?.lead_id === r.lead_id ? '#eaf2ff' : '#fff', color: pop?.lead_id === r.lead_id ? '#2f6fe4' : '#334155', fontSize: 13 }}>🔗 ⌄</button>
                  <Link className="btn btn-outline btn-sm" to={`/leads/${r.lead_id}`} style={{ verticalAlign: 'middle' }}>Open</Link></td>
              </tr>))}</tbody>
          </table>{!rows.length && <Empty>No delivered customers found.</Empty>}</div>)}
        {Array.isArray(rows) && <Pager total={total} page={page} pageSize={PAGE} onPage={setPage} />}
      </div>
      {pop && <>
        <div onClick={() => setPop(null)} style={{ position: 'fixed', inset: 0, zIndex: 40 }} />
        <div style={{ position: 'fixed', top: pop.top, left: pop.left, width: 330, zIndex: 41, background: '#fff', border: '1px solid #dbe3ee', borderRadius: 14, boxShadow: '0 10px 30px rgba(15,23,42,.18)', padding: '12px 14px' }}>
          <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 6 }}>Review links</div>
          <ReviewLinks leadId={pop.lead_id} compact />
        </div>
      </>}
    </>
  )
}
