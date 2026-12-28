// Stock requests.
//   PBA / CRE      : see which models are in stock (no chassis numbers) and ask for one - only an available model can be requested.
//   Owner/GM/Admin : see every request and allocate a chassis, put it on order, or reject it.
import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import Layout from '../../components/Layout'
import { confirmDialog } from '../../components/Dialog'
import { Empty, Loading, errText, fmtDateTime } from '../../components/ui'
import api from '../../lib/api'
import { useAuth } from '../../lib/auth'

const ST = { PENDING: ['Pending', '#FEF3C7', '#78350F'], ALLOCATED: ['Allocated', '#D1FAE5', '#065F46'], ON_ORDER: ['On order', '#DBEAFE', '#1E3A8A'],
  REJECTED: ['Rejected', '#FEE2E2', '#991B1B'], CANCELLED: ['Cancelled', '#E2E8F0', '#475569'] }
const Badge = ({ s }) => { const x = ST[s] || ST.CANCELLED; return <span style={{ background: x[1], color: x[2], fontSize: 11, fontWeight: 700, padding: '3px 10px', borderRadius: 99 }}>{x[0]}</span> }

const CSS = `
.sr-g{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:14px;margin-bottom:22px}
.sr-m{background:#fff;border:1px solid #e6ebf2;border-radius:18px;padding:16px;box-shadow:0 6px 22px rgba(15,23,42,.04);display:flex;flex-direction:column;gap:10px}
.sr-m h4{margin:0;font-size:15px;font-weight:600}
.sr-m .fam{font-size:11px;color:#94a3b8;text-transform:uppercase;letter-spacing:.6px}
.sr-n{display:flex;gap:8px}.sr-n div{flex:1;border-radius:12px;padding:8px 10px;font-size:11px;font-weight:600}.sr-n b{display:block;font-size:20px;font-weight:700;margin-top:2px}
.sr-c{display:flex;flex-wrap:wrap;gap:6px}.sr-c span{font-size:11.5px;background:#f1f5f9;border-radius:99px;padding:3px 10px;color:#334155}
.sr-h{font-size:14px;font-weight:700;margin:6px 0 10px}
.sr-r{background:#fff;border:1px solid #e6ebf2;border-radius:16px;padding:13px 16px;margin-bottom:10px;display:flex;justify-content:space-between;gap:14px;flex-wrap:wrap;align-items:center}
.sr-r .t{font-weight:600;font-size:14px}.sr-r .s{font-size:12px;color:#64748b;margin-top:3px;line-height:1.5}
.sr-pill{border:1px solid #dbe2ec;background:#fff;border-radius:99px;padding:6px 14px;font-size:12.5px;cursor:pointer;font-family:inherit;color:#334155}
.sr-pill.on{background:#020617;color:#fff;border-color:#020617;font-weight:600}
.sr-box{position:fixed;inset:0;background:rgba(15,23,42,.38);display:flex;align-items:center;justify-content:center;padding:16px;z-index:60}
.sr-dlg{background:#fff;border-radius:20px;padding:20px;width:min(520px,100%);max-height:88vh;overflow:auto;box-shadow:0 20px 60px rgba(15,23,42,.25)}
.sr-u{display:flex;align-items:center;gap:10px;padding:9px 10px;border:1px solid #e6ebf2;border-radius:12px;margin-bottom:7px;cursor:pointer;font-size:13px}
.sr-u.on{border-color:#2563EB;background:#eff6ff}
`

function RequestDialog({ model, lead, onClose, onDone }) {
  const [color, setColor] = useState(model.colors.length === 1 ? model.colors[0].color : '')
  const [note, setNote] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const none = model.mine + model.elsewhere === 0
  const go = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true)
    try { await api.post('/stock-requests', { model_name: model.model, color: color === '*' ? '' : color, note, lead_id: lead ? Number(lead) : null }); onDone() }
    catch (ex) { setErr(errText(ex)) } finally { setBusy(false) }
  }
  return (
    <div className="sr-box" onClick={onClose}><form className="sr-dlg" onClick={(e) => e.stopPropagation()} onSubmit={go}>
      <h3 style={{ margin: '0 0 12px' }}>{none ? 'Notify GM' : 'Request'} {model.model}</h3>
      {none && <div className="hint" style={{ marginBottom: 10, background: '#FEF3C7', color: '#78350F' }}>None in stock right now. The GM will be told, and will put it on order or reply to you.</div>}
      <div className="field"><label>Colour</label>
        <select className="input" required value={color} onChange={(e) => setColor(e.target.value)}>
          <option value="">Select colour</option><option value="*">Any colour</option>
          {model.colors.map((c) => <option key={c.color} value={c.color}>{c.color} ({c.mine + c.elsewhere ? `${c.mine + c.elsewhere} available` : 'not available'})</option>)}</select></div>
      {lead && <div className="muted-note" style={{ marginBottom: 10 }}>This request will be linked to the customer's enquiry.</div>}
      <div className="field"><label>Note (optional)</label><textarea className="input" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. customer wants delivery by the 20th" /></div>
      {err && <div className="hint" style={{ background: 'var(--red-light)', color: '#7a2318', marginBottom: 10 }}>{err}</div>}
      <div style={{ display: 'flex', gap: 8 }}><button type="button" className="btn btn-outline" style={{ flex: 1 }} onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" style={{ flex: 2 }} disabled={busy || !color}>{none ? 'Send to GM' : 'Send request'}</button></div>
    </form></div>)
}

