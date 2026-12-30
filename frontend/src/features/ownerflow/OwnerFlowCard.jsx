// Approvals & Delivery tab - the PBA / CRE view of the Owner's decisions. Deliberately minimal: nothing is shown unless
// there is something to read or do (approved / waiting / rejected line, with the button when the PBA has to act).
// The Owner decides on the Owner Approvals page; the rules are enforced by the server (app/modules/owner_flow/service.py).
import { useEffect, useState } from 'react'
import api from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { errText, fmtDateTime } from '../../components/ui'

const rupees = (v) => (v === null || v === undefined || v === '') ? '—' : `₹ ${Number(v).toLocaleString('en-IN')}`
export default function OwnerFlowCard({ leadId, onChanged }) {
  const { user } = useAuth()
  const isPba = user?.role === 'PBA'
  const [d, setD] = useState(null)
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)

  function load() { api.get(`/leads/${leadId}/owner-flow`).then((r) => setD(r.data)).catch(() => setD(false)) }
  useEffect(load, [leadId])
  async function resubmit(stage) {
    setBusy(true); setMsg(null)
    try { const r = await api.post(`/leads/${leadId}/owner-flow/${stage}/resubmit`); setD(r.data); onChanged && onChanged() }
    catch (e) { setMsg(errText(e)) }
    finally { setBusy(false) }
  }

  if (!d) return null
  if (d.workflow.current === 'NO_BOOKING') return (
    <div className="card"><div className="card-pad"><b>Nothing to do yet</b>
      <div className="muted-note" style={{ marginTop: 4 }}>This tab starts after the first payment is recorded.</div></div></div>)

  const S = d.workflow.stages, I = d.initial, Fn = d.final, P = d.payment
  const BADGE = { APPROVED: ['Approved', 'badge-green'], PENDING: ['Waiting for the Owner', 'badge-amber'], REJECTED: ['Rejected', 'badge-red'] }
  const onHold = I?.status === 'APPROVED' && I.customer_processing === false
  const who = (x) => `${x.decided_by ? 'by ' + x.decided_by : ''}${x.decided_at ? ' · ' + fmtDateTime(x.decided_at) : ''}`.trim()
  const Line = ({ children, bad, ok, act }) => (
    <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginTop: 8, fontSize: 13.5, color: bad ? '#b3261e' : ok ? '#17673a' : '#4a5568', fontWeight: ok ? 600 : 400 }}>
      <span>{children}</span>
      {act && <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => resubmit(act)}>Send to Owner again</button>}
    </div>)
  const need = []
  if (I?.status === 'APPROVED' && !onHold && S.insurance == null) {
    if (P && Number(P.outstanding) > 0) need.push(`payment outstanding ${rupees(P.outstanding)}`)
    if (!d.documents.ok) need.push(`documents missing: ${d.documents.missing.join(', ')}`)
  }

  return (
    <div className="card" style={{ marginBottom: 16 }}>
      <div className="card-pad">
        {/* the Owner's decision on this customer - first thing on the tab */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <b>Price &amp; customer approval</b>
          {I ? <span className={'badge ' + (onHold ? 'badge-red' : BADGE[I.status]?.[1] || 'badge-gray')}>{onHold ? 'On hold' : BADGE[I.status]?.[0] || I.status}</span>
             : <span className="badge badge-gray">Not requested yet</span>}
        </div>
        {msg && <div className="hint" style={{ marginTop: 10, background: 'var(--red-light)', color: '#7a2318' }}>{msg}</div>}
        {!I && <Line>The Owner's approval is requested when the booking is made.</Line>}
        {I?.status === 'PENDING' && <Line>The Owner is reviewing the customer's details and price. You can carry on with the invoice details meanwhile.</Line>}
        {I?.status === 'APPROVED' && !onHold && <Line ok>Approved {who(I)}</Line>}
        {onHold && <Line bad>The Owner approved the price but has put this customer on hold, so the file is not going to Insurance. Please ask the Owner to change the decision.</Line>}
        {I?.status === 'REJECTED' && <Line bad act={isPba && 'initial'}>Rejected: {I.remark || 'no reason given'}</Line>}
        {need.length > 0 && <Line>Needed before Insurance: {need.join(' · ')}.</Line>}
        {Fn && (<>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 16 }}>
            <b>Final approval</b><span className={'badge ' + (BADGE[Fn.status]?.[1] || 'badge-gray')}>{BADGE[Fn.status]?.[0] || Fn.status}</span>
          </div>
          {Fn.status === 'PENDING' && <Line>Waiting for the Owner's final approval.</Line>}
          {Fn.status === 'APPROVED' && <Line ok>Approved {who(Fn)}. The file is with the RTO.</Line>}
          {Fn.status === 'REJECTED' && <Line bad act={isPba && 'final'}>Rejected: {Fn.remark || 'no reason given'}</Line>}
        </>)}
      </div>
    </div>
  )
}
