// CRE worklists: Walkin and LeadSquare leads of the CRE's branches. Open a row to call / edit (CRE may edit PBA fields).
import { Fragment, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../../lib/api'
import Layout from '../../components/Layout'
import { Empty, Loading, Pager, fmtDateTime } from '../../components/ui'
import BranchFilter, { useBranchFilter } from '../../components/BranchFilter'

const ONE = { display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }
const SUB = { fontSize: 11.5, color: '#64748b', marginTop: 2 }
const TAG = { display: 'inline-block', padding: '1px 8px', borderRadius: 99, fontSize: 11, fontWeight: 600, marginLeft: 4 }
const DT = { fontSize: 10.5, color: '#64748b', textTransform: 'uppercase', letterSpacing: 0.3, marginBottom: 2 }

function copyText(t) {
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(t)
  return new Promise((ok) => {   // plain-http fallback (the server is not on https yet)
    const a = document.createElement('textarea'); a.value = t; a.style.position = 'fixed'; a.style.opacity = '0'
    document.body.appendChild(a); a.select(); try { document.execCommand('copy') } catch { /* ignore */ } a.remove(); ok()
  })
}

function Shell({ embedded, children, ...p }) {
  return embedded ? <>{children}</> : <Layout {...p}>{children}</Layout>
}

// embedded = shown inside the CRE Leads page (no page frame); source '' = all sources
export default function CreWorklistPage({ source = '', embedded = false, onCounts, extraFilter = null }) {
  const title = source === 'WALKIN' ? 'Walkin' : source === 'CSV' ? 'LeadSquare' : 'All'
  const [search, setSearch] = useState('')
  const [opp, setOpp] = useState('')
  const [lookups, setLookups] = useState(null)
  const [rows, setRows] = useState(null)
  const [sum, setSum] = useState(null)
  const [bucket, setBucket] = useState('')
  const branch = useBranchFilter()   // CRE only: All my branches / one branch
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [copied, setCopied] = useState(null)   // lead_id whose mobile number was just copied
  const PAGE = 20
  const [openIds, setOpenIds] = useState({})   // leads whose extra details (created, price, remark) are expanded
  useEffect(() => { api.get('/lookups').then((r) => setLookups(r.data)).catch(() => {}) }, [])
  useEffect(() => {
    if (!branch.ready) return
    setRows(null)
    const t = setTimeout(() => {
      api.get('/cre-worklist', { params: { ...branch.params, source: source || undefined, search: search || undefined, opportunity_status_id: opp || undefined, bucket: bucket || undefined, page, page_size: PAGE } })
        .then((r) => { setRows(r.data.rows); setTotal(r.data.total); setSum(r.data.summary); onCounts && onCounts(r.data.summary) }).catch(() => setRows(false))
    }, 250)
    return () => clearTimeout(t)
  }, [source, search, opp, bucket, page, branch.ready, branch.branchId])
  useEffect(() => { setPage(1) }, [source, search, opp, bucket])   // a new filter starts again from page 1
  return (
    <Shell embedded={embedded} title={title} sub={`${title} leads of your branches — open a customer to call, add a follow-up or edit details`}>
      {sum && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12, marginBottom: 14 }}>
        {[['', 'All leads', sum.total, '#2563eb'], ['due_today', "Today's follow-up", sum.due_today, '#16a34a'], ['pending', 'Pending follow-up', sum.pending, '#ea580c'],
          ['overdue', 'Over due follow-up', sum.overdue, '#dc2626'], ['other', 'Service / Casual / Wrong / False / Out of MH', sum.other, '#7c3aed']].map(([k, l, v, c]) => (
          <div key={l} onClick={() => setBucket(k)} style={{ cursor: 'pointer', background: '#fff', border: `2px solid ${bucket === k ? c : '#e5e7eb'}`, borderRadius: 12, padding: '10px 14px' }}>
            <div style={{ fontSize: 12.5, color: '#475569', fontWeight: 600, minHeight: 32 }}>{l}</div><div style={{ fontSize: 26, fontWeight: 700, color: c }}>{v}</div></div>))}
      </div>}
      <div className="card" style={{ marginBottom: 14 }}><div className="card-pad" style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <input className="input" style={{ maxWidth: 280 }} placeholder="Search name / mobile / enquiry no." value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className="input" style={{ maxWidth: 220 }} value={opp} onChange={(e) => setOpp(e.target.value)}>
          <option value="">All statuses</option>
          {lookups?.opportunity_statuses?.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
        <BranchFilter branch={branch} onChange={() => setPage(1)} />
        {extraFilter}
      </div></div>
      <div className="card">
        <div className="card-header"><h3>{title === 'All' ? 'All leads' : `${title} leads`} {Array.isArray(rows) && <span className="muted-note">({total})</span>}</h3></div>
        {rows === null ? <Loading /> : rows === false ? <div className="hint">Could not load.</div> : (
          <div className="table-wrap"><table className="data-table" style={{ width: '100%', fontSize: 13 }}>
            <colgroup><col style={{ width: '1%' }} /><col style={{ width: '1%' }} /><col style={{ width: '1%' }} /><col style={{ width: '20%' }} /><col style={{ width: '9%' }} /><col style={{ width: '22%' }} /><col style={{ width: '1%' }} /></colgroup>
            <thead><tr><th>Customer</th><th>Lead ID</th><th>Source</th><th>Model</th><th>PBA</th><th>Status</th><th></th></tr></thead>
            <tbody>{rows.map((r) => {
              const open = !!openIds[r.lead_id]
              const st = `${r.opportunity || '—'}${r.stage !== 'OPEN' ? ` · ${r.stage}` : ''}`
              return (<Fragment key={r.lead_id}>
                <tr>
                  <td style={{ whiteSpace: 'nowrap', paddingRight: 8 }}><span style={{ ...ONE, maxWidth: 170, fontWeight: 600 }} title={r.customer}>{r.customer}</span>
                    <button type="button" title="Copy number" onClick={() => copyText(r.mobile).then(() => { setCopied(r.lead_id); setTimeout(() => setCopied((c) => (c === r.lead_id ? null : c)), 1400) })}
                    style={{ ...SUB, display: 'inline-flex', alignItems: 'center', gap: 5, background: 'none', border: 0, padding: 0, cursor: 'pointer', font: 'inherit', fontSize: 11.5, color: copied === r.lead_id ? '#16a34a' : '#64748b' }}>
                    {r.mobile}
                    {copied === r.lead_id ? <b title="Copied">✓</b> : <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>}
                  </button></td>
                  <td style={{ fontWeight: 600, whiteSpace: 'nowrap', paddingRight: 8 }}>{r.enquiry_no}</td>
                  <td style={{ whiteSpace: 'nowrap', paddingRight: 8, textAlign: 'left' }}><span style={{ ...TAG, marginLeft: 0, ...(r.source === 'WALKIN' ? { background: '#dcfce7', color: '#166534' } : { background: '#e0e7ff', color: '#3730a3' }) }}>{r.source === 'WALKIN' ? 'Walkin' : 'LeadSquare'}</span></td>
                  <td><span style={{ ...ONE, fontWeight: 600 }}>{r.model || '—'}</span><span style={{ ...ONE, ...SUB }} title={[r.variant, r.colour].filter(Boolean).join(' / ')}>{[r.variant, r.colour].filter(Boolean).join(' / ') || '—'}</span></td>
                  <td style={{ lineHeight: 1.25 }}>{r.pba || '—'}</td>
                  <td><span style={{ ...TAG, background: '#f1f5f9', color: '#334155', borderRadius: 10, lineHeight: 1.3 }} title={st}>{st}</span></td>
                  <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                    <button type="button" title={open ? 'Hide details' : 'Show created date, price and remark'} aria-expanded={open}
                      onClick={() => setOpenIds((o) => ({ ...o, [r.lead_id]: !o[r.lead_id] }))}
                      style={{ width: 32, height: 32, marginRight: 6, borderRadius: 9, cursor: 'pointer', verticalAlign: 'middle', border: `1px solid ${open ? '#2f6fe4' : '#cbd5e1'}`, background: open ? '#eaf2ff' : '#fff', color: open ? '#2f6fe4' : '#334155', padding: 0 }}>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }}><polyline points="6 9 12 15 18 9" /></svg>
                    </button>
                    <Link className="btn btn-outline btn-sm" to={`/leads/${r.lead_id}`} style={{ verticalAlign: 'middle' }}>Open</Link>
                  </td>
                </tr>
                {open && <tr><td colSpan={7} style={{ background: '#f8fbff', padding: '10px 14px 12px' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
                    <div><div style={DT}>Created</div>{fmtDateTime(r.created_at)}</div>
                    <div><div style={DT}>Discounted price</div>{r.discounted_price != null ? <b style={{ color: '#166534' }}>₹{Number(r.discounted_price).toLocaleString('en-IN')}</b> : '—'}</div>
                    <div style={{ gridColumn: 'span 2' }}><div style={DT}>PBA remark</div>{r.pba_remark || '—'}</div>
                  </div></td></tr>}
              </Fragment>)
            })}</tbody>
          </table>{!rows.length && <Empty>No leads found.</Empty>}</div>)}
        {Array.isArray(rows) && <Pager total={total} page={page} pageSize={PAGE} onPage={setPage} />}
      </div>
    </Shell>
  )
}
