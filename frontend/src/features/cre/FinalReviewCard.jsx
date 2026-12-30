// CRE final review of a delivered customer. Completing it closes the customer.
import { confirmDialog } from '../../components/Dialog'
import { useCallback, useEffect, useState } from 'react'
import api from '../../lib/api'
import { fmtDateTime } from '../../components/ui'
import KV from '../../components/KV'
import ReviewLinks from './ReviewLinks'

const today = () => new Date().toISOString().slice(0, 10)

export default function FinalReviewCard({ leadId, onChanged }) {
  const [d, setD] = useState(null)
  const [f, setF] = useState({ review_date: today(), customer_feedback: '', product_satisfaction: '', customer_experience: '', cre_remarks: '', status: '' })
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const load = useCallback(() => api.get(`/leads/${leadId}/final-review`).then((r) => {
    setD(r.data)
    if (r.data.review) setF({ ...r.data.review, review_date: r.data.review.review_date || today() })
  }).catch(() => setD(false)), [leadId])
  useEffect(() => { load() }, [load])
  if (!d || !d.show) return null
  const r = d.review
  const closed = d.stage === 'CLOSED'
  const lab = (list, v) => list.find((x) => x.value === v)?.label || '—'
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  async function submit() {
    if (f.status === 'COMPLETED' && !(await confirmDialog({ title: 'Close this customer?', message: 'Completing the final review will CLOSE this customer. Continue?', confirmText: 'Complete and close', tone: 'danger' }))) return
    setBusy(true); setMsg(null)
    try {
      const res = await api.post(`/leads/${leadId}/final-review`, { ...f, product_satisfaction: Number(f.product_satisfaction) || null, customer_experience: Number(f.customer_experience) || null })
      setMsg({ ok: true, text: res.data.closed ? 'Final review saved. The customer is now CLOSED.' : 'Saved. The customer stays open until the review is completed.' })
      await load(); onChanged && onChanged()
    } catch (e) { setMsg({ ok: false, text: e.response?.data?.detail || 'Could not save.' }) } finally { setBusy(false) }
  }
  return (
    <div className="card" style={{ padding: 14, marginBottom: 14, borderLeft: closed ? '4px solid #16a34a' : '4px solid #d97706' }}>
      <h3 style={{ marginTop: 0 }}>Final review {closed ? '· Closed' : '· Due — call the customer'}</h3>
      {msg && <div className="hint" style={{ marginBottom: 8, ...(msg.ok ? {} : { background: 'var(--red-light)', color: '#7a2318' }) }}>{msg.text}</div>}
      {closed && r ? (
        <KV items={[['Review date', r.review_date], ['Closed', fmtDateTime(r.closed_at)], ['Reviewed by (CRE)', r.reviewed_by],
          ['Product satisfaction', lab(d.ratings, r.product_satisfaction)], ['Customer experience', lab(d.ratings, r.customer_experience)],
          ['Customer feedback', r.customer_feedback, 'wide'], ['CRE final remarks', r.cre_remarks, 'wide']]} />
      ) : (<>
        {r && <div className="muted-note" style={{ marginBottom: 8 }}>Last saved: {lab(d.statuses, r.status)} · {r.attempts} attempt(s) · {r.reviewed_by}</div>}
        {!d.can_review && <div className="muted-note">Waiting for the CRE to complete the final review.</div>}
        {d.can_review && (<div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <div style={{ flex: '1 1 420px', minWidth: 0 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 10 }}>
            <div className="field"><label>Final review date *</label><input className="input" type="date" max={today()} value={f.review_date} onChange={set('review_date')} /></div>
            <div className="field"><label>Product satisfaction *</label><select className="input" value={f.product_satisfaction} onChange={set('product_satisfaction')}><option value="">Select</option>{d.ratings.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}</select></div>
            <div className="field"><label>Customer experience *</label><select className="input" value={f.customer_experience} onChange={set('customer_experience')}><option value="">Select</option>{d.ratings.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}</select></div>
            <div className="field"><label>Final review status *</label><select className="input" value={f.status} onChange={set('status')}><option value="">Select</option>{d.statuses.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}</select></div>
          </div>
          <div className="field"><label>Customer feedback *</label><textarea className="input" rows={2} value={f.customer_feedback} onChange={set('customer_feedback')} /></div>
          <div className="field"><label>CRE final remarks *</label><textarea className="input" rows={2} value={f.cre_remarks} onChange={set('cre_remarks')} /></div>
          <button className="btn btn-primary btn-sm" disabled={busy || !f.status} onClick={submit}>{f.status === 'COMPLETED' ? 'Submit & close customer' : 'Save'}</button>
          </div>
          <div style={{ flex: '0 0 300px', background: '#f0f7ff', border: '1px solid #cfe0fb', borderRadius: 14, padding: '12px 14px' }}>
            <h4 style={{ margin: '0 0 2px' }}>Ask for a review</h4>
            <div className="muted-note" style={{ marginBottom: 8 }}>Share these with the customer during the call</div>
            <ReviewLinks leadId={leadId} />
          </div>
        </div>)}
      </>)}
    </div>
  )
}
