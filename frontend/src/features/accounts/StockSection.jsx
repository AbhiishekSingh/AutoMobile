// Stock Payables > one card (Vehicles model-wise, Helmets, Parking covers, Gloves, Jackets): what the dealership owes the supplier.
import { useCallback, useEffect, useState } from 'react'
import { Empty, Loading, fmtDate } from '../../components/ui'
import api from '../../lib/api'
import { Msg, Pill, Stat, Stats, err, rs, rsShort } from './shared'

const ST = { Paid: 'green', Overdue: 'red', 'Due this week': 'purple', 'Part paid': 'amber', Pending: 'blue' }

export default function StockSection({ cardKey, bp, can }) {
  const [d, setD] = useState(null)
  const [st, setSt] = useState('PENDING')
  const [form, setForm] = useState(null)
  const [pay, setPay] = useState(null)
  const [m, setM] = useState(null)
  const veh = cardKey === 'VEHICLES'
  const load = useCallback(() => api.get(`/accounts/stock-payables/${cardKey}`, { params: { ...bp, ...(st ? { status: st } : {}) } }).then((r) => setD(r.data)).catch(() => setD(false)), [cardKey, bp.branch_id, st])
  useEffect(() => { setD(null); load() }, [load])
  const S = (k) => (e) => setForm({ ...form, [k]: e.target.value })
  const blank = () => ({ vendor: 'KTM India', model_name: '', qty: '', bill_no: '', bill_date: new Date().toISOString().slice(0, 10), due_date: '', amount: '', note: '', branch_id: '' })
  async function save() {
    const body = { ...form, category: d.category, amount: form.amount === '' ? null : Number(form.amount), qty: form.qty === '' || form.qty == null ? null : Number(form.qty), branch_id: form.branch_id ? Number(form.branch_id) : null }
    ;['bill_date', 'due_date', 'model_name'].forEach((k) => { if (!body[k]) body[k] = null })
    try { form.id ? await api.patch(`/accounts/bills/${form.id}`, body) : await api.post('/accounts/bills', body); setForm(null); setM({ ok: true, text: 'Saved.' }); load() } catch (e) { setM({ ok: false, text: err(e) }) }
  }
  async function markPaid() { try { await api.post(`/accounts/bills/${pay.id}/pay`, { paid_date: pay.paid_date || null, paid_mode: pay.paid_mode, paid_ref: pay.paid_ref }); setPay(null); setM({ ok: true, text: 'Marked paid.' }); load() } catch (e) { setM({ ok: false, text: err(e) }) } }
  if (d === null) return <Loading />
  if (!d) return <div className="ac-msg bad">Could not load.</div>
  const c = d.card
  return (<>
    <Stats>
      <Stat tone="orange" label={`${c.label} payable`} value={rsShort(c.payable)} sub={veh ? `${c.qty} bikes · ${c.pending_bills} bill${c.pending_bills === 1 ? '' : 's'}` : `${c.pending_bills} bill${c.pending_bills === 1 ? '' : 's'}`} />
      <Stat tone="green" label="Paid so far" value={rsShort(c.paid)} />
      <Stat tone="red" label="Overdue" value={rsShort(c.overdue)} sub={`${c.overdue_count} bill${c.overdue_count === 1 ? '' : 's'}`} /></Stats>
    <Msg m={m} />
    {veh && <div className="ac-glass" style={{ marginBottom: 16, overflow: 'hidden' }}>
      <div className="ac-pad" style={{ fontWeight: 600 }}>Payable by model</div>
      <div className="ac-tw"><table className="ac-t"><thead><tr><th>Model</th><th className="r">Bikes</th><th className="r">Cost / bike</th><th className="r">Payable</th><th className="r">Paid</th><th className="r">Balance</th><th>Status</th></tr></thead>
        <tbody>{d.by_model.map((r) => <tr key={r.model}><td><b>{r.model}</b></td><td className="r">{r.bikes}</td><td className="r">{rs(r.cost_per_bike)}</td><td className="r">{rs(r.payable)}</td><td className="r">{rs(r.paid)}</td><td className="r">{rs(r.balance)}</td><td><Pill tone={ST[r.status]}>{r.status}</Pill></td></tr>)}</tbody></table>
        {!d.by_model.length && <Empty>No vehicle bills yet. Add the supplier's bill below.</Empty>}</div></div>}
    <div className="ac-glass" style={{ overflow: 'hidden' }}>
      <div className="ac-tools">
        <b style={{ marginRight: 4 }}>{veh ? 'Supplier bills' : `${c.label} bills`}</b>
        <select className="ac-in" value={st} onChange={(e) => setSt(e.target.value)}><option value="PENDING">Pending</option><option value="PAID">Paid</option><option value="">All</option></select>
        {can.BILLS && <button className="ac-btn pri" style={{ marginLeft: 'auto' }} onClick={() => setForm(blank())}>+ Add bill</button>}</div>
      {form && <div className="ac-form">
        <label className="ac-field">Supplier *<input className="ac-in" value={form.vendor || ''} onChange={S('vendor')} /></label>
        {veh && <label className="ac-field">Model<select className="ac-in" value={form.model_name || ''} onChange={S('model_name')}><option value="">Select model</option>{d.models.map((x) => <option key={x}>{x}</option>)}</select></label>}
        <label className="ac-field">{veh ? 'Bikes' : 'Quantity'}<input className="ac-in" type="number" min="0" value={form.qty ?? ''} onChange={S('qty')} /></label>
        <label className="ac-field">Branch<select className="ac-in" value={form.branch_id || ''} onChange={S('branch_id')}><option value="">All / head office</option>{d.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
        <label className="ac-field">Bill no.<input className="ac-in" value={form.bill_no || ''} onChange={S('bill_no')} /></label>
        <label className="ac-field">Bill date *<input className="ac-in" type="date" value={form.bill_date || ''} onChange={S('bill_date')} /></label>
        <label className="ac-field">Due date<input className="ac-in" type="date" value={form.due_date || ''} onChange={S('due_date')} /></label>
        <label className="ac-field">Amount (₹) *<input className="ac-in" type="number" min="0" value={form.amount ?? ''} onChange={S('amount')} /></label>
        <label className="ac-field">Note<input className="ac-in" value={form.note || ''} onChange={S('note')} /></label>
        <div style={{ display: 'flex', gap: 8, alignItems: 'end' }}><button className="ac-btn pri" onClick={save}>Save</button><button className="ac-btn" onClick={() => setForm(null)}>Cancel</button></div></div>}
      {pay && <div className="ac-tools" style={{ background: '#f8fbff' }}>
        <b>Pay bill #{pay.id}</b>
        <select className="ac-in" value={pay.paid_mode || ''} onChange={(e) => setPay({ ...pay, paid_mode: e.target.value })}><option value="">How paid?</option>{d.modes.map((x) => <option key={x}>{x}</option>)}</select>
        <input className="ac-in" type="date" value={pay.paid_date || ''} onChange={(e) => setPay({ ...pay, paid_date: e.target.value })} />
        <input className="ac-in" placeholder="UTR / cheque no." value={pay.paid_ref || ''} onChange={(e) => setPay({ ...pay, paid_ref: e.target.value })} />
        <button className="ac-btn pri" disabled={!pay.paid_mode} onClick={markPaid}>Mark paid</button><button className="ac-btn" onClick={() => setPay(null)}>Cancel</button></div>}
      <div className="ac-tw"><table className="ac-t"><thead><tr><th>Supplier</th>{veh && <th>Model</th>}<th className="r">Qty</th><th>Branch</th><th>Bill</th><th>Due</th><th className="r">Amount</th><th>Status</th><th></th></tr></thead>
        <tbody>{d.bills.map((b) => <tr key={b.id}><td>{b.vendor}</td>{veh && <td>{b.model_name || '—'}</td>}<td className="r">{b.qty ?? '—'}</td><td>{b.branch}</td><td>{b.bill_no || '—'}<small>{fmtDate(b.bill_date)}</small></td>
          <td>{b.due_date ? fmtDate(b.due_date) : '—'}{b.overdue && <> <Pill tone="red">Overdue</Pill></>}</td><td className="r">{rs(b.amount)}</td>
          <td>{b.status === 'PAID' ? <Pill tone="green">Paid {fmtDate(b.paid_date)}</Pill> : <Pill tone="amber">Pending</Pill>}</td>
          <td>{b.status === 'PENDING' && <span style={{ display: 'flex', gap: 6 }}>{can.BILLS && <button className="ac-btn" onClick={() => setForm({ ...b, branch_id: b.branch_id || '' })}>Edit</button>}{can.PAY_BILL && <button className="ac-btn pri" onClick={() => setPay({ id: b.id })}>Pay</button>}</span>}</td></tr>)}</tbody></table>
        {!d.bills.length && <Empty>No bills.</Empty>}</div></div></>)
}
