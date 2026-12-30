// Insurance team home: a simple table (Sr. no., Date, Branch, Insurance Co., Cust type, Status). "View / Update" opens the customer's page
// with everything else (details, documents, policy, history). Excel button = the client's 25-column sheet for the rows shown.
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '../../lib/api'
import Layout from '../../components/Layout'
import { Empty, Loading, Pager, fmtDate } from '../../components/ui'

// chip -> what it filters (server filters go to the API; `only` is applied here on the loaded list)
const CHIPS = [
  { k: 'total', label: 'Booked', set: {} },
  { k: 'pending', label: 'Pending', set: { status: 'PENDING' } },
  { k: 'documents_pending', label: 'Documents pending', set: {}, only: (r) => r.status !== 'COMPLETED' && r.document_status !== 'COMPLETE' },
  { k: 'in_progress', label: 'In progress', set: { status: 'IN_PROGRESS' } },
  { k: 'completed', label: 'Completed', set: { status: 'COMPLETED' } },
  { k: 'pdf_not_uploaded', label: 'PDF missing', set: {}, only: (r) => !r.pdf_uploaded },
  { k: 'pba_notification_pending', label: 'PBA not notified', set: {}, only: (r) => r.status === 'COMPLETED' && !r.pba_notified },
  { k: 'whatsapp_failed', label: 'WhatsApp failed', set: {}, only: (r) => r.whatsapp_status === 'FAILED' },
]
const ST = { PENDING: ['Pending', '#eef0f4', '#6b7686'], IN_PROGRESS: ['In progress', '#fff1d6', '#8a5a00'], COMPLETED: ['Completed', '#e3f5ea', '#17673a'] }
const TAG = { display: 'inline-block', padding: '2px 10px', borderRadius: 99, fontSize: 11.5, fontWeight: 700, whiteSpace: 'nowrap' }
const PAGE = 20

