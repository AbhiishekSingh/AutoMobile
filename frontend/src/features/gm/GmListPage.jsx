// GM — RTO registrations and ATW (10-year engine warranty) requests, view only. Click a row to open the customer file.
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '../../lib/api'
import Layout from '../../components/Layout'
import { Empty, Loading, fmtDateTime } from '../../components/ui'

const nice = (s) => (s || '—').replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase())
const TABS = { rto: [['', 'All'], ['PENDING', 'Pending'], ['IN_PROCESS', 'In process'], ['REGISTERED', 'Registered']],
               atw: [['', 'All'], ['PENDING', 'Waiting for Owner'], ['APPROVED', 'Approved'], ['REJECTED', 'Rejected']] }

export default function GmListPage({ kind }) {
  const nav = useNavigate()
  const [tab, setTab] = useState('')
  const [rows, setRows] = useState(null)
  useEffect(() => { setRows(null); api.get(`/gm/${kind}`, { params: tab ? { status: tab } : {} }).then((r) => setRows(r.data)).catch(() => setRows([])) }, [kind, tab])
  useEffect(() => setTab(''), [kind])
  const counts = (rows || []).length
  return (
    <Layout title={kind === 'rto' ? 'RTO' : 'ATW'} sub={kind === 'rto' ? 'RTO registrations of all branches (view only)' : 'ATW — 10-year engine warranty approvals of all branches (view only)'}>
      <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
        {TABS[kind].map(([k, l]) => <button key={k} className={'btn btn-sm ' + (tab === k ? 'btn-primary' : 'btn-outline')} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      <div className="card"><div className="card-header"><h3>{kind === 'rto' ? 'RTO cases' : 'ATW requests'} <span className="muted-note">({rows ? counts : '…'})</span></h3></div>
        <div className="table-wrap"><table className="data-table">
          {kind === 'rto'
            ? <><thead><tr><th>Enquiry</th><th>Customer</th><th>Branch</th><th>Status</th><th>Registration type</th><th>Registration no.</th><th>Registered on</th><th>Delivery date</th><th>Since</th></tr></thead>
              <tbody>{(rows || []).map((r) => (<tr key={r.lead_id} style={{ cursor: 'pointer' }} onClick={() => nav(`/handoff/${r.lead_id}`)}>
                <td className="cell-primary">{r.enquiry_no}</td><td>{r.customer}</td><td>{r.branch || '—'}</td><td><span className="badge badge-amber">{nice(r.status)}</span></td>
                <td>{nice(r.registration_type)}</td><td>{r.registration_no || '—'}</td><td>{r.registration_date || '—'}</td><td>{r.delivery_date || '—'}</td><td className="cell-muted">{fmtDateTime(r.since)}</td></tr>))}</tbody></>
            : <><thead><tr><th>Enquiry</th><th>Customer</th><th>Branch</th><th>Model</th><th>Chassis no.</th><th>Status</th><th>Requested by</th><th>Requested</th><th>Decided by</th><th>Decided</th></tr></thead>
              <tbody>{(rows || []).map((r) => (<tr key={r.lead_id} style={{ cursor: 'pointer' }} onClick={() => nav(`/handoff/${r.lead_id}`)}>
                <td className="cell-primary">{r.enquiry_no}</td><td>{r.customer}</td><td>{r.branch || '—'}</td><td>{r.model_name || '—'}</td><td>{r.chassis_no || '—'}</td>
                <td><span className="badge badge-amber">{nice(r.status)}</span></td><td>{r.requested_by || '—'}</td><td className="cell-muted">{fmtDateTime(r.requested_at)}</td>
                <td>{r.decided_by || '—'}</td><td className="cell-muted">{r.decided_at ? fmtDateTime(r.decided_at) : '—'}</td></tr>))}</tbody></>}
        </table>
          {rows === null && <Loading />}{rows && !rows.length && <Empty>Nothing here.</Empty>}
        </div></div>
    </Layout>)
}
