// App dialogs that replace the browser's confirm / prompt / alert pop-ups.
//   if (!(await confirmDialog({ title, message, confirmText, tone: 'danger' }))) return
//   const text = await askDialog({ title, message, label, type: 'password' })      // string, or null when cancelled
//   await alertDialog('Could not download the report.')
// A plain string is a message. tone: 'warn' (default) | 'danger' | 'info'.
import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'

const TONES = {
  warn: { bg: '#fff4d6', fg: '#b45309', btn: '#2f6fed', icon: '!' },
  danger: { bg: '#fde7e7', fg: '#c0392b', btn: '#d64545', icon: '!' },
  info: { bg: '#e3edff', fg: '#1d4ed8', btn: '#2f6fed', icon: 'i' },
}
const CSS = `
.dlg-back{position:fixed;inset:0;background:rgba(15,23,42,.5);display:flex;align-items:center;justify-content:center;z-index:10000;padding:16px;animation:dlg-fade .12s ease-out}
.dlg-card{background:#fff;border-radius:16px;width:100%;max-width:440px;padding:24px;box-shadow:0 20px 50px rgba(0,0,0,.28);animation:dlg-pop .14s ease-out}
.dlg-icon{width:44px;height:44px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:22px;margin-bottom:12px}
.dlg-title{font-size:18px;font-weight:700;color:#111827;margin:0 0 6px}
.dlg-msg{font-size:14.5px;color:#4b5563;line-height:1.5;white-space:pre-line;margin:0}
.dlg-input{width:100%;box-sizing:border-box;margin-top:14px;padding:10px 12px;border:1px solid #cfd6e0;border-radius:10px;font-size:15px}
.dlg-input:focus{outline:2px solid #2f6fed55;border-color:#2f6fed}
.dlg-err{color:#b3261e;font-size:13px;margin-top:6px}
.dlg-row{display:flex;gap:10px;justify-content:flex-end;margin-top:22px;flex-wrap:wrap}
.dlg-btn{border:1px solid #d5dbe5;background:#fff;color:#1f2937;border-radius:10px;padding:9px 18px;font-size:14.5px;font-weight:600;cursor:pointer}
.dlg-btn:hover{background:#f3f5f8}
.dlg-btn.main{border-color:transparent;color:#fff}
.dlg-btn.main:hover{filter:brightness(.93)}
@keyframes dlg-fade{from{opacity:0}to{opacity:1}}
@keyframes dlg-pop{from{opacity:0;transform:translateY(8px) scale(.97)}to{opacity:1;transform:none}}
`

function Dialog({ o, done }) {
  const t = TONES[o.tone] || TONES.warn
  const [val, setVal] = useState(o.defaultValue || '')
  const [err, setErr] = useState('')
  const input = useRef(null)
  const ok = useRef(null)
  useEffect(() => { if (o.ask) { input.current?.focus(); input.current?.select() } else (o.tone === 'danger' && o.cancelText !== null ? null : ok.current)?.focus() }, [])   // eslint-disable-line
  const submit = () => {
    if (o.ask) {
      const v = val.trim()
      if (o.required && !v) { setErr('Please fill this in.'); return }
      if (o.minLength && v.length < o.minLength) { setErr(`Enter at least ${o.minLength} characters.`); return }
      done(v)
    } else done(true)
  }
  const cancel = () => done(o.ask ? null : false)
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') cancel(); if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA') { e.preventDefault(); submit() } }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  })
  return (
    <div className="dlg-back" onMouseDown={(e) => { if (e.target === e.currentTarget) cancel() }}>
      <div className="dlg-card" role="dialog" aria-modal="true" aria-label={o.title}>
        <div className="dlg-icon" style={{ background: t.bg, color: t.fg }}>{t.icon}</div>
        <h3 className="dlg-title">{o.title}</h3>
        {o.message && <p className="dlg-msg">{o.message}</p>}
        {o.ask && (<><input ref={input} className="dlg-input" type={o.type || 'text'} inputMode={o.inputMode} placeholder={o.placeholder || ''} value={val} aria-label={o.label || o.title}
          onChange={(e) => { setVal(e.target.value); setErr('') }} />{err && <div className="dlg-err">{err}</div>}</>)}
        <div className="dlg-row">
          {o.cancelText !== null && <button type="button" className="dlg-btn" onClick={cancel}>{o.cancelText || 'Cancel'}</button>}
          <button type="button" ref={ok} className="dlg-btn main" style={{ background: t.btn }} onClick={submit}>{o.confirmText || (o.ask ? 'Save' : 'Confirm')}</button>
        </div>
      </div>
    </div>)
}

function open(o) {
  return new Promise((resolve) => {
    const host = document.createElement('div')
    const style = document.createElement('style'); style.textContent = CSS
    host.appendChild(style)
    const mount = document.createElement('div'); host.appendChild(mount)
    document.body.appendChild(host)
    const root = createRoot(mount)
    const done = (v) => { root.unmount(); host.remove(); resolve(v) }
    root.render(<Dialog o={o} done={done} />)
  })
}
const norm = (o, d) => ({ ...d, ...(typeof o === 'string' ? { message: o } : o) })

export const confirmDialog = (o) => open(norm(o, { title: 'Please confirm', tone: 'warn' }))
export const askDialog = (o) => open(norm(o, { title: 'Enter a value', tone: 'info', ask: true, required: true }))
export const alertDialog = (o) => open(norm(o, { title: 'Notice', tone: 'info', cancelText: null, confirmText: 'OK' }))
