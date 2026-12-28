// Customer Ledger > Payments & Reconciliation: the ledger sheet as a table (Date ... Total) with drop-downs for Voucher type and
// Payment mode. Preview opens the rest of the row: Insurance, Chassis no., Engine, ATW approval, and the customer's price breakup.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { confirmDialog } from '../../components/Dialog'
import { Empty, Loading, fmtDate } from '../../components/ui'
import api from '../../lib/api'
import { Msg, Pill, Stat, Stats, err, rs, rsShort } from './shared'

const PAGE = 50
const ATW = { APPROVED: ['green', 'Approved'], PENDING: ['amber', 'Pending'], REJECTED: ['red', 'Rejected'] }

export default function LedgerPayments({ bp, can }) {
  const [rows, setRows] = useState(null)
  const [opt, setOpt] = useState(null)
  const [sum, setSum] = useState(null)
  const [f, setF] = useState({ recon: 'PENDING', voucher_type: '', ledger_mode: '', q: '', date_from: '', date_to: '' })
  const [sel, setSel] = useState({})
  const [ref, setRef] = useState('')
  const [m, setM] = useState(null)
  const [page, setPage] = useState(0)
  const [open, setOpen] = useState(null)     // lead_id of the customer in the Preview panel

  useEffect(() => { api.get('/accounts/ledger/options').then((r) => setOpt(r.data)).catch(() => setOpt({ voucher_types: [], ledger_modes: [], insurers: [] })) }, [])
  const loadSum = useCallback(() => api.get('/accounts/summary', { params: bp }).then((r) => setSum(r.data)).catch(() => {}), [bp.branch_id])
  const load = useCallback(() => api.get('/accounts/payments', { params: { ...bp, ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)) } })
    .then((r) => { setRows(r.data); setSel({}); setPage(0) }).catch(() => setRows([])), [bp.branch_id, f])
  useEffect(() => { load() }, [load])
  useEffect(() => { loadSum() }, [loadSum])
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const ids = Object.keys(sel).filter((k) => sel[k]).map(Number)
  const total = (rows || []).filter((r) => sel[r.payment_id]).reduce((a, r) => a + r.amount, 0)
  const shown = useMemo(() => (rows || []).slice(page * PAGE, page * PAGE + PAGE), [rows, page])
  const pages = Math.max(1, Math.ceil((rows || []).length / PAGE))

  async function recon() { try { const r = await api.post('/accounts/payments/reconcile', { payment_ids: ids, bank_ref: ref }); setM({ ok: true, text: `${r.data.reconciled} payment(s) reconciled.` }); setRef(''); load(); loadSum() } catch (e) { setM({ ok: false, text: err(e) }) } }
  async function undo(id) {
    if (!(await confirmDialog({ title: 'Undo reconciliation?', message: 'Mark this payment as not reconciled?', confirmText: 'Yes, undo' }))) return
    try { await api.delete(`/accounts/payments/${id}/reconcile`); load(); loadSum() } catch (e) { setM({ ok: false, text: err(e) }) }
  }
  // a drop-down in the table saves straight away
  async function pick(r, key, value) {
    const before = rows
    setRows(rows.map((x) => (x.payment_id === r.payment_id ? { ...x, [key]: value || null, ...(key === 'voucher_type' ? { voucher_is_auto: false } : {}) } : x)))
    try { await api.put(`/accounts/payments/${r.payment_id}/ledger`, { [key]: value || null }); setM(null) } catch (e) { setRows(before); setM({ ok: false, text: err(e) }) }
  }

  return (<>
    <Stats>
      <Stat tone="amber" label="Waiting to reconcile" value={sum ? sum.unreconciled : '—'} sub={sum ? rsShort(sum.unreconciled_amount) : ''} />
      <Stat tone="green" label="Reconciled" value={sum ? sum.reconciled : '—'} sub={sum ? rsShort(sum.reconciled_amount) : ''} />
      <Stat tone="blue" label="Credit received" value={sum ? rsShort(sum.received) : '—'} sub="all customers" />
      <Stat tone="purple" label="Total value" value={sum ? rsShort(sum.booked_value) : '—'} sub="of booked vehicles" /></Stats>
    <Msg m={m} />
    <div className="ac-glass" style={{ overflow: 'hidden' }}>
      <div className="ac-tools">
        <select className="ac-in" value={f.recon} onChange={set('recon')}><option value="">All</option><option value="PENDING">Not reconciled</option><option value="RECONCILED">Reconciled</option></select>
        <select className="ac-in" value={f.voucher_type} onChange={set('voucher_type')}><option value="">All voucher types</option>{(opt?.voucher_types || []).map((x) => <option key={x}>{x}</option>)}</select>
        <select className="ac-in" value={f.ledger_mode} onChange={set('ledger_mode')}><option value="">All payment modes</option>{(opt?.ledger_modes || []).map((x) => <option key={x}>{x}</option>)}</select>
        <input className="ac-in" type="date" value={f.date_from} onChange={set('date_from')} title="From" /><input className="ac-in" type="date" value={f.date_to} onChange={set('date_to')} title="To" />
        <input className="ac-in" style={{ flex: 1, minWidth: 200 }} placeholder="Search customer / booking ID / UTR" value={f.q} onChange={set('q')} />
      </div>
      {can.RECONCILE && ids.length > 0 && <div className="ac-tools" style={{ background: '#f8fbff' }}>
        <b>{ids.length} selected · {rs(total)}</b><input className="ac-in" style={{ width: 240 }} placeholder="Bank statement ref (optional)" value={ref} onChange={(e) => setRef(e.target.value)} />
        <button className="ac-btn pri" onClick={recon}>✓ Mark reconciled</button></div>}
      <div className="ac-tw"><table className="ac-t"><thead><tr>
        <th></th><th>Date</th><th>Booking ID</th><th>Customer</th><th>Branch</th><th>Model</th><th>Color</th><th>Voucher type</th><th>Payment mode</th><th>UTR / Transaction ID</th><th className="r">Credit</th><th className="r">Total</th><th>Bank</th><th></th></tr></thead>
        <tbody>{shown.map((r) => (
          <tr key={r.payment_id} className={open === r.lead_id ? 'on' : ''}>
            <td>{can.RECONCILE && !r.reconciled && <input type="checkbox" checked={!!sel[r.payment_id]} onChange={(e) => setSel({ ...sel, [r.payment_id]: e.target.checked })} />}</td>
            <td>{fmtDate(r.payment_date)}</td><td>{r.booking_no}<small>{r.receipt_no}</small></td><td><b>{r.customer}</b></td><td>{(r.branch || '—').replace(/^S\.K KTM /, '')}</td>
            <td>{r.model || '—'}</td><td>{r.color || '—'}</td>
            <td>{r.voucher_type ? <span style={r.voucher_is_auto ? { fontStyle: 'italic', color: '#6B7280' } : undefined} title={r.voucher_is_auto ? 'Worked out automatically - the PBA did not choose one' : ''}>{r.voucher_type}</span> : '—'}</td>
            <td>{r.ledger_mode || '—'}</td>
            <td>{r.reference ? <b>{r.reference}</b> : <span className="ac-note">{r.mode === 'CASH' ? 'Cash' : '—'}</span>}</td><td className="r">{rs(r.amount)}</td><td className="r">{rs(r.total)}</td>
            <td>{r.reconciled ? <span><Pill tone="green">Reconciled</Pill>{can.RECONCILE && <a href="#undo" onClick={(e) => { e.preventDefault(); undo(r.payment_id) }} className="ac-note" style={{ marginLeft: 6 }} title={`${r.reconciled_by || ''} ${r.bank_ref || ''}`}>undo</a>}</span> : <Pill tone="amber">Pending</Pill>}</td>
            <td><button type="button" className="ac-btn" style={{ padding: '4px 10px', color: '#2563EB', border: 0, background: 'none' }} onClick={() => setOpen(r.lead_id)}>Preview ›</button></td></tr>))}</tbody></table>
        {rows === null && <Loading />}{rows && !rows.length && <Empty>No payments.</Empty>}</div>
      {rows && rows.length > PAGE && <div className="ac-tools" style={{ borderTop: '1px solid #edf1f7', borderBottom: 0, justifyContent: 'space-between' }}>
        <span className="ac-note">Showing {page * PAGE + 1}–{Math.min(rows.length, page * PAGE + PAGE)} of {rows.length}</span>
        <span style={{ display: 'flex', gap: 8 }}><button className="ac-btn" disabled={page === 0} onClick={() => setPage(page - 1)}>‹ Prev</button><button className="ac-btn" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>Next ›</button></span></div>}
    </div>
    <div className="ac-note" style={{ marginTop: 10 }}>Open <b>Preview</b> to see Insurance, Chassis no., Engine and ATW approval. Voucher type and payment mode are entered by the PBA; an italic voucher type means the PBA did not choose one and it was worked out automatically.</div>
    {open && <Preview leadId={open} opt={opt} can={can} onClose={() => setOpen(null)} />}
  </>)
}

