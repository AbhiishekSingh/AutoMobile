// Insurance "View / Update" screen (shown as its own page by InsuranceCaseTabsPage; `page` = no overlay): Details | Documents | Policy | History, all as simple tables.
// Same rules and endpoints as the full case page (InsuranceCasePage); this is the quick way to work a row of the table.
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '../../lib/api'
import { confirmDialog } from '../../components/Dialog'
import { useAuth } from '../../lib/auth'
import { Loading, fmtDate, fmtDateTime } from '../../components/ui'

const errText = (e) => e.response?.data?.detail || 'Something went wrong.'
async function openBlob(path) {
  const res = await api.get(path, { responseType: 'blob' })
  const url = URL.createObjectURL(res.data); window.open(url, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(url), 60000)
}
const inr = (v) => (v == null || v === '' ? null : `₹ ${Number(v).toLocaleString('en-IN')}`)
const ST = { PENDING: ['Pending', '#eef0f4', '#6b7686'], IN_PROGRESS: ['In progress', '#fff1d6', '#8a5a00'], COMPLETED: ['Completed', '#e3f5ea', '#17673a'] }
const PILL = { display: 'inline-block', padding: '2px 9px', borderRadius: 99, fontSize: 10.5, fontWeight: 700, marginLeft: 8 }
const CSS = `
.im-t{width:100%;border-collapse:collapse;font-size:13px;margin-bottom:8px}
.im-t td,.im-t th{border:1px solid #e2e8f0;padding:7px 10px;vertical-align:middle;text-align:left}
.im-t td.k{background:#f8fafc;color:#475569;font-weight:600;font-size:12px;width:17%}.im-t td.v{width:33%;word-break:break-word}
.im-t td.h{background:#eef2f7;font-weight:700;font-size:12px}
.im-t th{background:#f8fafc;font-size:11px;color:#64748b;text-transform:uppercase}
.im-e{width:100%;border:1.5px solid #93b4f2;border-radius:7px;padding:5px 9px;background:#fff;font:inherit;font-size:13px;box-sizing:border-box}
.im-e:disabled{background:#f1f5f9;border-color:#e2e8f0}
.im-tab{padding:8px 16px;font-size:13px;font-weight:600;border:0;background:none;cursor:pointer;color:#475569;border-bottom:2px solid transparent}
.im-tab.on{color:#2f6fe4;border-color:#2f6fe4}`

function Sec({ children, tag, tone }) {
  const c = { pba: ['#ede9fe', '#5b21b6'], ins: ['#dbeafe', '#1d4ed8'], auto: ['#e2e8f0', '#475569'] }[tone] || ['#e2e8f0', '#475569']
  return <tr><td className="h" colSpan={4}>{children}{tag && <span style={{ ...PILL, background: c[0], color: c[1] }}>{tag}</span>}</td></tr>
}
const KV = ({ cells }) => <tr>{cells.map(([k, v], i) => [<td key={'k' + i} className="k">{k}</td>, <td key={'v' + i} className="v">{v ?? '—'}</td>])}</tr>

