// Customer Ledger > Refund: cancelled bookings and the money to give back.
import { useCallback, useEffect, useState } from 'react'
import api from '../../lib/api'
import { Empty, Loading, fmtDate } from '../../components/ui'
import { Grid, Msg, Tile, err, rs } from './shared'

export default function RefundsSection({ bp, can }) {
  const [d, setD] = useState(null)
  const [f, setF] = useState(null)
  const [m, setM] = useState(null)
  const load = useCallback(() => api.get('/accounts/cancellations', { params: bp }).then((r) => setD(r.data)).catch(() => setD(false)), [bp.branch_id])
  useEffect(() => { load() }, [load])
  async function save(status) {
    try {
      await api.put(`/accounts/cancellations/${f.lead_id}/refund`, { amount: Number(f.amount), status, mode: f.mode || null, reference: f.reference, note: f.note, processed_date: f.processed_date || null })
      setF(null); setM({ ok: true, text: status === 'PROCESSED' ? 'Refund marked processed.' : 'Refund saved as pending.' }); load()
    } catch (e) { setM({ ok: false, text: err(e) }) }
  }
  if (d === null) return <Loading />
  if (!d) return <div className="ac-msg bad">Could not load.</div>
  const LBL = { NOT_SET: 'Not decided', PENDING: 'Pending', PROCESSED: 'Processed', NOTHING_TO_REFUND: 'Nothing to refund' }
  return (<>
    <Grid>
      <Tile tone="red" label="Refunds pending" value={rs(d.refund_pending)} sub={`${d.refund_pending_count} customers`} />
      <Tile tone="green" label="Refunds processed" value={rs(d.refund_processed)} sub={`${d.refund_processed_count} customers`} />
      <Tile tone="amber" label="Cancelled, no refund decision" value={d.cancelled_no_refund_set} /></Grid>
    <Msg m={m} />
    {f && <div className="ac-glass ac-pad" style={{ marginBottom: 14 }}><b>Refund — {f.customer} (received {rs(f.received)})</b>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '10px 0' }}>
        <input className="ac-in" type="number" style={{ width: 140 }} placeholder="Refund ₹" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
        <select className="ac-in" value={f.mode || ''} onChange={(e) => setF({ ...f, mode: e.target.value })}><option value="">Mode (when paid)</option>{d.modes.map((x) => <option key={x}>{x}</option>)}</select>
        <input className="ac-in" type="date" value={f.processed_date || ''} onChange={(e) => setF({ ...f, processed_date: e.target.value })} />
        <input className="ac-in" style={{ width: 190 }} placeholder="UTR / reference" value={f.reference || ''} onChange={(e) => setF({ ...f, reference: e.target.value })} />
        <input className="ac-in" style={{ width: 220 }} placeholder="Note" value={f.note || ''} onChange={(e) => setF({ ...f, note: e.target.value })} /></div>
      <div style={{ display: 'flex', gap: 8 }}><button className="ac-btn" onClick={() => save('PENDING')}>Save as pending</button><button className="ac-btn pri" onClick={() => save('PROCESSED')}>Mark processed</button><button className="ac-btn" onClick={() => setF(null)}>Cancel</button></div></div>}
    <div className="ac-glass"><div className="ac-tw"><table className="ac-t"><thead><tr><th>Booking</th><th>Customer</th><th>Branch</th><th className="r">Received</th><th className="r">Refund</th><th>Status</th><th></th></tr></thead>
      <tbody>{d.rows.map((r) => <tr key={r.lead_id}><td>{r.booking_no}</td><td><b>{r.customer}</b></td><td>{r.branch || '—'}</td><td className="r">{rs(r.received)}</td><td className="r">{rs(r.refund_amount)}</td>
        <td>{LBL[r.refund_status]}{r.processed_date && ` · ${fmtDate(r.processed_date)}`}</td>
        <td>{can.REFUND && r.refund_status !== 'PROCESSED' && r.refund_status !== 'NOTHING_TO_REFUND' && <button className="ac-btn" onClick={() => setF({ lead_id: r.lead_id, customer: r.customer, received: r.received, amount: r.refund_amount ?? r.received, mode: '', reference: '', note: r.note || '', processed_date: '' })}>{r.refund_status === 'NOT_SET' ? 'Set refund' : 'Update'}</button>}</td></tr>)}</tbody></table>
      {!d.rows.length && <Empty>No cancelled bookings.</Empty>}</div></div></>)
}
