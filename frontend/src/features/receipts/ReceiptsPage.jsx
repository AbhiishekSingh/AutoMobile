// PBA "Receipts" tab: every customer document in one place - Quotations, Payment receipts, Invoices and
// Delivery challans. Quotations and Invoices reuse the existing pages; Payment receipts and Delivery challans read
// GET /handoffs/receipts?kind=payments|challans.
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import api from '../../lib/api'
import Layout from '../../components/Layout'
import { Empty, Loading, fmtDate } from '../../components/ui'
import QuotationsPage from '../quotations/QuotationsPage'
import PbaPipelinePage from '../handoffs/PbaPipelinePage'

const TABS = [
  ['quotations', 'Quotations'], ['payments', 'Payment receipts'], ['invoices', 'Invoices'], ['challans', 'Delivery challans'],
]
const inr = (n) => '₹' + Number(n || 0).toLocaleString('en-IN')

async function openPdf(url) {
  try {
    const r = await api.get(url, { responseType: 'blob' })
    window.open(URL.createObjectURL(r.data), '_blank')
  } catch { window.alert('Could not open the PDF.') }
}

function Agreed({ ok }) {
  return <span style={{ display: 'inline-block', padding: '3px 11px', borderRadius: 99, fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap',
    background: ok ? '#e3f5ea' : '#fff1d6', color: ok ? '#17673a' : '#8a5a00' }}>{ok ? 'Customer agreed' : 'Awaiting customer'}</span>
}

function DocList({ kind }) {
  const nav = useNavigate()
  const [rows, setRows] = useState(null)
  const [q, setQ] = useState('')
  useEffect(() => { setRows(null); api.get('/handoffs/receipts', { params: { kind } }).then((r) => setRows(r.data)).catch(() => setRows([])) }, [kind])
  const shown = useMemo(() => (rows || []).filter((r) => !q || [r.customer_name, r.mobile, r.receipt_no, r.model].join(' ').toLowerCase().includes(q.toLowerCase())), [rows, q])
  const pay = kind === 'payments'
  return (
    <>
      <input className="input" style={{ maxWidth: 320, marginBottom: 14 }} placeholder="🔍 Search customer, mobile, receipt no. or model" value={q} onChange={(e) => setQ(e.target.value)} />
      {rows === null && <Loading />}
      {rows && shown.length === 0 && <Empty>{q ? 'Nothing matches.' : pay ? 'No payment receipt yet.' : 'No delivery challan has been generated yet.'}</Empty>}
      {rows && shown.length > 0 && (
        <div className="card"><div className="table-wrap"><table className="data-table">
          <thead><tr><th>Receipt no.</th><th>Customer</th><th>Model</th>{pay ? <><th>Date</th><th>Amount</th><th>Mode</th></> : <th>Delivery date</th>}<th>Status</th><th></th></tr></thead>
          <tbody>{shown.map((r) => (
            <tr key={pay ? r.payment_id : r.lead_id} style={{ cursor: 'pointer' }} onClick={() => nav(`/leads/${r.lead_id}`)}>
              <td className="cell-primary">{r.receipt_no || '—'}</td>
              <td><div className="cell-primary">{r.customer_name}</div><div className="muted-note" style={{ fontSize: 12 }}>{r.mobile}</div></td>
              <td>{r.model || '—'}</td>
              {pay ? <><td>{fmtDate(r.payment_date)}</td><td>{inr(r.amount)}</td><td>{String(r.mode || '').replace('_', ' ')}</td></>
                : <td>{r.delivery_date ? fmtDate(r.delivery_date) : '—'}</td>}
              <td><Agreed ok={r.agreed} /></td>
              <td style={{ textAlign: 'right' }}>
                <button type="button" className="btn btn-sm btn-outline"
                  onClick={(e) => { e.stopPropagation(); openPdf(pay ? `/payments/${r.payment_id}/receipt.pdf` : `/leads/${r.lead_id}/delivery/receipt.pdf`) }}>View PDF</button></td>
            </tr>))}</tbody></table></div></div>)}
    </>)
}

export default function ReceiptsPage() {
  const [sp, setSp] = useSearchParams()
  const tab = TABS.some((t) => t[0] === sp.get('tab')) ? sp.get('tab') : 'quotations'
  return (
    <Layout title="RECEIPTS" sub="Quotations, payment receipts, invoices and delivery challans">
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
        {TABS.map(([k, label]) => (
          <button key={k} type="button" className={'btn btn-sm ' + (tab === k ? 'btn-primary' : 'btn-outline')} onClick={() => setSp({ tab: k })}>{label}</button>))}
      </div>
      {tab === 'quotations' && <QuotationsPage embedded />}
      {tab === 'payments' && <DocList kind="payments" />}
      {tab === 'invoices' && <PbaPipelinePage mode="invoice" embedded />}
      {tab === 'challans' && <DocList kind="challans" />}
    </Layout>)
}