export default function InsuranceCaseModal({ leadId, onClose, onChanged, page = false }) {
  const nav = useNavigate()
  const { user } = useAuth()
  const [c, setC] = useState(null)
  const [tab, setTab] = useState('Details')
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const [pol, setPol] = useState(null)
  const [polFile, setPolFile] = useState(null)
  const [wa, setWa] = useState([])
  const [cx, setCx] = useState(null)
  const [react, setReact] = useState(null)
  const [fix, setFix] = useState(null)
  const [replacing, setReplacing] = useState({})

  const load = useCallback(() => api.get(`/insurance/cases/${leadId}`).then((r) => {
    const d = r.data
    setC(d)
    setPol((old) => old || { policy_no: d.policy.policy_no || '', discount: d.policy.discount ?? '', premium: d.policy.premium ?? '',
      addons_text: d.policy.addons_text ?? (d.addons || []).join(', '), policy_start: d.policy.start || '', policy_expiry: d.policy.expiry || '' })
    api.get(`/leads/${leadId}/whatsapp`).then((w) => setWa(w.data.messages.filter((m) => m.kind === 'INSURANCE'))).catch(() => {})
  }).catch((e) => setMsg({ ok: false, text: errText(e) })), [leadId])
  useEffect(() => { load() }, [load])

  async function run(fn, ok, reset = false) {
    setBusy(true); setMsg(null)
    try { await fn(); setMsg({ ok: true, text: ok }); if (reset) setPol(null); await load(); onChanged && onChanged() } catch (e) { setMsg({ ok: false, text: errText(e) }) } finally { setBusy(false) }
  }
  const payload = () => ({ policy_no: pol.policy_no || null, discount: pol.discount === '' ? null : Number(pol.discount), premium: pol.premium === '' ? null : Number(pol.premium),
    addons_text: pol.addons_text || null, policy_start: pol.policy_start || null, policy_expiry: pol.policy_expiry || null })
  const savePolicy = () => run(() => api.put(`/insurance/cases/${leadId}/policy-details`, payload()), 'Saved.')
  const complete = () => run(async () => {
    await api.put(`/insurance/cases/${leadId}/policy-details`, payload())
    const fd = new FormData()
    fd.append('policy_no', pol.policy_no); fd.append('policy_start', pol.policy_start); fd.append('policy_expiry', pol.policy_expiry)
    if (pol.premium !== '') fd.append('premium', pol.premium)
    fd.append('file', polFile)
    await api.post(`/leads/${leadId}/insurance/policy`, fd, { headers: { 'Content-Type': 'multipart/form-data' } })
  }, 'Insurance completed. The PBA has been notified.')
  const upDoc = (t, file) => file && run(() => { const fd = new FormData(); fd.append('doc_type', t); fd.append('file', file); return api.post(`/insurance/cases/${leadId}/documents`, fd, { headers: { 'Content-Type': 'multipart/form-data' } }) }, 'Document uploaded.')
  const verify = () => run(() => api.post(`/insurance/cases/${leadId}/verify-documents`), 'Documents marked as verified.')
  const cancelPolicy = () => run(() => api.post(`/insurance/cases/${leadId}/cancel-policy`, { cancel_date: cx.cancel_date, remark: cx.remark,
    refund_amount: cx.refund_amount === '' ? null : Number(cx.refund_amount), refund_expected_date: cx.refund_expected_date || null }).then(() => setCx(null)), 'Policy cancelled. The refund details are saved.')
  const addNew = () => run(() => api.post(`/insurance/cases/${leadId}/new-policy`), 'The cancelled policy is saved in the history. Enter the new policy below.', true)
  const reactivate = () => run(() => api.post(`/insurance/cases/${leadId}/reactivate-policy`, { remark: react }).then(() => setReact(null)), 'Policy is active again.')
  const sendWa = () => run(() => api.post(`/leads/${leadId}/whatsapp/insurance`), 'WhatsApp request sent. See the History tab.')
  const correctNominee = () => run(() => api.post(`/insurance/cases/${leadId}/nominee-correction`, { nominee_name: fix.nominee_name, nominee_age: Number(fix.nominee_age) || 0,
    nominee_relation: fix.nominee_relation, nominee_relation_other: fix.nominee_relation === 'Other' ? fix.nominee_relation_other : null, reason: fix.reason }).then(() => setFix(null)),
    'Nominee corrected and logged.')

  const body = () => {
    if (!c || !pol) return msg ? <div className="hint">{msg.text}</div> : <Loading />
    const d = c.details || {}
    const completed = c.status === 'COMPLETED'
    const cancelled = c.policy.status === 'CANCELLED'
    const nomOk = !c.nominee.missing.length
    const allDocs = c.documents.length > 0 && c.documents.every((x) => x.uploaded)
    const verified = !!c.docs_verified?.at
    const writer = ['INSURANCE', 'ADMIN'].includes(user?.role)      // the policy boxes are the Insurance team's
    const asked = (c.addons || []).join(', ')
    const setP = (k) => (e) => setPol({ ...pol, [k]: e.target.value })
    if (tab === 'Details') {
      const sv = c.nominee
      return (<>
        <table className="im-t"><tbody>
          <Sec tag="filled by PBA" tone="pba">Customer &amp; bike</Sec>
          <KV cells={[['Customer name', c.customer_name], ['Contact no.', c.mobile]]} />
          <KV cells={[['Model', [c.model, c.color].filter(Boolean).join(' · ')], ['Pincode', d.pincode]]} />
          <KV cells={[['City', d.city], ['PAN card', d.pan_no]]} />
          <KV cells={[['HP', d.hp], ['Chassis no.', d.chassis_no]]} />
          <KV cells={[['Engine no.', d.engine_no], ["Add-on's asked", asked]]} />
          <KV cells={[['Dis. price', inr(d.dis_price)], ['Booking no.', c.booking_no]]} />
          <Sec tag="filled by PBA" tone="pba">Nominee</Sec>
          <KV cells={[['Nominee', sv.name], ['Age', sv.age]]} />
          <KV cells={[['Relationship', sv.relation === 'Other' ? `Other: ${sv.relation_other || ''}` : sv.relation],
            ['', c.can_correct_nominee && !fix
              ? <button type="button" className="btn btn-outline btn-sm" onClick={() => setFix({ nominee_name: sv.name || '', nominee_age: sv.age || '', nominee_relation: sv.relation || '', nominee_relation_other: sv.relation_other || '', reason: '' })}>Fix nominee…</button>
              : c.can_edit_details ? <button type="button" className="btn btn-outline btn-sm" onClick={() => nav(`/insurance/${leadId}/steps`)}>Edit policy type / nominee…</button> : '']]} />
          <Sec tag="automatic" tone="auto">Price</Sec>
          <KV cells={[['Price (ex-showroom)', inr(d.ex_showroom)], ['IDV (ex-showroom × 95%)', inr(d.idv)]]} />
        </tbody></table>
        {!nomOk && <div className="muted-note">Waiting for the PBA: nominee {c.nominee.missing.join(', ')}.</div>}
        {fix && (
          <div style={{ marginTop: 10, padding: 12, border: '1px solid #f3dca0', background: '#fffaf0', borderRadius: 12 }}>
            <div style={{ fontWeight: 700, marginBottom: 8 }}>Correct nominee details (needs a reason, is logged)</div>
            <table className="im-t"><tbody>
              <tr><td className="k">Nominee name</td><td className="v"><input className="im-e" value={fix.nominee_name} onChange={(e) => setFix({ ...fix, nominee_name: e.target.value })} /></td>
                <td className="k">Age</td><td className="v"><input className="im-e" type="number" min="1" max="120" value={fix.nominee_age} onChange={(e) => setFix({ ...fix, nominee_age: e.target.value })} /></td></tr>
              <tr><td className="k">Relation</td><td className="v"><select className="im-e" value={fix.nominee_relation} onChange={(e) => setFix({ ...fix, nominee_relation: e.target.value })}><option value="">Select</option>{c.options.nominee_relations.map((r) => <option key={r}>{r}</option>)}</select></td>
                <td className="k">{fix.nominee_relation === 'Other' ? 'Specify' : ''}</td><td className="v">{fix.nominee_relation === 'Other' && <input className="im-e" value={fix.nominee_relation_other} onChange={(e) => setFix({ ...fix, nominee_relation_other: e.target.value })} />}</td></tr>
              <tr><td className="k">Reason *</td><td className="v" colSpan={3}><input className="im-e" value={fix.reason} onChange={(e) => setFix({ ...fix, reason: e.target.value })} placeholder="e.g. spelling of the name was wrong" /></td></tr>
            </tbody></table>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn btn-primary btn-sm" disabled={busy || !fix.reason.trim() || !fix.nominee_name.trim() || !fix.nominee_age || !fix.nominee_relation} onClick={correctNominee}>Save correction</button>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setFix(null)}>Cancel</button></div>
          </div>)}
      </>)
    }
    if (tab === 'Documents') {
      return (<>
        <div style={{ fontWeight: 700, fontSize: 13, margin: '4px 0 6px' }}>Documents <span style={{ ...PILL, background: '#ede9fe', color: '#5b21b6' }}>uploaded by PBA</span>
          <span className="muted-note" style={{ marginLeft: 8 }}>{c.documents.filter((x) => x.uploaded).length} of {c.documents.length} received</span></div>
        {!c.policy_type && <div className="muted-note">Waiting for the PBA to choose the policy type; the documents needed depend on it.</div>}
        {c.documents.length > 0 && <table className="im-t"><thead><tr><th>Document</th><th>Status</th><th>Uploaded by</th><th style={{ textAlign: 'right' }}> </th></tr></thead><tbody>
          {c.documents.map((x) => (
            <tr key={x.doc_type}>
              <td style={{ fontWeight: 600 }}>{x.label}</td>
              <td>{x.uploaded ? <span className="badge badge-green">Received</span> : <span className="badge badge-amber">Missing</span>}</td>
              <td>{x.uploaded_by || (x.from_pba_documents ? 'PBA' : '—')}</td>
              <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                {x.uploaded && <button type="button" className="btn btn-outline btn-sm" onClick={() => openBlob(`/documents/${x.doc_id}/file`)}>View</button>}{' '}
                {c.can_edit && x.uploaded && !replacing[x.doc_type] && <button type="button" className="btn btn-outline btn-sm" onClick={() => setReplacing({ ...replacing, [x.doc_type]: true })}>Replace</button>}
                {c.can_edit && (!x.uploaded || replacing[x.doc_type]) && <input type="file" disabled={busy} accept={x.pdf_only ? '.pdf' : '.pdf,.jpg,.jpeg,.png'} style={{ maxWidth: 190 }}
                  onChange={(e) => { upDoc(x.doc_type, e.target.files?.[0]); setReplacing({ ...replacing, [x.doc_type]: false }); e.target.value = '' }} />}
              </td></tr>))}</tbody></table>}
        {c.policy_type === 'BAGIC' && <div className="muted-note">BAGIC: Aadhaar front and back must be ONE PDF.</div>}
        <div style={{ fontWeight: 700, fontSize: 13, margin: '12px 0 6px' }}>Verification</div>
        {verified
          ? <div className="hint" style={{ background: '#f0fdf4', color: '#166534' }}>✓ Documents verified by {c.docs_verified.by || '—'} · {fmtDateTime(c.docs_verified.at)}</div>
          : <>
              <div className="hint" style={{ background: '#fff7ed', color: '#9a3412', marginBottom: 8 }}>
                {!allDocs ? `${c.documents.filter((x) => !x.uploaded).length || 'Some'} document(s) are still missing.` : !nomOk ? 'The nominee details are not complete yet.' : 'Check the documents and the nominee, then confirm.'} The policy can only be saved after the documents and the nominee are checked.</div>
              {c.can_edit && <button className="btn btn-primary btn-sm" disabled={busy || !(allDocs && nomOk)} onClick={verify}>Mark documents verified</button>}
              <span className="muted-note" style={{ marginLeft: 8 }}>Uploading a document again asks for verification again.</span></>}
      </>)
    }
    if (tab === 'Policy') {
      const dis = !writer || busy
      const canComplete = !completed && verified && polFile && pol.policy_no && pol.policy_start && pol.policy_expiry
      return (<>
        {verified ? <div className="hint" style={{ background: '#f0fdf4', color: '#166534', marginBottom: 8 }}>✓ Documents verified by {c.docs_verified.by || '—'} · {fmtDateTime(c.docs_verified.at)}</div>
          : !completed && <div className="hint" style={{ background: '#fff7ed', color: '#9a3412', marginBottom: 8 }}>Verify the documents first (Documents tab). You can still save the details below as a draft.</div>}
        <table className="im-t"><tbody>
          <Sec tag="filled by Insurance" tone="ins">Policy details</Sec>
          <tr><td className="k">Policy no.</td><td className="v"><input className="im-e" disabled={dis} value={pol.policy_no} onChange={setP('policy_no')} /></td>
            <td className="k">Dis.</td><td className="v"><input className="im-e" type="number" min="0" disabled={dis} value={pol.discount} onChange={setP('discount')} /></td></tr>
          <tr><td className="k">Premium</td><td className="v"><input className="im-e" type="number" min="0" disabled={dis} value={pol.premium} onChange={setP('premium')} /></td>
            <td className="k">Add-on&apos;s</td><td className="v"><input className="im-e" disabled={dis} value={pol.addons_text} onChange={setP('addons_text')} /></td></tr>
          <tr><td className="k">Policy start date</td><td className="v"><input className="im-e" type="date" disabled={dis} value={pol.policy_start} onChange={setP('policy_start')} /></td>
            <td className="k">Policy end date</td><td className="v"><input className="im-e" type="date" disabled={dis} value={pol.policy_expiry} onChange={setP('policy_expiry')} /></td></tr>
          <tr><td className="k">Policy PDF</td><td className="v">{completed
              ? <button type="button" className="btn btn-outline btn-sm" onClick={() => openBlob(`/leads/${leadId}/insurance/policy.pdf`)}>View policy PDF</button>
              : <input type="file" accept=".pdf" disabled={dis} onChange={(e) => setPolFile(e.target.files?.[0] || null)} />}</td>
            <td className="k">Policy status</td><td className="v">{!completed ? <span className="badge badge-amber">Not issued yet</span> : cancelled ? <span className="badge badge-red">Cancelled</span> : <span className="badge badge-green">Active</span>}</td></tr>
        </tbody></table>
        {completed && cancelled && (
          <table className="im-t"><tbody><tr><td className="k">Cancelled on</td><td className="v">{fmtDate(c.policy.cancel_date)}</td><td className="k">Reason</td><td className="v">{c.policy.cancel_remark}</td></tr>
            <tr><td className="k">Refund</td><td className="v">{inr(c.policy.refund_amount) || '—'}</td><td className="k">Expected on</td><td className="v">{c.policy.refund_expected_date ? fmtDate(c.policy.refund_expected_date) : '—'}</td></tr></tbody></table>)}
        {completed && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
            {c.can_send_whatsapp && <button className="btn btn-outline btn-sm" disabled={busy} onClick={async () => { if (await confirmDialog({ title: 'Send on WhatsApp?', message: `Send the insurance PDF to ${c.customer_name} (${c.mobile}) on WhatsApp?`, confirmText: 'Send', tone: 'info' })) sendWa() }}>Send policy on WhatsApp</button>}
            {c.can_cancel_policy && !cancelled && !cx && <button type="button" className="btn btn-outline btn-sm" style={{ color: '#b3261e', borderColor: '#e8b4ae' }} onClick={() => setCx({ cancel_date: '', remark: '', refund_amount: '', refund_expected_date: '' })}>Cancel policy…</button>}
            {c.can_cancel_policy && cancelled && react === null && <button type="button" className="btn btn-outline btn-sm" onClick={() => setReact('')}>Make policy active again</button>}
            {c.can_add_new_policy && <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={async () => { if (await confirmDialog({ title: 'Add a new policy?', message: 'The cancelled policy moves to the history. Documents and nominee stay.', confirmText: 'Add new policy' })) addNew() }}>Add new policy</button>}
          </div>)}
        {react !== null && <div style={{ marginTop: 8, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <input className="input" style={{ maxWidth: 320 }} placeholder="Why is it active again? *" value={react} onChange={(e) => setReact(e.target.value)} />
          <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={reactivate}>Confirm</button>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setReact(null)}>Cancel</button></div>}
        {cx && (
          <div style={{ marginTop: 10, padding: 12, border: '1px solid #f2c9c3', borderRadius: 12, background: '#fffafa' }}>
            <div style={{ fontWeight: 700, marginBottom: 8 }}>Cancel policy {c.policy.policy_no}</div>
            <table className="im-t"><tbody>
              <tr><td className="k">Cancellation date *</td><td className="v"><input className="im-e" type="date" value={cx.cancel_date} onChange={(e) => setCx({ ...cx, cancel_date: e.target.value })} /></td>
                <td className="k">Refund amount</td><td className="v"><input className="im-e" type="number" min="0" value={cx.refund_amount} onChange={(e) => setCx({ ...cx, refund_amount: e.target.value })} /></td></tr>
              <tr><td className="k">Reason *</td><td className="v"><input className="im-e" value={cx.remark} onChange={(e) => setCx({ ...cx, remark: e.target.value })} /></td>
                <td className="k">Refund expected on</td><td className="v"><input className="im-e" type="date" value={cx.refund_expected_date} onChange={(e) => setCx({ ...cx, refund_expected_date: e.target.value })} /></td></tr>
            </tbody></table>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn btn-primary btn-sm" disabled={busy || !cx.cancel_date || !cx.remark.trim()} onClick={async () => { if (await confirmDialog({ title: 'Cancel this policy?', message: 'It will be shown as Cancelled everywhere.', confirmText: 'Yes, cancel policy', cancelText: 'Keep policy', tone: 'danger' })) cancelPolicy() }}>Confirm cancellation</button>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setCx(null)}>Keep policy active</button></div>
          </div>)}
        {writer && (
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
            <button className="btn btn-outline" onClick={onClose}>Cancel</button>
            <button className="btn btn-primary" disabled={busy} onClick={savePolicy}>Save</button>
            {!completed && <button className="btn btn-primary" style={{ background: '#16a34a', borderColor: '#16a34a' }} disabled={busy || !canComplete}
              title={canComplete ? '' : 'Needs verified documents, policy no., start and end dates and the policy PDF'} onClick={complete}>Save &amp; mark completed</button>}
          </div>)}
      </>)
    }
    // History
    return (<>
      <div style={{ fontWeight: 700, fontSize: 13, margin: '4px 0 6px' }}>Previous policies <span className="muted-note">(cancelled and replaced)</span></div>
      {(c.previous_policies || []).length === 0 ? <div className="muted-note" style={{ marginBottom: 8 }}>No earlier policy.</div> :
        <table className="im-t"><thead><tr><th>Policy no.</th><th>Company</th><th>Cancelled on</th><th>Reason</th><th>Refund</th><th></th></tr></thead><tbody>
          {c.previous_policies.map((h) => (
            <tr key={h.id}><td style={{ fontWeight: 600 }}>{h.policy_no}</td><td>{h.company}</td><td>{fmtDate(h.cancel_date)}</td><td>{h.cancel_remark}</td>
              <td>{inr(h.refund_amount) || '—'}{h.refund_expected_date ? ` · expected ${fmtDate(h.refund_expected_date)}` : ''}</td>
              <td>{h.has_pdf && <button type="button" className="btn btn-outline btn-sm" onClick={() => openBlob(`/insurance/cases/${leadId}/previous-policies/${h.id}/pdf`)}>PDF</button>}</td></tr>))}</tbody></table>}
      {(c.nominee_corrections || []).length > 0 && <>
        <div style={{ fontWeight: 700, fontSize: 13, margin: '10px 0 6px' }}>Nominee corrections after the policy</div>
        <table className="im-t"><thead><tr><th>Date</th><th>By</th><th>Reason</th></tr></thead><tbody>
          {c.nominee_corrections.map((x, i) => <tr key={i}><td>{fmtDateTime(x.at)}</td><td>{x.by || '—'}</td><td>{x.reason}</td></tr>)}</tbody></table></>}
      <div style={{ fontWeight: 700, fontSize: 13, margin: '10px 0 6px' }}>WhatsApp log</div>
      {wa.length === 0 ? <div className="muted-note">Nothing sent yet.</div> :
        <table className="im-t"><thead><tr><th>Sent</th><th>To</th><th>Status</th><th>Sent by</th><th>Reason</th></tr></thead><tbody>
          {wa.map((m) => <tr key={m.id}><td>{fmtDateTime(m.at)}</td><td>{m.to}</td><td>{m.status}</td><td>{m.by || '—'}</td><td>{m.error || '—'}</td></tr>)}</tbody></table>}
    </>)
  }

  const st = c ? (ST[c.status] || ST.PENDING) : null
  const inner = (<>
      <style>{CSS}</style>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h3 style={{ margin: 0, fontSize: 17 }}>{c?.customer_name || 'Insurance'} <span className="muted-note" style={{ fontWeight: 500, fontSize: 12.5 }}>{c ? `· Sr. no. ${c.sr_no} · ${c.branch || '—'} · ${c.company || 'policy type not chosen'} · ${c.customer_type === 'MBO' ? 'MBO' : c.customer_type ? 'Customer' : '—'}` : ''}</span></h3>
          </div>
          {st && <span style={{ ...PILL, background: st[1], color: st[2], fontSize: 11.5 }}>{st[0]}</span>}
          {!page && <button className="btn btn-outline btn-sm" onClick={onClose}>✕ Close</button>}
        </div>
        <div style={{ display: 'flex', gap: 4, borderBottom: '1px solid #e5e7eb', margin: '10px 0 10px' }}>
          {['Details', 'Documents', 'Policy', 'History'].map((t) => <button key={t} type="button" className={'im-tab' + (tab === t ? ' on' : '')} onClick={() => setTab(t)}>{t}</button>)}
        </div>
        {msg && <div className="hint" style={{ marginBottom: 10, ...(msg.ok ? { background: '#e3f6ec', color: '#0f6b3a' } : { background: 'var(--red-light, #fdeded)', color: '#7a2318' }) }}>{msg.ok ? '✓ ' : '✕ '}{msg.text}</div>}
        {body()}
  </>)
  if (page) return <div className="card" style={{ padding: '16px 20px' }}>{inner}</div>
  return (
    <div className="modal-overlay open" style={{ zIndex: 1000 }} onClick={onClose}>
      <div className="modal-box" style={{ maxWidth: 900, width: '96%', maxHeight: '92vh', overflowY: 'auto', borderRadius: 18, padding: '16px 20px' }} onClick={(e) => e.stopPropagation()}>
        {inner}
      </div>
    </div>
  )
}