// Centre pop-up laid out like the payment receipt: label | value rows. Editable rows are the ones the ledger sheet needs.
function Preview({ leadId, opt, can, onClose }) {
  const [d, setD] = useState(null)
  const [v, setV] = useState({})
  const [m, setM] = useState(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { setD(null); api.get(`/accounts/ledger/preview/${leadId}`).then((r) => { setD(r.data); setV({ insurance: r.data.insurance || '', chassis_no: r.data.chassis_no || '', engine_no: r.data.engine_no || '' }) }).catch((e) => setM({ ok: false, text: err(e) })) }, [leadId])
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [onClose])
  async function save() {
    setBusy(true)
    try { await api.put(`/accounts/ledger/booking/${leadId}`, { insurance: v.insurance || null, chassis_no: v.chassis_no || null, engine_no: v.engine_no || null }); setM({ ok: true, text: 'Saved.' }) }
    catch (e) { setM({ ok: false, text: err(e) }) } finally { setBusy(false) }
  }
  // the photo the PBA attached to the payment (UPI screenshot, cheque, card slip) opens in a new tab
  async function viewPhoto(id) {
    try { const r = await api.get(`/payments/${id}/photo`, { responseType: 'blob' }); window.open(URL.createObjectURL(r.data), '_blank') }
    catch (e) { setM({ ok: false, text: err(e) }) }
  }
  const atw = d && (ATW[d.atw_status] || ['grey', 'No request'])
  const Row = ({ k, children }) => <tr><th scope="row">{k}</th><td>{children}</td></tr>
  return (
    <div className="ac-modal-bg" onClick={onClose}>
      <div className="ac-modal" role="dialog" aria-label="Customer ledger preview" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="ac-x" onClick={onClose} aria-label="Close">✕</button>
        {!d ? (m ? <Msg m={m} /> : <Loading />) : (<>
          <div className="ac-rc-head"><div className="co">S.K AUTOMOBILES</div><div className="br">{d.branch || ''}</div><div className="ti">CUSTOMER LEDGER</div></div>
          <Msg m={m} />
          <table className="ac-rc"><tbody>
            <Row k="Booking No">{d.booking_no}</Row>
            <Row k="Customer">{d.customer}{d.mobile ? ` · ${d.mobile}` : ''}</Row>
            <Row k="Vehicle">{[d.model, d.color].filter(Boolean).join(' ') || '—'}</Row>
            <Row k="Total">{rs(d.payable)}</Row>
            <Row k="Credit received">{rs(d.paid)}</Row>
            <Row k="Balance"><b>{rs(d.outstanding)}</b></Row>
            <Row k="Insurance">
              <select className="ac-in" disabled={!can.LEDGER} value={v.insurance} onChange={(e) => setV({ ...v, insurance: e.target.value })}>
                <option value="">Not selected</option>{(opt?.insurers || []).map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}</select></Row>
            <Row k="Chassis no."><input className="ac-in" disabled={!can.LEDGER} value={v.chassis_no} onChange={(e) => setV({ ...v, chassis_no: e.target.value })} placeholder="Not recorded yet" /></Row>
            <Row k="Engine"><input className="ac-in" disabled={!can.LEDGER} value={v.engine_no} onChange={(e) => setV({ ...v, engine_no: e.target.value })} placeholder="Not recorded yet" /></Row>
            <Row k="ATW approval"><Pill tone={atw[0]}>{atw[1]}</Pill></Row>
          </tbody></table>
          <div className="ac-rc-sub">Receipts and UTR</div>
          <table className="ac-rc"><thead><tr><th>Date</th><th>Mode</th><th>UTR / Transaction no.</th><th style={{ textAlign: 'right' }}>Amount</th><th>Bank</th></tr></thead>
            <tbody>{d.payments.map((p) => (
              <tr key={p.receipt_no}><td>{fmtDate(p.payment_date)}<div className="ac-note">{p.receipt_no}</div></td><td>{p.mode}</td>
                <td>{p.reference ? <b>{p.reference}</b> : '—'}{p.has_photo && <div><button type="button" className="ac-lnk" onClick={() => viewPhoto(p.payment_id)}>View slip / screenshot</button></div>}</td>
                <td style={{ textAlign: 'right' }}>{rs(p.amount)}</td><td>{p.reconciled ? <Pill tone="green">Reconciled</Pill> : <Pill tone="amber">Pending</Pill>}</td></tr>))}</tbody></table>
          <div className="ac-rc-btns"><button className="ac-btn" onClick={onClose}>Close</button>{can.LEDGER && <button className="ac-btn pri" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>}</div>
        </>)}
      </div>
    </div>)
}
