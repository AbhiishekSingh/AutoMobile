// After delivery the CRE shares the showroom's Google review link and KTM app link with the customer.
// Each link can be copied, opened, or sent on WhatsApp. Used on the Final review card and in the Delivered tab.
import { useEffect, useState } from 'react'
import api from '../../lib/api'
import { confirmDialog } from '../../components/Dialog'

function copyText(t) {
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(t)
  return new Promise((ok) => {   // plain-http fallback
    const a = document.createElement('textarea'); a.value = t; a.style.position = 'fixed'; a.style.opacity = '0'
    document.body.appendChild(a); a.select(); try { document.execCommand('copy') } catch { /* ignore */ } a.remove(); ok()
  })
}
const pill = { border: '1px solid #cbd5e1', borderRadius: 8, padding: '4px 10px', fontSize: 12, fontWeight: 600, color: '#334155', background: '#fff', cursor: 'pointer', textDecoration: 'none', whiteSpace: 'nowrap' }
const wa = { ...pill, background: '#16a34a', borderColor: '#16a34a', color: '#fff' }

export default function ReviewLinks({ leadId, compact = false }) {
  const [d, setD] = useState(null)
  const [copied, setCopied] = useState(null)
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { setD(null); api.get(`/leads/${leadId}/review-links`).then((r) => setD(r.data)).catch(() => setD(false)) }, [leadId])
  async function send(path, title, message, okText) {
    if (!(await confirmDialog({ title, message, confirmText: 'Send', tone: 'info' }))) return
    setBusy(true); setMsg(null)
    try {
      const r = await api.post(`/leads/${leadId}/whatsapp/${path}`)
      setMsg(r.data.status === 'FAILED' ? { ok: false, text: `Not sent: ${r.data.error}` } : { ok: true, text: okText })
    } catch (e) { setMsg({ ok: false, text: e.response?.data?.detail || 'Could not send.' }) } finally { setBusy(false) }
  }
  if (d === null) return <div className="muted-note">Loading links…</div>
  if (d === false) return <div className="muted-note">Could not load the links.</div>
  const rows = [
    ['google', 'Google review link', d.google, () => send('review', 'Send on WhatsApp?', 'Send the Google review link to the customer?', 'Google review link sent.')],
    ['ktm', 'KTM app link', d.ktm_app, () => send('engagement', 'Send on WhatsApp?', 'Send the KTM app, Instagram and Google review links to the customer?', 'KTM app, Instagram and Google review links sent.')],
  ]
  return (
    <div>
      {d.showroom && <div className="muted-note" style={{ marginBottom: 8 }}>{d.showroom}</div>}
      {msg && <div className="hint" style={{ margin: '0 0 8px', ...(msg.ok ? {} : { background: 'var(--red-light)', color: '#7a2318' }) }}>{msg.text}</div>}
      {rows.map(([k, label, url, onSend]) => (
        <div key={k} style={{ marginBottom: compact ? 8 : 12 }}>
          <div style={{ fontWeight: 600, fontSize: 13 }}>{label}</div>
          {url ? (<>
            <div style={{ fontSize: 11.5, color: '#64748b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: compact ? 290 : 260 }} title={url}>{url}</div>
            <div style={{ display: 'flex', gap: 6, marginTop: 5, flexWrap: 'wrap' }}>
              <button type="button" style={pill} onClick={() => copyText(url).then(() => { setCopied(k); setTimeout(() => setCopied((c) => (c === k ? null : c)), 1400) })}>{copied === k ? 'Copied ✓' : '⧉ Copy'}</button>
              <a style={{ ...pill, color: '#2f6fe4', borderColor: '#2f6fe4' }} href={url} target="_blank" rel="noreferrer">Open ↗</a>
              <button type="button" style={wa} disabled={busy} onClick={onSend}>WhatsApp</button>
            </div>
          </>) : <div className="muted-note">Not set yet — Owner / GM can add it under WhatsApp settings.</div>}
        </div>))}
    </div>
  )
}
