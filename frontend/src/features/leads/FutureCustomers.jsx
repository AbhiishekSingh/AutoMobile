// Future customers: customers a PBA / CRE marked "Future customer" with the month they plan to buy.
// Used as a tab inside the CRE "Leads & Follow-ups" page (embedded) and as its own page for the PBA.
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../../lib/api'
import Layout from '../../components/Layout'
import { Empty, Loading, Pager } from '../../components/ui'
import BranchFilter, { useBranchFilter } from '../../components/BranchFilter'

const PAGE = 20
const SUB = { display: 'block', fontSize: 11.5, color: '#64748b', marginTop: 2 }
const TAG = { display: 'inline-block', padding: '2px 10px', borderRadius: 99, fontSize: 11.5, fontWeight: 700, whiteSpace: 'nowrap' }
function fmtDay(v) {
  const d = new Date(v + 'T00:00:00')
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })
}

export function FutureCustomersTable({ source = '', onCounts, extraFilter = null }) {
  const [search, setSearch] = useState('')
  const [bucket, setBucket] = useState('')
  const [page, setPage] = useState(1)
  const [rows, setRows] = useState(null)
  const [sum, setSum] = useState(null)
  const [total, setTotal] = useState(0)
  const branch = useBranchFilter()
  useEffect(() => {
    if (!branch.ready) return undefined
    setRows(null)
    const t = setTimeout(() => {
      api.get('/future-customers', { params: { ...branch.params, source: source || undefined, search: search || undefined, bucket: bucket || undefined, page, page_size: PAGE } })
        .then((r) => { setRows(r.data.rows); setTotal(r.data.total); setSum(r.data.summary); onCounts && onCounts(r.data.summary) }).catch(() => setRows(false))
    }, 250)
    return () => clearTimeout(t)
  }, [source, search, bucket, page, branch.ready, branch.branchId])
  useEffect(() => { setPage(1) }, [source, search, bucket])
  const cards = [['', 'All', sum?.all, '#2563eb'], ['due', 'Reminder due', sum?.due, '#ea580c'], ['this_year', 'This year', sum?.this_year, '#16a34a'], ['next_year', 'Next year', sum?.next_year, '#7c3aed']]
  return (
    <>
      {sum && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12, marginBottom: 14 }}>
        {cards.map(([k, l, v, c]) => (
          <div key={l} onClick={() => setBucket(k)} style={{ cursor: 'pointer', background: '#fff', border: `2px solid ${bucket === k ? c : '#e5e7eb'}`, borderRadius: 12, padding: '10px 14px' }}>
            <div style={{ fontSize: 12.5, color: '#475569', fontWeight: 600 }}>{l}</div><div style={{ fontSize: 26, fontWeight: 700, color: c }}>{v}</div></div>))}
      </div>}
      <div className="card" style={{ marginBottom: 14 }}><div className="card-pad" style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <input className="input" style={{ maxWidth: 300 }} placeholder="Search name / mobile / lead ID" value={search} onChange={(e) => setSearch(e.target.value)} />
        <BranchFilter branch={branch} onChange={() => setPage(1)} />
        {extraFilter}
      </div></div>
      <div className="card">
        <div className="card-header"><h3>Future customers {Array.isArray(rows) && <span className="muted-note">({total})</span>}</h3></div>
        {rows === null ? <Loading /> : rows === false ? <div className="hint">Could not load.</div> : (
          <div className="table-wrap"><table className="data-table" style={{ width: '100%', fontSize: 13 }}>
            <thead><tr><th>Buying in</th><th>Customer</th><th>Model</th><th>PBA</th><th>Remark</th><th>Reminder</th><th></th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.lead_id}>
                <td style={{ whiteSpace: 'nowrap' }}><span style={{ ...TAG, background: '#fef3c7', color: '#92400e' }}>{r.buy_label}</span></td>
                <td style={{ whiteSpace: 'nowrap' }}><span style={{ fontWeight: 600 }}>{r.customer}</span><span style={SUB}>{r.enquiry_no}</span></td>
                <td>{r.model || '—'}</td>
                <td style={{ lineHeight: 1.25 }}>{r.pba || '—'}</td>
                <td style={{ maxWidth: 220, lineHeight: 1.3 }}>{r.remark || '—'}</td>
                <td style={{ whiteSpace: 'nowrap' }}><span style={{ ...TAG, ...(r.is_due ? { background: '#fed7aa', color: '#9a3412' } : { background: '#dcfce7', color: '#166534' }) }}>
                  {r.is_due ? 'Pop-up due now' : `Pop-up from ${fmtDay(r.remind_from)}`}</span></td>
                <td style={{ textAlign: 'right' }}><Link className="btn btn-outline btn-sm" to={`/leads/${r.lead_id}`}>Open</Link></td>
              </tr>))}</tbody>
          </table>{!rows.length && <Empty>No future customers yet. They appear here when a follow-up is saved with the "Future customer" disposition.</Empty>}</div>)}
        {Array.isArray(rows) && <Pager total={total} page={page} pageSize={PAGE} onPage={setPage} />}
      </div>
    </>
  )
}

// The PBA's own page (opened from Leads)
export default function FutureCustomersPage() {
  return (
    <Layout title="Future customers" sub="Customers who plan to buy later — you get a pop-up 15 days before their month">
      <FutureCustomersTable />
    </Layout>
  )
}