export default function InsuranceDashboardPage() {
  const [kpi, setKpi] = useState(null)
  const [rows, setRows] = useState(null)
  const [pbas, setPbas] = useState([])
  const [branches, setBranches] = useState([])
  const [chip, setChip] = useState('total')
  const [more, setMore] = useState(false)
  const [page, setPage] = useState(1)
  const nav = useNavigate()
  const setOpenId = (id) => nav(`/insurance/${id}`)       // View / Update opens the customer's own page
  const [f, setF] = useState({ q: '', status: '', customer_type: '', policy_type: '', branch_id: '', pba_id: '', document_status: '', date_from: '', date_to: '' })
  useEffect(() => { api.get('/insurance/pbas').then((r) => setPbas(r.data)).catch(() => {}); api.get('/insurance/branches').then((r) => setBranches(r.data)).catch(() => {}) }, [])
  useEffect(() => { api.get('/insurance/dashboard').then((r) => setKpi(r.data)).catch(() => setKpi({})) }, [])
  useEffect(() => {
    const params = Object.fromEntries(Object.entries(f).filter(([, v]) => v))
    const t = setTimeout(() => api.get('/insurance/cases', { params }).then((r) => setRows(r.data)).catch(() => setRows([])), f.q ? 250 : 0)
    return () => clearTimeout(t)
  }, [f])
  const set = (k) => (e) => { setF({ ...f, [k]: e.target.value }); setPage(1) }
  const pick = (c) => { setChip(c.k); setF({ ...f, status: '', document_status: '', ...c.set }); setPage(1) }
  const only = CHIPS.find((c) => c.k === chip)?.only
  const shown = useMemo(() => (rows || []).filter((r) => (only ? only(r) : true)), [rows, only])
  const pageRows = shown.slice((page - 1) * PAGE, page * PAGE)

  async function exportExcel() {
    const params = Object.fromEntries(Object.entries(f).filter(([, v]) => v))
    const res = await api.get('/insurance/export', { params, responseType: 'blob' })
    const url = URL.createObjectURL(res.data); const a = document.createElement('a')
    a.href = url; a.download = 'insurance.xlsx'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000)
  }

  return (
    <Layout title="Insurance" sub="Booked customers waiting for insurance">
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
        {CHIPS.map((c) => (
          <button key={c.k} type="button" onClick={() => pick(c)}
            style={{ border: 0, cursor: 'pointer', padding: '5px 11px', borderRadius: 99, fontSize: 12, fontWeight: 700,
                     background: chip === c.k ? '#e6f0ff' : '#eef0f4', color: chip === c.k ? '#2459c4' : '#6b7686' }}>
            {c.label} · {kpi ? (kpi[c.k] ?? 0) : '…'}</button>))}
      </div>

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14, alignItems: 'center' }}>
        <input className="input" style={{ maxWidth: 300, flex: '1 1 220px' }} placeholder="🔍 Search name, mobile, booking or policy no." value={f.q} onChange={set('q')} />
        <select className="input" style={{ maxWidth: 160 }} value={f.customer_type} onChange={set('customer_type')}><option value="">All customer types</option>
          <option value="MBO">MBO</option><option value="CUSTOMER">Customer</option></select>
        <select className="input" style={{ maxWidth: 190 }} value={f.policy_type} onChange={set('policy_type')}><option value="">All insurance cos.</option>
          <option value="ACKO">ACKO</option><option value="BAGIC">BAGIC (Bajaj General)</option><option value="NATIONAL">National Insurance</option><option value="POLICYBAZAR">Policy Bazar</option></select>
        <select className="input" style={{ maxWidth: 170 }} value={f.branch_id} onChange={set('branch_id')}><option value="">All branches</option>
          {branches.map((b) => <option key={b.branch_id} value={b.branch_id}>{b.name}</option>)}</select>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => setMore((v) => !v)}>{more ? 'Fewer filters ▴' : 'More filters ▾'}</button>
        {more && (<>
          <select className="input" style={{ maxWidth: 160 }} value={f.pba_id} onChange={set('pba_id')}><option value="">All PBAs</option>
            {pbas.map((p) => <option key={p.user_id} value={p.user_id}>{p.full_name}</option>)}</select>
          <input className="input" type="date" style={{ maxWidth: 150 }} value={f.date_from} onChange={set('date_from')} title="Booked from" />
          <input className="input" type="date" style={{ maxWidth: 150 }} value={f.date_to} onChange={set('date_to')} title="Booked to" /></>)}
        <span style={{ flex: 1 }} />
        <button type="button" className="btn btn-outline btn-sm" onClick={exportExcel}>⬇ Excel</button>
      </div>

      <div className="card">
        {rows === null ? <Loading /> : (
          <div className="table-wrap"><table className="data-table" style={{ width: '100%', fontSize: 13 }}>
            <thead><tr><th>Sr. no.</th><th>Date</th><th>Branch</th><th>Insurance Co.</th><th>Cust type</th><th>Status</th><th></th></tr></thead>
            <tbody>{pageRows.map((r) => {
              const [lab, bg, fg] = ST[r.status] || ST.PENDING
              return (
                <tr key={r.lead_id} style={{ cursor: 'pointer' }} onClick={() => setOpenId(r.lead_id)}>
                  <td style={{ color: '#64748b' }}>{r.sr_no}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{r.booking_date ? fmtDate(r.booking_date) : '—'}</td>
                  <td>{r.branch || '—'}</td>
                  <td style={{ fontWeight: 700 }}>{r.company || <span className="muted-note" style={{ fontWeight: 400 }}>Not chosen yet</span>}</td>
                  <td>{r.customer_type ? <span style={{ ...TAG, ...(r.customer_type === 'MBO' ? { background: '#fef3c7', color: '#92400e' } : { background: '#dcfce7', color: '#166534' }) }}>{r.customer_type === 'MBO' ? 'MBO' : 'Customer'}</span> : '—'}</td>
                  <td><span style={{ ...TAG, background: bg, color: fg }}>{lab}</span></td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}><button type="button" className="btn btn-primary btn-sm" onClick={(e) => { e.stopPropagation(); setOpenId(r.lead_id) }}>View / Update</button></td>
                </tr>)
            })}</tbody>
          </table>{!shown.length && <Empty>No customers match.</Empty>}</div>)}
        {rows && <Pager total={shown.length} page={page} pageSize={PAGE} onPage={setPage} />}
      </div>
    </Layout>
  )
}