function PbaView() {
  const [sp] = useSearchParams()
  const lead = sp.get('lead')
  const [av, setAv] = useState(null)
  const [mine, setMine] = useState(null)
  const [q, setQ] = useState('')
  const [pick, setPick] = useState(null)
  const [msg, setMsg] = useState(null)
  const load = () => {
    api.get('/stock-requests/available').then((r) => setAv(r.data)).catch(() => setAv(false))
    api.get('/stock-requests').then((r) => setMine(r.data.requests)).catch(() => setMine([]))
  }
  useEffect(() => { load() }, [])
  const list = useMemo(() => (av?.models || []).filter((m) => m.model.toLowerCase().includes(q.trim().toLowerCase())), [av, q])
  if (av === null) return <Loading />
  if (av === false) return <div className="hint">Could not load the stock.</div>
  const cancel = async (r) => {
    if (!(await confirmDialog({ title: 'Cancel this request?', message: `${r.model}${r.color ? ' · ' + r.color : ''}`, confirmText: 'Cancel request', tone: 'danger' }))) return
    try { await api.post(`/stock-requests/${r.id}/cancel`); setMsg({ ok: true, text: 'Request cancelled.' }); load() } catch (e) { setMsg({ ok: false, text: errText(e) }) }
  }
  return (<>
    <style>{CSS}</style>
    {msg && <div className="hint" style={{ marginBottom: 12, background: msg.ok ? '#e3f6ec' : 'var(--red-light)', color: msg.ok ? '#0f6b3a' : '#7a2318' }}>{msg.text}</div>}
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
      <div className="muted-note">Models in stock{av.my_showrooms.length ? ` · your showroom: ${av.my_showrooms.join(', ')}` : ''}. Request a model that is available. If it is not available, tap Notify GM.</div>
      <input className="input" style={{ maxWidth: 240 }} placeholder="Search a model" value={q} onChange={(e) => setQ(e.target.value)} />
    </div>
    {!list.length ? <Empty>{av.models.length ? 'No model matches your search.' : 'No bikes are in stock right now.'}</Empty> : (
      <div className="sr-g">{list.map((m) => (
        <div className="sr-m" key={m.model}>
          <div><h4>{m.model}</h4><div className="fam">{m.family}</div></div>
          <div className="sr-n"><div style={{ background: '#D1FAE5', color: '#065F46' }}>At your showroom<b>{m.mine}</b></div>
            <div style={{ background: '#DBEAFE', color: '#1E3A8A' }}>Elsewhere<b>{m.elsewhere}</b></div></div>
          <div className="sr-c">{m.colors.map((c) => <span key={c.color}>{c.color} · {c.mine + c.elsewhere}</span>)}</div>
          {m.mine + m.elsewhere === 0
            ? <button type="button" className="btn btn-outline btn-sm" style={{ borderColor: '#ef4444', color: '#b91c1c', fontWeight: 600 }} onClick={() => { setMsg(null); setPick(m) }}>Not available · Notify GM ›</button>
            : <button type="button" className="btn btn-primary btn-sm" onClick={() => { setMsg(null); setPick(m) }}>Request this model</button>}
        </div>))}</div>)}
    <div className="sr-h">My requests</div>
    {mine === null ? <Loading /> : !mine.length ? <Empty>You have not requested any bike yet.</Empty> : mine.map((r) => (
      <div className="sr-r" key={r.id}>
        <div><div className="t">{r.model}{r.color ? ` · ${r.color}` : ''}</div>
          <div className="s">{fmtDateTime(r.created_at)}{r.customer ? ` · ${r.customer}` : ''}{r.note ? ` · ${r.note}` : ''}
            {r.decision_note ? <><br />Reply: {r.decision_note}</> : null}</div></div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><Badge s={r.status} />
          {r.status === 'PENDING' && <button type="button" className="btn btn-outline btn-sm" onClick={() => cancel(r)}>Cancel</button>}</div>
      </div>))}
    {pick && <RequestDialog model={pick} lead={lead} onClose={() => setPick(null)} onDone={() => { setPick(null); setMsg({ ok: true, text: pick && pick.mine + pick.elsewhere === 0 ? 'The GM has been told. You will be notified when it is handled.' : 'Request sent. You will be told when it is handled.' }); load() }} />}
  </>)
}

