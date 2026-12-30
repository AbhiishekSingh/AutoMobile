// PBA and CRE: a pop-up lists the "future customers" whose planned buying month starts within 15 days.
// Each person has their own pop-up. It comes back every day until the customer is opened / marked Done.
// "Remind me tomorrow" hides it for one day; the ✕ only hides it until the next sign-in.
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '../../lib/api'
import { useAuth } from '../../lib/auth'

const CHECK_MS = 15 * 60 * 1000
const key = (uid) => `sk-crm-future-popup-${uid}`
const today = () => new Date().toISOString().slice(0, 10)

export default function FutureCustomerPopup() {
  const { user } = useAuth()
  const nav = useNavigate()
  const [items, setItems] = useState([])
  const [busy, setBusy] = useState(false)
  const role = user?.role
  const uid = user?.user_id

  useEffect(() => {
    if (!(role === 'PBA' || role === 'CRE')) return undefined
    let alive = true
    const load = () => {
      let closed = false
      try { closed = sessionStorage.getItem(key(uid)) === today() } catch (_) { /* ignore */ }
      if (closed) return
      api.get('/future-customers/popup').then((r) => { if (alive) setItems(r.data?.items || []) }).catch(() => {})
    }
    load()
    const t = setInterval(load, CHECK_MS)
    return () => { alive = false; clearInterval(t) }
  }, [uid, role])

  if (!items.length) return null
  const hide = () => { try { sessionStorage.setItem(key(uid), today()) } catch (_) { /* ignore */ } setItems([]) }
  const ack = (id, action) => api.post(`/future-customers/${id}/ack`, { action }).catch(() => {})
  const openCustomer = async (id) => { await ack(id, 'done'); hide(); nav(`/leads/${id}?tab=followups`) }
  const doneOne = async (id) => { await ack(id, 'done'); setItems((l) => l.filter((x) => x.lead_id !== id)) }
  const snoozeAll = async () => { setBusy(true); await Promise.all(items.map((x) => ack(x.lead_id, 'snooze'))); setBusy(false); setItems([]) }
  const n = items.length
  return (
    <div className="modal-overlay open" style={{ zIndex: 1000 }}>
      <div className="modal-box" style={{ maxWidth: 640, borderRadius: 18 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ padding: '18px 22px 6px', display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ width: 38, height: 38, borderRadius: 12, background: '#fef3c7', display: 'grid', placeItems: 'center', fontSize: 19 }}>⏰</div>
          <div style={{ flex: 1 }}>
            <h3 style={{ margin: 0, fontSize: 17 }}>{n} future customer{n > 1 ? 's are' : ' is'} about to buy</h3>
            <div style={{ fontSize: 12.5, color: '#64748b' }}>Their buying month starts within 15 days – please call {n > 1 ? 'them' : 'the customer'} now.</div>
          </div>
          <button className="btn btn-outline btn-sm" onClick={hide} aria-label="Close" title="Hide until next sign-in">✕</button>
        </div>
        <div style={{ padding: '8px 22px 0', maxHeight: '52vh', overflowY: 'auto' }}>
          {items.map((x) => (
            <div key={x.lead_id} style={{ display: 'flex', alignItems: 'center', gap: 10, border: '1px solid #e5e7eb', borderRadius: 14, padding: '10px 12px', marginBottom: 8 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13.5 }}><b>{x.customer}</b> <span style={{ color: '#64748b', fontSize: 12 }}>· {x.enquiry_no}{x.model ? ` · ${x.model}` : ''}</span></div>
                <div style={{ fontSize: 12, color: '#64748b', marginTop: 3, lineHeight: 1.3 }}>
                  {x.marked_by ? <>Marked future by <b>{x.marked_by}</b> ({x.marked_by_role}){x.remark ? ' · ' : ''}</> : null}{x.remark ? `"${x.remark}"` : null}</div>
              </div>
              <span style={{ background: '#fef3c7', color: '#92400e', fontWeight: 700, borderRadius: 99, padding: '3px 10px', fontSize: 11.5, whiteSpace: 'nowrap' }}>Buying {x.buy_label}</span>
              <button className="btn btn-primary btn-sm" onClick={() => openCustomer(x.lead_id)}>Open customer</button>
              <button className="btn btn-outline btn-sm" title="I have handled this customer" onClick={() => doneOne(x.lead_id)}>Done</button>
            </div>))}
        </div>
        <div style={{ padding: '8px 22px 18px', display: 'flex', gap: 8, alignItems: 'center' }}>
          <div style={{ flex: 1, fontSize: 12, color: '#64748b' }}>Shown to the PBA and the CRE separately, every day until you open the customer or press Done.</div>
          <button className="btn btn-outline" disabled={busy} onClick={snoozeAll}>Remind me tomorrow</button>
          <button className="btn btn-primary" onClick={() => openCustomer(items[0].lead_id)}>Open first customer</button>
        </div>
      </div>
    </div>
  )
}
