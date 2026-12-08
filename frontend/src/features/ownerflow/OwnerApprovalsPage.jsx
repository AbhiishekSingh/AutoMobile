// Owner approvals — one row per customer with the minimum details. Approve / Reject are in the row;
// "View more" opens everything else (details / journey / remarks) under the row. Reject always asks for a remark.
import { confirmDialog } from '../../components/Dialog'
import { Fragment, useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '../../lib/api'
import Layout from '../../components/Layout'
import { Empty, Loading, errText, fmtDateTime } from '../../components/ui'
import { JourneySteps } from './JourneyBar'
import { CSS } from '../stock/VehicleStockPanel'
import { useAuth } from '../../lib/auth'

const rupees = (v) => (v === null || v === undefined || v === '') ? '—' : `₹ ${Number(v).toLocaleString('en-IN')}`
const TONE = { PENDING: ['#fff4d6', '#8a5a00'], APPROVED: ['#e3f5ea', '#17673a'], REJECTED: ['#fde7e7', '#a52a2a'] }
const Chip = ({ s }) => (<span style={{ background: TONE[s][0], color: TONE[s][1], borderRadius: 999, padding: '2px 10px', fontSize: 12, fontWeight: 600 }}>{s[0] + s.slice(1).toLowerCase()}</span>)
const ago = (t) => { const m = Math.max(0, Math.round((Date.now() - new Date(t + (String(t).endsWith('Z') || /[+-]\d\d:\d\d$/.test(t) ? '' : '+05:30')).getTime()) / 60000))
  return m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago` }
const shortBranch = (b) => (b ? b.replace(/^\s*S\.?\s*K\.?\s*KTM\s*/i, '').trim() || b : '—')
const TAG = { INITIAL: ['Initial', '#e3edff', '#1d4ed8'], FINAL: ['Final', '#efe3ff', '#7e22ce'], SPECIAL: ['Special case', '#ffe9d2', '#b45309'] }
const StageTag = ({ s }) => { const t = TAG[s] || [s, '#eee', '#333']; return <span className="vs-pill" style={{ background: t[1], color: t[2], padding: '2px 10px', fontSize: 11.5 }}>{t[0]}</span> }
const KV = ({ rows }) => (<table style={{ width: '100%', borderCollapse: 'collapse' }}><tbody>{rows.map(([k, v]) => (
  <tr key={k} style={{ borderBottom: '1px solid #eef0f3' }}><td className="muted-note" style={{ padding: '9px 0', width: 190 }}>{k}</td><td style={{ fontWeight: 500 }}>{v ?? '—'}</td></tr>))}</tbody></table>)
const YN = ({ label, value, onChange }) => (
  <div><div className="muted-note">{label}</div><div style={{ display: 'flex', gap: 6 }}>{[[true, 'YES'], [false, 'NO']].map(([v, l]) => (
    <button type="button" key={l} onClick={() => onChange(v)} className={'btn btn-sm ' + (value === v ? 'btn-primary' : 'btn-outline')}>{l}</button>))}</div></div>)

function Panel({ item, mode, onDone, onClose }) {
  const nav = useNavigate()
  const [tab, setTab] = useState('details')
  const [d, setD] = useState(null)
  const [j, setJ] = useState(null)
  const initial = item.stage === 'INITIAL'
  const [price, setPrice] = useState(item.discounted_price || item.on_road_price || '')
  const [cp, setCp] = useState(true)
  const [atw, setAtw] = useState(!!item.atw_quoted)
  const [remark, setRemark] = useState('')
  const rejecting = mode === 'reject'
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (mode !== 'more') return; setD(null); setJ(null); setTab('details'); setErr(''); setRemark(''); setPrice(item.discounted_price || item.on_road_price || ''); setAtw(!!item.atw_quoted)
    api.get(`/leads/${item.lead_id}/owner-flow`).then((r) => setD(r.data)).catch(() => setD(false))
    api.get(`/leads/${item.lead_id}/journey`).then((r) => setJ(r.data)).catch(() => setJ(false)) }, [item.lead_id, item.stage, item.round, mode])
  async function doRevoke(override) {
    setErr('')
    if (remark.trim().length < 3) { setErr('Write the reason for taking this decision back.'); return }
    setBusy(true)
    try {
      await api.post(`/leads/${item.lead_id}/owner-flow/${item.stage.toLowerCase()}/revoke`, { reason: remark, override: !!override })
      onDone('Taken back - ' + item.customer_name + ' is waiting for a new decision')
    } catch (e) {
      if (e.response?.status === 409 && (await confirmDialog({ title: 'Work has already been done', message: errText(e) + '\n\nTake the approval back anyway?', confirmText: 'Take back anyway', tone: 'danger' }))) { setBusy(false); return doRevoke(true) }
      setErr(errText(e))
    } finally { setBusy(false) }
  }
  async function send(approve) {
    setErr('')
    if (!approve && !remark.trim()) { setErr('Please write the reason for rejection in the box, then press "Confirm reject".'); return }
    if (approve && initial && !(Number(price) > 0)) { setErr('Enter the approved discounted price first.'); return }
    setBusy(true)
    const special = item.stage === 'SPECIAL'
    const url = special ? `/leads/${item.lead_id}/approval/decision` : `/leads/${item.lead_id}/owner-flow/${initial ? 'initial' : 'final'}/decision`
    try {
      await api.post(url, special ? { approve, note: remark } : initial ? { approve, discounted_price: approve ? Number(price) : null, customer_processing: approve ? cp : null, atw_allowed: approve ? atw : null, remark }
                                  : { approve, remark })
      onDone(approve ? 'Approved' : 'Rejected — the PBA has been notified')
    } catch (e) { setErr(errText(e)) } finally { setBusy(false) }
  }
  async function openPolicy() {
    try { const res = await api.get(`/leads/${item.lead_id}/insurance/policy.pdf`, { responseType: 'blob' })
      const url = URL.createObjectURL(res.data); window.open(url, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(url), 60000)
    } catch { setErr('Could not open the policy.') } }
  const pending = item.status === 'PENDING'
  const P = d && d.payment
  const checks = d ? [['Payment ' + (P.kind === 'DOWN_PAYMENT' ? '(down payment)' : '(full)') + ' received', P.ok], ['All customer documents uploaded', d.documents.ok],
                      ['Insurance policy uploaded', !!d.insurance?.has_pdf]] : []
  return (
    <div style={{ background: '#f8fafc', borderRadius: 12, margin: '2px 0 6px', border: '1px solid #e6ebf1' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 18px', borderBottom: mode === 'more' ? '1px solid #eef0f3' : 0 }}>
        <div className="muted-note">{item.enquiry_no} · {item.mobile}{item.city ? ' · ' + item.city : ''} · requested by {item.pba} · {ago(item.since)}{item.round > 1 ? ` · round ${item.round}` : ''}</div>
        <div style={{ display: 'flex', gap: 8 }}>{mode === 'more' && <button className="btn btn-sm btn-outline" onClick={() => nav(`/handoff/${item.lead_id}`)}>Open full file</button>}
          <button className="btn btn-sm btn-outline" onClick={onClose}>Close</button></div>
      </div>
      {mode === 'revoke' && (
        <div style={{ padding: '4px 18px 16px' }}>
          <div style={{ color: '#b3261e', fontWeight: 600, fontSize: 13 }}>Why is this {item.status.toLowerCase()} decision being taken back? (required)</div>
          <input className="input" autoFocus value={remark} onChange={(e) => { setRemark(e.target.value); setErr('') }} placeholder="e.g. Approved by mistake - wrong customer"
            style={{ margin: '6px 0 8px', ...(err ? { borderColor: '#d64545', background: '#fff5f5' } : {}) }} />
          <button className="btn btn-sm" style={{ background: '#d64545', color: '#fff' }} disabled={busy} onClick={() => doRevoke(false)}>Confirm take back</button>
          {err && <div className="hint" style={{ marginTop: 8, background: 'var(--red-light)', color: '#7a2318' }}>{err}</div>}
        </div>)}
      {mode !== 'more' && mode !== 'revoke' && pending && (
        <div style={{ padding: '4px 18px 16px' }}>
          {mode === 'approve' && initial && (<div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 12 }}>
            <div><div className="muted-note">Approved discounted price (₹)</div><input className="input" type="number" style={{ width: 180 }} value={price} onChange={(e) => setPrice(e.target.value)} /></div>
            <YN label="ATW (10-yr warranty)" value={atw} onChange={setAtw} /></div>)}
          {mode === 'approve' && (<div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <button className="btn btn-primary" disabled={busy} onClick={() => send(true)}>✓ Confirm {initial ? 'approve' : 'final approve'}</button>
</div>)}
          {rejecting && (<div><div style={{ color: '#b3261e', fontWeight: 600, fontSize: 13 }}>Reason for rejection (required)</div>
            <input className="input" autoFocus value={remark} onChange={(e) => { setRemark(e.target.value); setErr('') }} placeholder="e.g. Discount too high — maximum ₹ 5,000"
              style={{ margin: '6px 0 8px', ...(err ? { borderColor: '#d64545', background: '#fff5f5' } : {}) }} />
            <button className="btn btn-sm" style={{ background: '#d64545', color: '#fff' }} disabled={busy} onClick={() => send(false)}>Confirm reject</button></div>)}
          {err && <div className="hint" style={{ marginTop: 8, background: 'var(--red-light)', color: '#7a2318' }}>{err}</div>}
        </div>)}
      {mode === 'more' && (<>
      <div style={{ display: 'flex', gap: 22, padding: '0 20px', borderBottom: '1px solid #eef0f3' }}>
        {[['details', 'Details'], ['journey', 'Journey'], ['remarks', 'Remarks']].map(([k, l]) => (
          <div key={k} onClick={() => setTab(k)} style={{ padding: '12px 0', cursor: 'pointer', fontWeight: 600, color: tab === k ? '#2f6fed' : '#6b7480', borderBottom: tab === k ? '2px solid #2f6fed' : '2px solid transparent' }}>{l}</div>))}
      </div>
      <div style={{ padding: 20 }}>
        {d === null && <Loading />}
        {d && tab === 'details' && (<>
          <KV rows={[['Bike', `${d.model || ''} ${d.color || ''}`], ['Bike price (on-road)', rupees(d.bike_price)],
            ['Discounted price', rupees(d.discounted_price)], ['Payment', P.is_emi ? `EMI · down payment ${rupees(P.required)}${P.finance_bank ? ' · ' + P.finance_bank : ''}` : 'Cash'],
            ['Paid by customer', rupees(P.paid_by_customer)], ['Finance disbursed', rupees(P.finance_received)], ['Outstanding', rupees(P.outstanding)],
            ['ATW (10-yr warranty)', d.atw.quoted ? (d.atw.status ? d.atw.status.toLowerCase() : 'asked') : 'Not quoted'],
            ['Branch / PBA', `${d.branch || '—'} / ${d.pba || '—'}`], ['RTO', d.rto ? d.rto.status.toLowerCase() : 'Not yet']]} />
          {!initial && (<div style={{ background: '#e8f6ee', borderRadius: 10, padding: 14, marginTop: 16 }}>
            <div style={{ fontWeight: 700, color: '#17673a', marginBottom: 8 }}>Readiness checks</div>
            {checks.map(([l, ok]) => (<div key={l} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '3px 0' }}>
              <span style={{ width: 20, height: 20, borderRadius: 10, background: ok ? '#1f8a4c' : '#d64545', color: '#fff', textAlign: 'center', fontSize: 12, lineHeight: '20px' }}>{ok ? '✓' : '✕'}</span>{l}</div>))}
            {!d.documents.ok && <div className="muted-note">Missing: {d.documents.missing.join(', ')}</div>}
            {d.insurance?.has_pdf && <button className="btn btn-sm btn-outline" style={{ marginTop: 8 }} onClick={openPolicy}>View policy PDF</button>}
          </div>)}
        </>)}
        {tab === 'journey' && (j ? <JourneySteps j={j} vertical /> : <Loading />)}
        {d && tab === 'remarks' && (<KV rows={[
          ['Initial approval', d.initial ? `${d.initial.status.toLowerCase()}${d.initial.decided_by ? ' by ' + d.initial.decided_by + ' · ' + fmtDateTime(d.initial.decided_at) : ''}` : '—'],
          ['Initial remark', d.initial?.remark], ['Customer processing', d.initial?.customer_processing == null ? '—' : d.initial.customer_processing ? 'YES' : 'NO'],
          ['ATW decision', d.initial?.atw_allowed == null ? '—' : d.initial.atw_allowed ? 'YES' : 'NO'],
          ['Final approval', d.final ? `${d.final.status.toLowerCase()}${d.final.decided_by ? ' by ' + d.final.decided_by + ' · ' + fmtDateTime(d.final.decided_at) : ''}` : '—'],
          ['Final remark', d.final?.remark]]} />)}
      </div>
      </>)}
    </div>
  )
}

export default function OwnerApprovalsPage() {
  const nav = useNavigate()
  const { user } = useAuth()
  const isOwner = user?.role === 'OWNER'
  const [, setTick] = useState(0)
  useEffect(() => { const t = setInterval(() => setTick((n) => n + 1), 15000); return () => clearInterval(t) }, [])
  const utc = (t) => new Date(t + (String(t).endsWith('Z') || /[+-]\d\d:\d\d$/.test(t) ? '' : '+05:30')).getTime()
  const undoLeft = (c) => (isOwner && c.status !== 'PENDING' && c.decided_at && c.decided_by === user?.full_name ? Math.max(0, 120 - Math.round((Date.now() - utc(c.decided_at)) / 1000)) : 0)
  const [status, setStatus] = useState('PENDING')
  const [stage, setStage] = useState('ALL')
  const [page, setPage] = useState(1)
  const [d, setD] = useState(null)
  const [open, setOpen] = useState(null)
  const [ed, setEd] = useState({})                       // per-row inputs: { [key]: { price, atw } }
  const [busyKey, setBusyKey] = useState(null)
  const val = (c, key) => ({ price: c.discounted_price || c.on_road_price || '', atw: !!c.atw_quoted, ...(ed[key] || {}) })
  async function undo(c, key) {
    setBusyKey(key)
    try { await api.post(`/leads/${c.lead_id}/owner-flow/${c.stage.toLowerCase()}/revoke`, { undo: true }); setFlash('Undone - ' + c.customer_name + ' is back in Pending'); load() }
    catch (e) { setFlash(errText(e)) } finally { setBusyKey(null) }
  }
  async function approve(c, key) {
    const v = val(c, key), initial = c.stage === 'INITIAL', special = c.stage === 'SPECIAL'
    if (initial && !(Number(v.price) > 0)) { setFlash('Enter the discounted price for ' + c.customer_name + ' first.'); return }
    const what = special ? 'Approve the special case request' : initial ? `Approve at ${rupees(v.price)}, ATW ${v.atw ? 'YES' : 'NO'}` : 'Give the final approval'
    if (!(await confirmDialog({ title: special ? 'Approve special case?' : initial ? 'Approve initial approval?' : 'Give final approval?', message: `${what} for ${c.customer_name}?`, confirmText: 'Yes, approve', tone: 'warn' }))) return
    setBusyKey(key)
    try {
      await api.post(special ? `/leads/${c.lead_id}/approval/decision` : `/leads/${c.lead_id}/owner-flow/${initial ? 'initial' : 'final'}/decision`,
        special ? { approve: true, note: '' } : initial ? { approve: true, discounted_price: Number(v.price), customer_processing: true, atw_allowed: v.atw, remark: '' } : { approve: true, remark: '' })
      setFlash('Approved - ' + c.customer_name); load()
    } catch (e) { setFlash(errText(e)) } finally { setBusyKey(null) }
  }
  const [flash, setFlash] = useState('')
  const load = useCallback(() => { api.get('/owner-flow/approvals', { params: { stage, status, page } }).then((r) => {
    setD(r.data) })
    .catch(() => setD({ rows: [], total: 0, page_size: 20, counts: {} })) }, [stage, status, page])
  useEffect(() => { setD(null); load() }, [load])
  const pages = d ? Math.max(1, Math.ceil(d.total / d.page_size)) : 1
  const Pill = ({ on, onClick, children }) => (<button className={'btn btn-sm ' + (on ? 'btn-primary' : 'btn-outline')} style={{ borderRadius: 999 }} onClick={onClick}>{children}</button>)
  return (
    <Layout title="Approvals" sub="Approve or reject from the list — View more for the full details">
      <style>{CSS + '.ap-table th,.ap-table td{padding-left:8px!important;padding-right:8px!important}.ap-table .btn-sm{padding:6px 10px}'}</style>
      <div style={{ display: 'flex', gap: 8, marginBottom: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <span className="badge badge-amber">My queue {d?.counts?.PENDING ?? '…'}</span>
        {[['PENDING', 'Pending'], ['APPROVED', 'Approved'], ['REJECTED', 'Rejected'], ['ALL', 'All']].map(([k, l]) => (
          <Pill key={k} on={status === k} onClick={() => { setStatus(k); setPage(1) }}>{l}</Pill>))}
        <span style={{ width: 12 }} />
        {[['ALL', 'All types'], ['INITIAL', 'Initial'], ['FINAL', 'Final'], ['SPECIAL', 'Special case']].map(([k, l]) => (<Pill key={k} on={stage === k} onClick={() => { setStage(k); setPage(1) }}>{l}</Pill>))}
        <button className="btn btn-sm btn-outline" onClick={() => nav('/owner/other')}>Other requests</button>
      </div>
      {flash && <div className="hint" style={{ marginBottom: 12 }}>{flash}</div>}
      {d === null && <Loading />}
      {d && d.rows.length === 0 && <Empty>Nothing here.</Empty>}
      {d && d.rows.length > 0 && (<div className="card"><div className="card-pad"><div className="vs-wrap">
        <table className="vs-table ap-table" style={{ width: '100%' }}>
          <thead><tr><th style={{ width: '20%' }}>Customer</th><th>Bike</th><th>Branch</th><th>Status</th><th style={{ textAlign: 'right' }}>Bike price</th><th>Discounted price</th><th>ATW</th><th style={{ textAlign: 'right' }}>Action</th></tr></thead>
          <tbody>{d.rows.map((c) => { const key = c.lead_id + c.stage; const o = open && open.key === key ? open.mode : null
            return (<Fragment key={key}>
              <tr className={o ? 'vs-sel' : ''}>
                <td><b>{c.customer_name}</b><span className="vs-sub" style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 4 }}><StageTag s={c.stage} />{c.enquiry_no}</span></td>
                <td className="vs-nw">{c.model || '—'}</td><td className="vs-nw">{shortBranch(c.branch)}</td><td className="vs-nw"><Chip s={c.status} /></td>
                <td className="vs-nw" style={{ textAlign: 'right' }}>{rupees(c.on_road_price)}</td>
                <td className="vs-nw">{c.status === 'PENDING' && c.stage === 'INITIAL'
                  ? <input className="input" type="number" min="0" style={{ width: 105, padding: '6px 8px' }} value={val(c, key).price} onChange={(e) => setEd({ ...ed, [key]: { ...val(c, key), price: e.target.value } })} />
                  : c.stage === 'SPECIAL' ? <span style={{ whiteSpace: 'normal', fontSize: 12.5, color: '#64748b' }}>{(c.items || []).join(', ') || '—'}</span> : rupees(c.discounted_price)}</td>
                <td className="vs-nw">{c.status === 'PENDING' && c.stage === 'INITIAL'
                  ? <span style={{ display: 'inline-flex', gap: 4 }}>{[[true, 'YES'], [false, 'NO']].map(([b, l]) => (
                    <button type="button" key={l} className={'btn btn-sm ' + (val(c, key).atw === b ? 'btn-primary' : 'btn-outline')} style={{ padding: '4px 8px' }}
                      onClick={() => setEd({ ...ed, [key]: { ...val(c, key), atw: b } })}>{l}</button>))}</span>
                  : '—'}</td>
                <td className="vs-nw" style={{ textAlign: 'right' }}>
                  {c.status === 'PENDING' && isOwner && <><button className="btn btn-primary btn-sm" disabled={busyKey === key} onClick={() => approve(c, key)}>✓ Approve</button>
                    <button className="btn btn-outline btn-sm" style={{ marginLeft: 6, color: '#c0392b', borderColor: '#e3a5a0' }} onClick={() => setOpen({ key, mode: 'reject' })}>✕ Reject</button></>}
                  {c.status !== 'PENDING' && undoLeft(c) > 0 && <button className="btn btn-outline btn-sm" disabled={busyKey === key} onClick={() => undo(c, key)}>↶ Undo ({Math.floor(undoLeft(c) / 60)}:{String(undoLeft(c) % 60).padStart(2, '0')})</button>}
                  {c.status !== 'PENDING' && undoLeft(c) === 0 && <button className="btn btn-outline btn-sm" onClick={() => setOpen(o === 'revoke' ? null : { key, mode: 'revoke' })}>Revoke</button>}
                  <button className="btn btn-outline btn-sm" title="Open full file" aria-label="Open full file" style={{ marginLeft: 6, padding: '4px 9px' }} onClick={() => nav(`/handoff/${c.lead_id}`)}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></svg></button></td></tr>
              {o && <tr><td colSpan={8} style={{ padding: '0 6px 8px', whiteSpace: 'normal' }}>
                <Panel item={c} mode={o} onClose={() => setOpen(null)} onDone={(m) => { setFlash(m); setOpen(null); load() }} /></td></tr>}
            </Fragment>) })}</tbody></table></div>
        {pages > 1 && (<div style={{ display: 'flex', gap: 8, justifyContent: 'center', alignItems: 'center', marginTop: 12 }}>
          <button className="btn btn-sm btn-outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Prev</button>
          <span className="muted-note">{page}/{pages}</span>
          <button className="btn btn-sm btn-outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button></div>)}
      </div></div>)}
    </Layout>
  )
}