function DecideDialog({ r, onClose, onDone }) {
  const [units, setUnits] = useState(null)
  const [uid, setUid] = useState(null)
  const [note, setNote] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { api.get(`/stock-requests/${r.id}/units`).then((x) => setUnits(x.data.units)).catch(() => setUnits([])) }, [r.id])
  const act = async (action) => {
    setErr(''); setBusy(true)
    try { await api.post(`/stock-requests/${r.id}/decide`, { action, unit_id: uid, note }); onDone() } catch (e) { setErr(errText(e)) } finally { setBusy(false) }
  }
  return (
    <div className="sr-box" onClick={onClose}><div className="sr-dlg" onClick={(e) => e.stopPropagation()}>
      <h3 style={{ margin: '0 0 4px' }}>{r.model}{r.color ? ` · ${r.color}` : ''}</h3>
      <div className="muted-note" style={{ marginBottom: 12 }}>Asked by {r.requested_by}{r.branch ? ` · ${r.branch}` : ''}{r.customer ? ` · for ${r.customer}` : ''}{r.note ? ` · “${r.note}”` : ''}</div>
      <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 8 }}>Bikes that match</div>
      {units === null ? <Loading /> : !units.length ? <div className="hint">No free bike matches. You can put it on order or reject it.</div> : units.map((u) => (
        <label key={u.id} className={'sr-u' + (uid === u.id ? ' on' : '')}>
          <input type="radio" name="u" checked={uid === u.id} onChange={() => setUid(u.id)} />
          <span style={{ flex: 1 }}><b>{u.chassis_no}</b> · {u.color || '—'}</span>
          <span className="muted-note">{u.place}{u.at_requesting_showroom ? ' · same showroom' : ''}</span></label>))}
      <div className="field" style={{ marginTop: 10 }}><label>Note to the PBA (needed to reject)</label><textarea className="input" rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></div>
      {err && <div className="hint" style={{ background: 'var(--red-light)', color: '#7a2318', marginBottom: 10 }}>{err}</div>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="btn btn-primary btn-sm" disabled={busy || !uid} onClick={() => act('ALLOCATE')}>Allocate selected bike</button>
        <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => act('ON_ORDER')}>Put on order</button>
        <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => act('REJECT')}>Reject</button>
        <button type="button" className="btn btn-outline btn-sm" style={{ marginLeft: 'auto' }} onClick={onClose}>Close</button>
      </div>
    </div></div>)
}

function ManagerView() {
  const [tab, setTab] = useState('PENDING')
  const [d, setD] = useState(null)
  const [pick, setPick] = useState(null)
  const load = () => api.get('/stock-requests', { params: tab === 'ALL' ? {} : { status: tab } }).then((r) => setD(r.data)).catch(() => setD(false))
  useEffect(() => { setD(null); load() }, [tab])
  const c = d?.counts || {}
  return (<>
    <style>{CSS}</style>
    <div style={{ marginBottom: 10 }}><Link to="/stock" className="sk-link" style={{ color: '#2563EB', fontWeight: 600, fontSize: 13, textDecoration: 'none' }}>‹ Back to Stock</Link></div>
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
      {[['PENDING', 'Pending'], ['ALLOCATED', 'Allocated'], ['ON_ORDER', 'On order'], ['REJECTED', 'Rejected'], ['ALL', 'All']].map(([k, l]) => (
        <button key={k} type="button" className={'sr-pill' + (tab === k ? ' on' : '')} onClick={() => setTab(k)}>{l}{k !== 'ALL' && c[k] ? ` (${c[k]})` : ''}</button>))}
    </div>
    {d === null ? <Loading /> : d === false ? <div className="hint">Could not load the requests.</div> : !d.requests.length ? <Empty>No requests here.</Empty> : d.requests.map((r) => (
      <div className="sr-r" key={r.id}>
        <div><div className="t">{r.model}{r.color ? ` · ${r.color}` : ''}{r.status === 'PENDING' && r.in_stock === false && <span style={{ marginLeft: 8, padding: '2px 9px', borderRadius: 99, background: '#FEE2E2', color: '#991B1B', fontSize: 11.5, fontWeight: 600 }}>Not in stock</span>}</div>
          <div className="s">{r.requested_by}{r.branch ? ` · ${r.branch}` : ''}{r.customer ? ` · for ${r.customer}` : ''} · {fmtDateTime(r.created_at)}
            {r.note ? <><br />“{r.note}”</> : null}
            {r.status !== 'PENDING' ? <><br />{r.decided_by ? `by ${r.decided_by}` : ''}{r.chassis_no ? ` · chassis ${r.chassis_no}` : ''}{r.decision_note ? ` · ${r.decision_note}` : ''}</> : null}</div></div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><Badge s={r.status} />
          {r.status === 'PENDING' && <button type="button" className="btn btn-primary btn-sm" onClick={() => setPick(r)}>Decide</button>}</div>
      </div>))}
    {pick && <DecideDialog r={pick} onClose={() => setPick(null)} onDone={() => { setPick(null); load() }} />}
  </>)
}

export default function StockRequestsPage() {
  const { user } = useAuth()
  const manager = ['OWNER', 'GM', 'ADMIN'].includes(user?.role)
  return (
    <Layout title={manager ? 'STOCK REQUESTS' : 'STOCK'} sub={manager ? 'Bikes the PBAs have asked for' : 'Available models and your requests'}>
      {manager ? <ManagerView /> : <PbaView />}
    </Layout>)
}
