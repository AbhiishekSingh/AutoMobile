import { confirmDialog } from '../../components/Dialog'
import { useEffect, useRef, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import Layout from '../../components/Layout'
import { flat } from '../../components/KV'
import { Empty, Loading, fmtDate, fmtTime, fmtDateTime, errText } from '../../components/ui'
import QuotationForm from '../quotations/QuotationForm'
import DocumentsHub from '../documents/DocumentsHub'
import PaymentSection from '../payments/PaymentSection'
import HandoffPanel from '../handoffs/HandoffPanel'
import Tabs, { Tab } from '../../components/Tabs'
import JourneyBar from '../ownerflow/JourneyBar'
import OwnerFlowCard from '../ownerflow/OwnerFlowCard'
import WhatsAppPanel from '../whatsapp/WhatsAppPanel'
import AssignmentCard from './AssignmentCard'
import FinalReviewCard from '../cre/FinalReviewCard'
import api from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { isSales } from '../../lib/roles'

// ---- icon helper ----
function Ico({ src, w = 16, h = 16, alt = '' }) {
  return <img src={`/image/${src}`} width={w} height={h} alt={alt} style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }} />
}

// ---- badge colour helpers ----
function oppClass(name) {
  const n = (name || '').toUpperCase()
  // current Opportunity Status list
  if (n.includes('BOOKING DONE') || n === 'DELIVERED' || n.includes('TEST RIDE COMPLETED')) return 'badge-green'
  if (n.includes('TEST RIDE BOOKED') || n.includes('OPEN LEAD')) return 'badge-sky'
  if (n.includes('CALL LATER')) return 'badge-amber'
  if (n.includes('RINGING') || n.includes('INCOMING OFF')) return 'badge-purple'
  if (n.includes('FALSE ENQUIRY')) return 'badge-red'
  if (n.includes('CASUAL') || n.includes('PLAN DROPPED') || n.includes('NO POTENTIAL')) return 'badge-gray'
  // older / imported values (kept so history still looks right)
  if (n.includes('HOT') || n.includes('LOST')) return 'badge-red'
  if (n.includes('WARM')) return 'badge-amber'
  if (n.includes('BOOKING') || n.includes('DELIVERED') || n.includes('DELIVERY')) return 'badge-green'
  if (n.includes('COLD') || n.includes('FUTURE')) return 'badge-sky'
  if (n.includes('DEAD') || n.includes('CLOSED')) return 'badge-gray'
  return 'badge-gray'
}
function dispClass(name) {
  const n = (name || '').toUpperCase()
  // current Follow-up Disposition list
  if (n.includes('SATISFIED') || n.includes('SATISFACTION') || n.includes('PRAISE')) return 'badge-green'
  if (n.includes('ISSUE') || n.includes('CONCERN') || n.includes('ESCALATED')) return 'badge-red'
  if (n.includes('NOT IN STOCK') || n.includes('BUDGET')) return 'badge-amber'
  if (n.includes('FUTURE')) return 'badge-sky'
  if (n.includes('PLANNING')) return 'badge-green'
  // older / imported values (kept so history still looks right)
  if (n.includes('RINGING')) return 'badge-purple'
  if (n.includes('BOOKING')) return 'badge-green'
  if (n.includes('TEST RIDE')) return 'badge-sky'
  if (n.includes('INCORRECT') || n.includes('SWITCH OFF') || n.includes('CANCEL')) return 'badge-red'
  return 'badge-sky'
}
const Badge = ({ name, kind }) =>
  name ? <span className={'badge ' + (kind === 'disp' ? dispClass(name) : oppClass(name))}>{name}</span>
       : <span style={{ color: '#94A3B8' }}>—</span>

// "full_name" -> "Full Name", for readable audit-log field labels.
const fieldLabel = (f) => f.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())

// Convert an IST-naive ISO string to a datetime-local input value (YYYY-MM-DDTHH:MM).
const toInput = (iso) => (iso ? String(iso).replace(' ', 'T').slice(0, 16) : '')

// ---- Next Follow-up Date window: from now up to the end of the 15th day ----
// Must match FOLLOWUP_MAX_DAYS in app/modules/leads/service.py (the server
// checks the same rule). All values are IST wall-clock "YYYY-MM-DDTHH:MM",
// computed without relying on the computer's own timezone setting.
const FOLLOWUP_MAX_DAYS = 15
const IST_OFFSET_MS = 330 * 60 * 1000
const istInputAt = (ms) => new Date(ms + IST_OFFSET_MS).toISOString().slice(0, 16)
function followupLimits() {
  const now = Date.now()
  const today = istInputAt(now).slice(0, 10)
  const lastDay = new Date(Date.parse(`${today}T00:00:00Z`) + FOLLOWUP_MAX_DAYS * 86400000)
    .toISOString().slice(0, 10)
  return { min: istInputAt(now), max: `${lastDay}T23:59`, lastDay }
}
// '' if OK, otherwise a message to show. 5 minutes' grace for a form that's
// been open a little while.
function followupError(value) {
  if (!value) return ''
  const { max, lastDay } = followupLimits()
  if (value < istInputAt(Date.now() - 5 * 60 * 1000)) return "Next Follow-up Date can't be in the past"
  if (value > max) {
    const d = new Date(`${lastDay}T00:00:00Z`).toLocaleDateString('en-IN', { timeZone: 'UTC', day: '2-digit', month: 'short', year: 'numeric' })
    return `Next Follow-up Date must be within the next ${FOLLOWUP_MAX_DAYS} days (up to ${d})`
  }
  return ''
}

// Editable field as a key-value pair of table cells: shows the read value, or an input/select when `editing`.
// (icon prop is kept so callers do not change, but the clean table layout has no icons)
function EField({ label, editing, display, value, onChange, type = 'text', options, valueClass = '', min, max }) {
  return (
    <>
      <td className="k">{label}</td>
      <td className={'v ' + valueClass}>
        {editing ? (
          options ? (
            <select className="input" value={value ?? ''} onChange={onChange}>
              <option value="">— select —</option>
              {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          ) : (
            <input className="input" type={type} value={value ?? ''} onChange={onChange} min={min} max={max} />
          )
        ) : (display ?? '—')}
      </td>
    </>
  )
}

// Lays the EField pairs out as a 4-column key-value table: key | value | key | value.
function FieldTable({ children }) {
  const kids = flat(children).filter(Boolean), rows = []
  for (let i = 0; i < kids.length; i += 2) rows.push([kids[i], kids[i + 1]])
  return (
    <div className="kv-wrap">
      <table className="kv" style={{ marginBottom: 0 }}>
        <colgroup><col style={{ width: '20%' }} /><col style={{ width: '30%' }} /><col style={{ width: '20%' }} /><col style={{ width: '30%' }} /></colgroup>
        <tbody>{rows.map((r, i) => (
          <tr key={i}>{r[0]}{r[1] || (<><td className="k" /><td className="v" /></>)}</tr>))}
        </tbody>
      </table>
    </div>
  )
}

// Section header with edit / save / cancel controls.
function SecHead({ title, section, editing, onEdit, onSave, onCancel }) {
  const isEditing = editing === section
  return (
    <div className="sec-head" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 0 }}>
      <h3 className="sec-title">{title}</h3>
      {isEditing ? (
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-outline btn-sm" onClick={onCancel}>Cancel</button>
          <button className="btn btn-primary btn-sm" onClick={onSave}>Save</button>
        </div>
      ) : (
        <button className="btn btn-outline btn-sm" onClick={() => onEdit(section)} title="Edit this section"
          disabled={editing && editing !== section}><Ico src="Edit.png" w={13} h={13} alt="edit" /> Edit</button>
          // disabled={editing && editing !== section}>✏️ Edit</button>
      )}
    </div>
  )
}

const quotationStatusClass = (s) => ({
  DRAFT: 'badge-gray', SHARED: 'badge-sky', ACCEPTED: 'badge-green',
  EXPIRED: 'badge-amber', REJECTED: 'badge-red',
}[s] || 'badge-gray')

// A message shown right where it belongs (the form / section it is about), red for errors, scrolled into view.
function Note({ box, area }) {
  const ref = useRef(null)
  const show = box.area === area && !!box.text
  useEffect(() => { if (show && !box.ok && ref.current) ref.current.scrollIntoView({ block: 'center', behavior: 'smooth' }) }, [show, box.text])   // eslint-disable-line
  if (!show) return null
  return (<div ref={ref} role={box.ok ? 'status' : 'alert'}
    style={{ margin: '10px 22px', padding: '10px 14px', borderRadius: 10, fontSize: 13.5, fontWeight: 600,
             ...(box.ok ? { background: '#e8f6ee', color: '#17673a', border: '1px solid #bfe3cd' } : { background: '#fdeded', color: '#b3261e', border: '1px solid #f3c1c1' }) }}>
    {box.ok ? '✓ ' : '⚠ '}{typeof box.text === 'string' ? box.text : errText({ response: { data: { detail: box.text } } })}</div>)
}

const EMPTY_FU = { remark: '', contacted: true, disposition_id: '', opportunity_status_id: '', next_followup_at: '',
                   model_id: '', color: '', showroom_visit: '', test_ride_interest: '', call_outcome: '', customer_feedback: '',
                   future_buy_month: '', future_buy_year: '' }
// Ringing / Switch Off / Call Later never reach an enquiry conversation, so they need no call details
const NO_DETAILS = ['RINGING', 'SWITCH OFF', 'CALL LATER']
const EMPTY_TR = { model_id: '', color: '', status: 'BOOKED', scheduled_at: '', slot: '', preferred_location: 'Showroom' }

// Stage is moved by the system (payment, insurance, RTO, invoice, delivery) —
// see app/modules/leads/stages.py. A person may only close / reopen a lead, and
// only while it is still OPEN or CLOSED; once booked, the stage is read-only.
const STAGES = ['OPEN', 'CLOSED']
const MANUAL_STAGE = (stage) => STAGES.includes(stage)
const SECTION_FIELDS = {
  enquiry: ['enquiry_at', 'first_contact_at', 'dealer_code', 'branch_code', 'salesperson_email', 'mode_id'],
  vehicle: ['full_name', 'phone', 'pincode', 'model_id', 'color', 'sku_code'],
  status: ['enquiry_stage', 'opportunity_status_id', 'disposition_id', 'lost_reason_id', 'next_followup_at'],
}
const NUMERIC = new Set(['mode_id', 'model_id', 'opportunity_status_id', 'disposition_id', 'lost_reason_id'])

export default function CustomerDetailPage() {
  const { id } = useParams()
  const nav = useNavigate()
  const { user } = useAuth()
  const [lead, setLead] = useState(null)
  const [lookups, setLookups] = useState(null)
  const [err, setErr] = useState('')
  const [box, setBox] = useState({ area: '', text: '', ok: false })
  const say = (area, text, ok = false) => setBox({ area: text ? area : '', text: text || '', ok })   // message shown at that section / form

  const [editing, setEditing] = useState(null)   // 'enquiry' | 'vehicle' | 'status' | null
  const [form, setForm] = useState({})

  const [fu, setFu] = useState(EMPTY_FU)
  const [tr, setTr] = useState(EMPTY_TR)
  const [trMsg, setTrMsg] = useState('')            // messages for the Test Ride card
  const [resched, setResched] = useState(null)      // { id, scheduled_at, slot } while rescheduling a row
  const [trBusy, setTrBusy] = useState(null)        // id of the row whose button is working
  const [showQuotationForm, setShowQuotationForm] = useState(false)
  const [quotations, setQuotations] = useState(null)
  const [mods, setMods] = useState(null)        // models-enquired editor: null = not editing
  const [stageHistory, setStageHistory] = useState(null)   // every real stage change, newest first

  // Change history — Owner/GM/Admin only, matching the backend's VIEW_ROLES.
  const canViewHistory = ['OWNER', 'GM', 'ADMIN'].includes(user?.role)
  const [history, setHistory] = useState(null)

  function load() {
    setErr('')
    api.get(`/leads/${id}`).then((r) => setLead(r.data)).catch(() => setErr('Lead not found.'))
  }
  function loadQuotations() {
    api.get(`/leads/${id}/quotations`).then((r) => setQuotations(r.data)).catch(() => setQuotations([]))
  }
  function loadStageHistory() {
    api.get(`/leads/${id}/stage-history`).then((r) => setStageHistory(r.data)).catch(() => setStageHistory([]))
  }
  function loadHistory(customerId) {
    if (!canViewHistory) return
    Promise.all([
      api.get(`/audit-log/lead/${id}`).catch(() => ({ data: [] })),
      customerId ? api.get(`/audit-log/customer/${customerId}`).catch(() => ({ data: [] })) : Promise.resolve({ data: [] }),
    ]).then(([leadRes, custRes]) => {
      const combined = [...leadRes.data, ...custRes.data]
        .sort((a, b) => new Date(b.changed_at) - new Date(a.changed_at))
      setHistory(combined)
    })
  }
  useEffect(() => {
    load()
    loadQuotations()
    loadStageHistory()
    api.get('/lookups').then((r) => setLookups(r.data)).catch(() => {})
  }, [id])
  useEffect(() => {
    if (lead?.customer_id) loadHistory(lead.customer_id)
  }, [lead?.customer_id])

  function startEdit(section) {
    if (!lead) return
    setForm({
      enquiry_at: toInput(lead.enquiry_date), first_contact_at: toInput(lead.first_contact_at),
      dealer_code: lead.dealer_code || '', branch_code: lead.branch_code || '',
      salesperson_email: lead.salesperson_email || '',
      mode_id: lead.mode_id || '',
      full_name: lead.customer_name || '', phone: lead.mobile || '', pincode: lead.pincode || '',
      model_id: lead.model_id || '', color: lead.color || '', sku_code: lead.sku_code || '',
      enquiry_stage: lead.enquiry_stage || '', opportunity_status_id: lead.opportunity_status_id || '',
      disposition_id: lead.disposition_id || '', lost_reason_id: lead.lost_reason_id || '',
      next_followup_at: toInput(lead.next_followup_at),
    })
    setEditing(section); say('', '')
  }
  const setFld = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  async function saveSection() {
    const area = editing
    const keys = SECTION_FIELDS[editing] || []
    if (keys.includes('next_followup_at') && form.next_followup_at !== toInput(lead.next_followup_at)) {
      const fuErr = followupError(form.next_followup_at)
      if (fuErr) { say(area, fuErr); return }
    }
    const payload = {}
    for (const k of keys) {
      if (k === 'enquiry_stage' && !MANUAL_STAGE(lead.enquiry_stage)) continue   // system-owned
      let v = form[k]
      if (NUMERIC.has(k)) v = v === '' || v == null ? null : Number(v)
      else v = v === '' ? null : v
      payload[k] = v
    }
    try {
      await api.patch(`/leads/${id}`, payload)
      setEditing(null); say(area, 'Changes saved.', true); load(); loadStageHistory()
      if (lead?.customer_id) loadHistory(lead.customer_id)
    } catch (e) {
      say(area, errText(e) || 'Could not save changes.')
    }
  }

  // follow-up + test-ride (unchanged behaviour)
  const setFuF = (k) => (e) => setFu({ ...fu, [k]: e.target.value })
  const setTrF = (k) => (e) => setTr({ ...tr, [k]: e.target.value })
  async function saveModels() {
    const rows = mods.filter((m) => m.model_id).map((m) => ({ model_id: Number(m.model_id), color: m.color || null }))
    if (!rows.length) { say('models', 'Add at least one model.'); return }
    try { await api.put(`/leads/${id}/models`, rows); setMods(null); say('models', 'Models updated.', true); load() }
    catch (e2) { say('models', errText(e2) || 'Could not save the models.') }
  }
  async function addFollowup(e) {
    e.preventDefault(); say('', '')
    const fuErr = isFuture ? '' : followupError(fu.next_followup_at)
    if (fuErr) { say('followup', fuErr); return }
    if (isFuture && (fu.future_buy_month === '' || !fu.future_buy_year)) { say('followup', 'Pick the month and year the customer will buy.'); return }
    try {
      await api.post(`/leads/${id}/followups`, {
        remark: fu.remark || null, contacted: fu.contacted === true || fu.contacted === 'true',
        disposition_id: fu.disposition_id ? Number(fu.disposition_id) : null,
        opportunity_status_id: fu.opportunity_status_id ? Number(fu.opportunity_status_id) : null,
        next_followup_at: isFuture ? null : (fu.next_followup_at || null),
        future_buy_month: isFuture ? Number(fu.future_buy_month) : null,
        future_buy_year: isFuture ? Number(fu.future_buy_year) : null,
        model_id: fu.model_id ? Number(fu.model_id) : null, color: fu.color || null,
        showroom_visit: fu.showroom_visit || null, test_ride_interest: fu.test_ride_interest || null,
        call_outcome: fu.call_outcome || null, customer_feedback: fu.customer_feedback || null,
      })
      setFu(EMPTY_FU); say('followup', 'Follow-up added.', true); load()
    } catch (e2) { say('followup', errText(e2) || 'Could not add follow-up.') }
  }
  // ---- Test rides — rules live in app/modules/leads/test_rides.py ----
  //  New ride: BOOKED (date/time from now on) or COMPLETED only for a spot
  //  ride happening right now. Booked rows get Mark Completed (not before
  //  their time) / Reschedule / Cancel. The lead's Opportunity Status is
  //  updated by the server (TEST RIDE BOOKED / TEST RIDE COMPLETED).
  async function addTestRide(e) {
    e.preventDefault(); setTrMsg('')
    const spot = tr.status === 'COMPLETED'
    if (!spot && !tr.scheduled_at) { setTrMsg('Please choose the date & time of the test ride.'); return }
    if (!spot && tr.scheduled_at < istInputAt(Date.now() - 5 * 60 * 1000)) {
      setTrMsg("A test ride can't be booked in the past — pick a time from now onwards."); return
    }
    try {
      await api.post(`/leads/${id}/test-rides`, {
        model_id: tr.model_id ? Number(tr.model_id) : null, color: tr.color || null, status: tr.status,
        scheduled_at: spot ? null : tr.scheduled_at,   // spot ride = now (set by the server)
        slot: tr.slot || null, preferred_location: tr.preferred_location || null,
      })
      setTr(EMPTY_TR)
      setTrMsg(spot ? 'Spot test ride recorded as completed.' : 'Test ride booked.')
      load()
    } catch (e2) { setTrMsg(e2.response?.data?.detail || 'Could not save test ride.') }
  }

  async function rideAction(ride, action, extra = {}) {
    if (action === 'cancel' && !(await confirmDialog({ title: 'Cancel this test ride?', message: 'The test ride will be marked as cancelled.', confirmText: 'Yes, cancel it', cancelText: 'Keep it', tone: 'danger' }))) return
    setTrMsg(''); setTrBusy(ride.id)
    try {
      await api.patch(`/test-rides/${ride.id}`, { action, ...extra })
      setResched(null)
      setTrMsg({ complete: 'Test ride marked completed.', reschedule: 'Test ride rescheduled.',
                 cancel: 'Test ride cancelled.' }[action])
      load()
    } catch (e2) { setTrMsg(e2.response?.data?.detail || 'Could not update the test ride.') }
    finally { setTrBusy(null) }
  }

  function saveReschedule() {
    if (!resched?.scheduled_at) { setTrMsg('Please choose the new date & time.'); return }
    if (resched.scheduled_at < istInputAt(Date.now() - 5 * 60 * 1000)) { setTrMsg("The new time can't be in the past."); return }
    const ride = lead.test_rides.find((t) => t.id === resched.id)
    rideAction(ride, 'reschedule', { scheduled_at: resched.scheduled_at, slot: resched.slot })
  }

  // A booked ride can be marked completed from 15 minutes before its time
  // (same grace as the server).
  const canComplete = (t) => !t.scheduled_at || toInput(t.scheduled_at) <= istInputAt(Date.now() + 15 * 60 * 1000)

  if (err) return <Layout title="Customer Details"><div className="card"><div className="card-pad">{err}</div></div></Layout>
  if (!lead) return <Layout title="Customer Details"><Loading /></Layout>

  const ed = (s) => editing === s
  const mgr = ['OWNER', 'GM', 'ADMIN'].includes(user?.role)   // the Owner / GM / Admin see invoice, insurance and RTO only (no approval workflow)
  // Opportunity Status + Disposition dropdowns only offer their approved
  // lists. If this lead still carries an old value (e.g. imported "Open" or
  // "Call Later"), add it as an extra "(old)" option so the field doesn't look
  // blank and saving other fields leaves it untouched — the PBA can switch it
  // to a new value anytime.
  const withOld = (list, id, name) =>
    id && !(list || []).some((o) => o.id === id)
      ? [...(list || []), { id, name: `${name} (old)` }]
      : (list || [])
  const fuLimits = followupLimits()   // picker range for Next Follow-up Date
  // "Future customer": no 15-day date; the PBA gives the month + year the customer will buy
  const isFuture = (lookups?.dispositions || []).some((d) => String(d.id) === String(fu.disposition_id) && /^future customer$/i.test((d.name || '').trim()))
  const nowD = new Date(); const curYear = nowD.getFullYear(); const curMonth = nowD.getMonth() + 1
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
  const oppOptions = withOld(lookups?.opportunity_statuses, lead.opportunity_status_id, lead.opportunity_status)
  const dispOptions = withOld(lookups?.dispositions, lead.disposition_id, lead.disposition)
  const latestTr = lead.test_rides[0]
  const anyCompleted = lead.test_rides.some((t) => t.completed)
  const fuDispName = (lookups?.dispositions || []).find((d) => String(d.id) === String(fu.disposition_id))?.name
  const needsDetails = (fu.contacted === true || fu.contacted === 'true') &&
    !(fuDispName && NO_DETAILS.includes(fuDispName.toUpperCase().trim()))
  const lastFu = lead.followups[0]
  const contacted = !!lead.first_contact_at

  return (
    <Layout title="CUSTOMER DETAILS" sub="View & edit complete information of the customer"
            back={{ label: 'Back to Leads', onClick: () => nav('/leads') }}>

      {lead.view_only && <div className="hint" style={{ marginBottom: 14, background: '#fff4d6', color: '#7a5a00' }}>View only. This customer belongs to {lead.salesperson_name || 'another PBA'}. You can look but not change anything.</div>}
      {user?.role !== 'PBA' && user?.role !== 'CRE' && !mgr && <JourneyBar leadId={lead.lead_id} cards />}   {/* hidden for the PBA and the CRE (the Stage / Bike / price tiles and the journey bar) */}
      {!lead.view_only && user?.role !== 'PBA' && <AssignmentCard lead={lead} onChanged={load} />}
      {['DELIVERED', 'CLOSED'].includes(lead.enquiry_stage) && <FinalReviewCard leadId={lead.lead_id} onChanged={load} />}

      <Tabs initial={new URLSearchParams(window.location.search).get('tab') || undefined} tabs={[
        { key: 'overview', label: 'Overview' },
        { key: 'followups', label: 'Follow-ups', count: lead.followups.length },
        { key: 'testrides', label: 'Test rides', count: lead.test_rides.length },
        { key: 'quotations', label: 'Quotations', count: quotations?.length ?? 0 },
        { key: 'booking', label: 'Booking & Payment' },
        { key: 'approvals', label: mgr ? 'Invoice, Insurance & RTO' : 'Approvals & Delivery' },
        { key: 'documents', label: 'Documents' },
        { key: 'history', label: 'History' },
      ]}>
        <Tab k="overview">
      {/* ENQUIRY INFORMATION */}
      <div className="sec-card">
        <SecHead title="Enquiry Information" section="enquiry" editing={editing}
                 onEdit={startEdit} onSave={saveSection} onCancel={() => setEditing(null)} />
        <Note box={box} area="enquiry" />
        <FieldTable>
          <EField icon={<Ico src="enquiry/01-enquiry-number.png" w={16} h={16} alt="document" />} label="Enquiry Number" editing={false} display={lead.enquiry_no} />
          <EField icon={<Ico src="enquiry/02-enquiry-date-&-time.png" w={18} h={18} alt="calendar" />} label="Enquiry Date & Time" editing={ed('enquiry')} type="datetime-local"
                  display={`${fmtDate(lead.enquiry_date)} · ${fmtTime(lead.enquiry_date)}`}
                  value={form.enquiry_at} onChange={setFld('enquiry_at')} />
          <EField icon={<Ico src="enquiry/03-first-follow-up-datetime.png" w={18} h={18} alt="clock" />} label="First Follow Up DateTime" editing={ed('enquiry')} type="datetime-local"
                  display={<>{fmtDateTime(lead.first_contact_at)}
                    {lead.within_3hrs === true && <span className="badge badge-green" style={{ marginLeft: 8 }}>3 HRS</span>}
                    {lead.within_3hrs === false && <span className="badge badge-red" style={{ marginLeft: 8 }}>&gt;3 HRS</span>}</>}
                  value={form.first_contact_at} onChange={setFld('first_contact_at')} />
          <EField icon={<Ico src="enquiry/07-followup-enquiry-mode.png" w={16} h={16} alt="refresh" />} label="Followup Enquiry Mode" editing={ed('enquiry')} options={lookups?.enquiry_modes}
                  display={lead.followup_enquiry_mode} value={form.mode_id} onChange={setFld('mode_id')} />
          <EField icon={<Ico src="enquiry/08-enquiry-branch-name.png" w={18} h={19} alt="building" />} label="Enquiry Branch Name" editing={false} display={lead.branch_name} />
          <EField icon={<Ico src="enquiry/09-salesperson-name.png" w={16} h={16} alt="user" />} label="Salesperson Name" editing={false} display={lead.salesperson_name} />
          <EField icon={<Ico src="enquiry/04-salesperson-email.png" w={18} h={18} alt="email" />} label="Salesperson Email" editing={ed('enquiry')} valueClass="link"
                  display={lead.salesperson_email} value={form.salesperson_email} onChange={setFld('salesperson_email')} />
          <EField icon={<Ico src="enquiry/05-enquiry-dealer-code.png" w={18} h={18} alt="document" />} label="Enquiry Dealer Code" editing={ed('enquiry')}
                  display={lead.dealer_code} value={form.dealer_code} onChange={setFld('dealer_code')} />
          <EField icon={<Ico src="enquiry/06-enquiry-branch-code.png" w={22} h={19} alt="document" />} label="Enquiry Branch Code" editing={ed('enquiry')}
                  display={lead.branch_code} value={form.branch_code} onChange={setFld('branch_code')} />
        </FieldTable>
      </div>

      {/* CUSTOMER & VEHICLE INFORMATION */}
      <div className="sec-card">
        <SecHead title="Customer & Vehicle Information" section="vehicle" editing={editing}
                 onEdit={startEdit} onSave={saveSection} onCancel={() => setEditing(null)} />
        <Note box={box} area="vehicle" />
        <FieldTable>
          <EField icon={<Ico src="customer/customer-name.png" w={18} h={18} alt="person" />} label="Customer Name" editing={ed('vehicle')}
                  display={lead.customer_name} value={form.full_name} onChange={setFld('full_name')} />
          <EField icon={<Ico src="customer/mobile.png" w={20} h={18} alt="phone" />} label="Mobile" editing={ed('vehicle')}
                  display={lead.mobile} value={form.phone} onChange={setFld('phone')} />
          <EField icon={<Ico src="customer/03-pin-code.png" w={25} h={18} alt="pin" />} label="PIN Code" editing={ed('vehicle')}
                  display={lead.pincode} value={form.pincode} onChange={setFld('pincode')} />
          <EField icon={<Ico src="customer/04-model.png" w={25} h={25} alt="motorcycle" />} label="Model" editing={ed('vehicle')} options={lookups?.models}
                  display={lead.model_name} value={form.model_id} onChange={setFld('model_id')} />
          <EField icon={<Ico src="customer/05-color.png" w={20} h={20} alt="palette" />} label="Color" editing={ed('vehicle')}
                  display={lead.color} value={form.color} onChange={setFld('color')} />
          <EField icon={<Ico src="customer/06-sku-code.png" w={20} h={20} alt="tag" />} label="SKU Code" editing={ed('vehicle')}
                  display={lead.sku_code} value={form.sku_code} onChange={setFld('sku_code')} />
        </FieldTable>

        <div style={{ borderTop: '1px solid #eef0f3', margin: '0 22px', padding: '16px 0 20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <b style={{ fontSize: 14.5, color: '#1c2740' }}>Models enquired <span className="muted-note">({(lead.models || []).length})</span></b>
            {mods === null && isSales(user) && <button className="btn btn-outline btn-sm"
            onClick={() => setMods((lead.models || []).map((m) => ({ model_id: m.model_id, color: m.color || '' })).concat((lead.models || []).length ? [] : [{ model_id: '', color: '' }]))}>Edit</button>}
          </div>
          <div style={{ margin: '0 -22px' }}><Note box={box} area="models" /></div>
          <div>
          {mods === null ? (
            (lead.models || []).length === 0 ? <Empty>No model recorded yet.</Empty> : (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {lead.models.map((m, i) => <span key={i} className={'badge ' + (i === 0 ? 'badge-green' : 'badge-gray')}>
                  {m.model_name}{m.color ? ` · ${m.color}` : ''}{i === 0 ? ' (main)' : ''}</span>)}
              </div>)
          ) : (
            <>
              {mods.map((m, i) => (
                <div key={i} style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                  <select className="input" value={m.model_id} onChange={(e) => setMods(mods.map((x, j) => j === i ? { ...x, model_id: e.target.value } : x))}>
                    <option value="">Select model</option>
                    {lookups?.models?.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                  </select>
                  <input className="input" placeholder="Colour" value={m.color} onChange={(e) => setMods(mods.map((x, j) => j === i ? { ...x, color: e.target.value } : x))} />
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => setMods(mods.filter((_, j) => j !== i))}>Remove</button>
                </div>
              ))}
              <div style={{ display: 'flex', gap: 8 }}>
                {mods.length < 6 && <button type="button" className="btn btn-outline btn-sm" onClick={() => setMods([...mods, { model_id: '', color: '' }])}>+ Add model</button>}
                <button type="button" className="btn btn-primary btn-sm" onClick={saveModels}>Save</button>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setMods(null)}>Cancel</button>
              </div>
              <div className="muted-note" style={{ marginTop: 6 }}>The first row is the main model used on the quotation.</div>
            </>
          )}
        </div>
        </div>
      </div>

      {/* PREVIOUS CUSTOMER DETAILS — earlier versions kept when a LeadSquared
          import brought newer details for this phone number. The section above
          always shows the newest (current) details. */}
      {lead.previous_details?.length > 0 && (
        <div className="card">
          <div className="card-header">
            <h3>Previous Customer Details <span className="muted-note">({lead.previous_details.length}) · current details are shown above</span></h3>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Replaced On</th><th>Name</th><th>PIN Code</th><th>City</th><th>Email</th><th>Alt. Mobile</th><th>Replaced By</th></tr></thead>
              <tbody>
                {lead.previous_details.map((p, i) => (
                  <tr key={i}>
                    <td className="cell-muted">{fmtDateTime(p.replaced_at)}</td>
                    <td className="cell-primary">{p.full_name || '—'}</td>
                    <td>{p.pincode || '—'}</td>
                    <td>{p.city || '—'}</td>
                    <td>{p.email || '—'}</td>
                    <td>{p.alt_phone || '—'}</td>
                    <td className="cell-muted">
                      {p.replaced_by_source === 'LEADSQUARED' ? 'LeadSquared' : (p.replaced_by_source || '—')}
                      {p.replaced_by_enquiry_no ? ` · ${p.replaced_by_enquiry_no}` : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* LEAD STATUS & FOLLOW UP INFORMATION */}
      <div className="sec-card">
        <SecHead title="Lead Status & Follow Up Information" section="status" editing={editing}
                 onEdit={startEdit} onSave={saveSection} onCancel={() => setEditing(null)} />
        <Note box={box} area="status" />
        <FieldTable>
          <EField icon={<Ico src="leadStatus/01-enquiry-stage.png" w={20} h={20} alt="flag" />} label="Enquiry Stage" editing={ed('status') && MANUAL_STAGE(lead.enquiry_stage)}
                  options={STAGES.map((s) => ({ id: s, name: s }))}
                  display={<><Badge name={lead.enquiry_stage} />{!MANUAL_STAGE(lead.enquiry_stage) &&
                    <span className="muted-note" style={{ marginLeft: 8 }}>updated by the system</span>}</>} value={form.enquiry_stage} onChange={setFld('enquiry_stage')} />
          <EField icon={<Ico src="leadStatus/02-opportunity-status.png" w={20} h={20} alt="check" />} label="Opportunity Status" editing={ed('status')} options={oppOptions}
                  display={<Badge name={lead.opportunity_status} />} value={form.opportunity_status_id} onChange={setFld('opportunity_status_id')} />
          <EField icon={<Ico src="leadStatus/03-follow-up-dispositions.png" w={20} h={20} alt="phone-call" />} label="Follow Up Dispositions" editing={ed('status')} options={dispOptions}
                  display={<Badge name={lead.disposition} kind="disp" />} value={form.disposition_id} onChange={setFld('disposition_id')} />
          <EField icon={<Ico src="leadStatus/04-lost-reason.png" w={20} h={20} alt="warning" />} label="Lost Reason" editing={ed('status')} options={lookups?.lost_reasons} valueClass="red"
                  display={lead.lost_reason} value={form.lost_reason_id} onChange={setFld('lost_reason_id')} />
          <EField icon={<Ico src="leadStatus/05-last-followup-date.png" w={20} h={20} alt="calendar" />} label="Last FollowUp Date Time" editing={false} display={fmtDateTime(lastFu?.created_at)} />
          <EField icon={<Ico src="leadStatus/06-follow-up-done.png" w={20} h={20} alt="checkmark" />} label="Follow-Up Done" editing={false} valueClass={lead.followups.length ? 'green' : ''}
                  display={lead.followups.length ? 'YES' : 'NO'} />
          <EField icon={<Ico src="leadStatus/07-customer-contacted.png" w={20} h={20} alt="users" />} label="Customer Contacted" editing={false} valueClass={contacted ? 'green' : ''}
                  display={contacted ? 'YES' : 'NO'} />
          <EField icon={<Ico src="leadStatus/08-next-follow-up-date-time.png" w={20} h={20} alt="calendar" />} label="Next Follow Up DateTime" editing={ed('status')} type="datetime-local"
                  min={fuLimits.min} max={fuLimits.max}
                  display={fmtDateTime(lead.next_followup_at)} value={form.next_followup_at} onChange={setFld('next_followup_at')} />
          <EField icon={<Ico src="leadStatus/09-test-ride-status.png" w={25} h={25} alt="motorcycle" />} label="Test Ride Status" editing={false} display={latestTr?.status} />
          <EField icon={<Ico src="leadStatus/10-test-ride-completed.png" w={20} h={20} alt="check" />} label="Test Ride Completed" editing={false} display={anyCompleted ? 'YES' : '—'} />
          <EField icon={<Ico src="leadStatus/11-test-ride-booking-date.png" w={20} h={20} alt="calendar" />} label="Test Ride Booking Date" editing={false} display={fmtDateTime(latestTr?.scheduled_at)} />
          <EField icon={<Ico src="leadStatus/12-test-ride-slot.png" w={20} h={20} alt="slot" />} label="Test Ride Slot" editing={false} display={latestTr?.slot} />
          <EField icon={<Ico src="leadStatus/13-test-ride-location.png" w={20} h={20} alt="location" />} label="Test Ride Location" editing={false} display={latestTr?.preferred_location} />
          <EField icon={<Ico src="leadStatus/14-ageing-days.png" w={20} h={20} alt="hourglass" />} label="Ageing Days" editing={false}
                  display={lead.ageing_days || 0} />
        </FieldTable>
      </div>

        </Tab>
        <Tab k="followups">
      {/* ADD NEW FOLLOW UP */}
      <div className="card">
        <div className="card-header"><h3>Add New Follow Up</h3></div>
        <form className="card-pad" onSubmit={addFollowup}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 14 }}>
            <div className="field"><label>Contacted?</label>
              <select className="input" value={String(fu.contacted)} onChange={setFuF('contacted')}>
                <option value="true">Yes</option><option value="false">No</option>
              </select></div>
            <div className="field" style={{ gridColumn: 'span 2' }}><label>New Remark</label>
              <input className="input" value={fu.remark} onChange={setFuF('remark')} placeholder="Enter remark" /></div>
            <div className="field"><label>Follow-up Disposition</label>
              <select className="input" value={fu.disposition_id} onChange={setFuF('disposition_id')}>
                <option value="">Select Disposition</option>
                {lookups?.dispositions?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select></div>
            <div className="field"><label>Opportunity Sts</label>
              <select className="input" value={fu.opportunity_status_id} onChange={setFuF('opportunity_status_id')}>
                <option value="">Select Status</option>
                {lookups?.opportunity_statuses?.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select></div>
            {!isFuture && <div className="field"><label>Next Follow-up Date</label>
              <input className="input" type="datetime-local" value={fu.next_followup_at} onChange={setFuF('next_followup_at')}
                min={fuLimits.min} max={fuLimits.max} /></div>}
          </div>
          {isFuture && (
            <div style={{ marginBottom: 10, padding: '10px 14px', background: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                <div style={{ flex: '1 1 260px' }}>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>When will the customer buy? *</div>
                  <div style={{ fontSize: 12, color: '#64748b' }}>Replaces the Next Follow-up Date. You and the CRE get a pop-up 15 days before this month.</div>
                </div>
                <div className="field" style={{ margin: 0, width: 150 }}><label>Month</label>
                  <select className="input" value={fu.future_buy_month} onChange={setFuF('future_buy_month')}>
                    <option value="">Select</option>
                    <option value="0">Not sure</option>
                    {MONTHS.map((m, i) => <option key={m} value={i + 1} disabled={String(fu.future_buy_year) === String(curYear) && i + 1 < curMonth}>{m}</option>)}
                  </select></div>
                <div className="field" style={{ margin: 0, width: 110 }}><label>Year</label>
                  <select className="input" value={fu.future_buy_year} onChange={setFuF('future_buy_year')}>
                    <option value="">Select</option>
                    {[0, 1, 2, 3].map((k) => <option key={k} value={curYear + k}>{curYear + k}</option>)}
                  </select></div>
              </div>
              <div style={{ fontSize: 12, color: '#64748b', marginTop: 6 }}>Customer only knows the year? Pick <b>Not sure</b> as the month: the reminder then comes 15 days before January of that year.</div>
            </div>
          )}
          {(user?.role === 'CRE') && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 14, marginTop: 6 }}>
              <div className="field"><label>Call outcome</label>
                <select className="input" value={fu.call_outcome} onChange={setFuF('call_outcome')}>
                  <option value="">Select</option><option>Interested</option><option>Call back later</option><option>Needs price/offer</option>
                  <option>Will visit showroom</option><option>Booked elsewhere</option><option>Not interested</option>
                </select></div>
              <div className="field"><label>Customer feedback</label>
                <input className="input" value={fu.customer_feedback} onChange={setFuF('customer_feedback')} placeholder="What the customer said" /></div>
            </div>
          )}
          {needsDetails && (
            <div style={{ marginTop: 6, padding: 12, background: '#FFF7ED', border: '1px solid #FED7AA', borderRadius: 8 }}>
              <div style={{ fontSize: 12.5, fontWeight: 600, color: '#9A3412', marginBottom: 8 }}>
                Call details (required — the call is not counted without them)
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 14 }}>
                <div className="field" style={{ marginBottom: 0 }}><label>Bike model *</label>
                  <select className="input" value={fu.model_id || lead.model_id || ''} onChange={setFuF('model_id')}>
                    <option value="">Select model</option>
                    {lookups?.models?.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                  </select></div>
                <div className="field" style={{ marginBottom: 0 }}><label>Colour *</label>
                  <input className="input" value={fu.color || lead.color || ''} onChange={setFuF('color')} /></div>
                <div className="field" style={{ marginBottom: 0 }}><label>Showroom visit *</label>
                  <select className="input" value={fu.showroom_visit || lead.showroom_visit || ''} onChange={setFuF('showroom_visit')}>
                    <option value="">Select</option><option value="YES">Yes (visited)</option>
                    <option value="PLANNED">Planned</option><option value="NO">No</option>
                  </select></div>
                <div className="field" style={{ marginBottom: 0 }}><label>Test ride *</label>
                  <select className="input" value={fu.test_ride_interest || lead.test_ride_interest || ''} onChange={setFuF('test_ride_interest')}>
                    <option value="">Select</option><option value="YES">Yes (taken)</option>
                    <option value="PLANNED">Planned</option><option value="NO">No</option>
                  </select></div>
              </div>
            </div>
          )}
          <div style={{ margin: '0 -22px' }}><Note box={box} area="followup" /></div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
            <div style={{ display: 'flex', gap: 10 }}>
              <button type="button" className="btn btn-outline" onClick={() => setFu(EMPTY_FU)}>Cancel</button>
              <button className="btn btn-primary">Save Follow-up</button>
            </div>
          </div>
        </form>
      </div>

      {/* FOLLOW-UP HISTORY — PBA and CRE calls in one table, newest first */}
      <div className="card">
        <div className="card-header"><h3>Follow-up History <span className="muted-note">({lead.followups.length})</span></h3></div>
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Date &amp; Time</th><th>Team</th><th>By</th><th>Remark</th><th>Disposition</th><th>Opportunity Sts</th><th>Next Follow-up</th><th>Call outcome / Feedback</th></tr></thead>
            <tbody>
              {[...lead.followups].sort((x, y) => String(y.created_at).localeCompare(String(x.created_at))).map((f) => (
                <tr key={f.id}>
                  <td className="cell-muted">{fmtDateTime(f.created_at)}</td>
                  <td><span className={'badge ' + (f.by_role === 'CRE' ? 'badge-sky' : 'badge-gray')}>{f.by_role === 'CRE' ? 'CRE' : 'PBA'}</span></td>
                  <td>{f.by || '—'}</td>
                  <td>{f.remark || '—'}</td>
                  <td><Badge name={f.disposition} kind="disp" /></td>
                  <td><Badge name={f.opportunity_status} /></td>
                  <td>{fmtDateTime(f.next_followup_at)}</td>
                  <td>{[f.call_outcome, f.customer_feedback].filter(Boolean).join(' — ') || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {lead.followups.length === 0 && <Empty>No follow-ups logged yet.</Empty>}
        </div>
      </div>

        </Tab>
        <Tab k="testrides">
      {/* TEST RIDE HISTORY + SCHEDULE */}
      <div className="card">
        <div className="card-header"><h3>Test Ride History <span className="muted-note">({lead.test_rides.length})</span></h3></div>
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Model</th><th>Colour</th><th>Status</th><th>Scheduled</th><th>Slot</th><th>Location</th><th>Completed</th><th>Actions</th></tr></thead>
            <tbody>
              {lead.test_rides.map((t) => {
                const open = t.status === 'BOOKED' || t.status === 'RESCHEDULED'
                const busy = trBusy === t.id
                const editingThis = resched?.id === t.id
                return (
                  <tr key={t.id}>
                    <td className="cell-primary">{t.model_name || '—'}</td>
                    <td>{t.color || '—'}</td>
                    <td><span className={'badge ' + ({ COMPLETED: 'badge-green', BOOKED: 'badge-sky', RESCHEDULED: 'badge-amber', CANCELLED: 'badge-gray' }[t.status] || 'badge-gray')}>{t.status}</span></td>
                    <td>
                      {editingThis ? (
                        <input className="input" type="datetime-local" style={{ width: 175 }}
                               min={istInputAt(Date.now())} value={resched.scheduled_at}
                               onChange={(e) => setResched({ ...resched, scheduled_at: e.target.value })} />
                      ) : fmtDateTime(t.scheduled_at)}
                    </td>
                    <td>
                      {editingThis ? (
                        <input className="input" style={{ width: 100 }} placeholder="Slot" value={resched.slot}
                               onChange={(e) => setResched({ ...resched, slot: e.target.value })} />
                      ) : (t.slot || '—')}
                    </td>
                    <td>{t.preferred_location || '—'}</td>
                    <td>{t.completed ? '✅' : '—'}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {!open ? <span style={{ color: '#94A3B8' }}>—</span> : editingThis ? (
                        <>
                          <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={saveReschedule}>Save</button>{' '}
                          <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => setResched(null)}>Back</button>
                        </>
                      ) : (
                        <>
                          <button type="button" className="btn btn-primary btn-sm" disabled={busy || !canComplete(t)}
                                  title={canComplete(t) ? 'Customer has taken the test ride'
                                    : `Scheduled for ${fmtDateTime(t.scheduled_at)} — can be marked completed once it has happened`}
                                  onClick={() => rideAction(t, 'complete')}>Mark Completed</button>{' '}
                          <button type="button" className="btn btn-outline btn-sm" disabled={busy}
                                  onClick={() => { setTrMsg(''); setResched({ id: t.id, scheduled_at: '', slot: t.slot || '' }) }}>Reschedule</button>{' '}
                          <button type="button" className="btn btn-outline btn-sm" disabled={busy}
                                  onClick={() => rideAction(t, 'cancel')}>Cancel</button>
                        </>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {lead.test_rides.length === 0 && <Empty>No test rides yet.</Empty>}
        </div>
        <form className="card-pad" onSubmit={addTestRide} style={{ borderTop: '1px solid var(--border)' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 12 }}>
            <div className="field"><label>Model</label>
              <select className="input" value={tr.model_id} onChange={setTrF('model_id')}>
                <option value="">— select —</option>
                {lookups?.models?.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select></div>
            <div className="field"><label>Colour</label><input className="input" value={tr.color} onChange={setTrF('color')} /></div>
            <div className="field"><label>Status</label>
              <select className="input" value={tr.status} onChange={setTrF('status')}>
                <option value="BOOKED">BOOKED</option>
                <option value="COMPLETED">COMPLETED — spot ride (riding now)</option>
              </select></div>
            <div className="field"><label>Scheduled at</label>
              {tr.status === 'COMPLETED' ? (
                <div className="input" style={{ background: 'var(--mist)', color: 'var(--muted)' }}>Now (recorded automatically)</div>
              ) : (
                <input className="input" type="datetime-local" required min={istInputAt(Date.now())}
                       value={tr.scheduled_at} onChange={setTrF('scheduled_at')} />
              )}</div>
            <div className="field"><label>Slot</label><input className="input" value={tr.slot} onChange={setTrF('slot')} placeholder="Morning / Evening" /></div>
            <div className="field"><label>Location</label>
              <select className="input" value={tr.preferred_location} onChange={setTrF('preferred_location')}>
                <option>Showroom</option><option>Home Test Ride</option><option>Office TD</option>
              </select></div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
            <button className="btn btn-primary">{tr.status === 'COMPLETED' ? 'Record spot ride' : 'Book test ride'}</button>
            <span style={{ fontSize: 12, color: 'var(--muted)' }}>
              Book rides for a future time. Use “Completed — spot ride” only when the customer is riding right now;
              otherwise mark the booked ride completed from its row once it has happened.
            </span>
          </div>
          {trMsg && <div className="hint" style={{ marginTop: 12 }}>{trMsg}</div>}
        </form>
      </div>

        </Tab>
        <Tab k="quotations">
          <Note box={box} area="quotation" />
      {/* QUOTATION HISTORY */}
      <div className="card">
        <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3>Quotation History <span className="muted-note">({quotations?.length ?? 0})</span></h3>
          {isSales(user) && !lead.view_only && <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowQuotationForm(true)}>+ Create Quotation</button>}
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr><th>Quotation No.</th><th>On Road Price</th><th>Status</th><th>Valid Until</th><th>Created</th><th></th></tr>
            </thead>
            <tbody>
              {quotations?.map((q) => (
                <tr key={q.quotation_id}>
                  <td className="cell-primary">{q.quotation_no}</td>
                  <td>₹ {Number(q.on_road_price).toLocaleString()}</td>
                  <td><span className={'badge ' + quotationStatusClass(q.status)}>{q.status}</span></td>
                  <td className="cell-muted">{fmtDateTime(q.valid_until)}</td>
                  <td className="cell-muted">{fmtDateTime(q.created_at)}</td>
                  <td>
                    <button className="btn btn-outline btn-sm" onClick={() => nav(`/quotations/${q.quotation_id}`)}>
                      <Ico src="eye.png" w={16} h={12} alt="preview" /> Preview Quotation
                      {/* 👁️ Preview Quotation */}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {quotations && quotations.length === 0 && <Empty>No quotations created yet.</Empty>}
          {quotations === null && <Loading />}
        </div>
      </div>

      {showQuotationForm && (
        <QuotationForm
          lead={lead}
          lookups={lookups}
          onClose={() => setShowQuotationForm(false)}
          onCreated={() => {
            setShowQuotationForm(false)
            say('quotation', 'Quotation created.', true)
            loadQuotations()
          }}
        />
      )}
        </Tab>
        <Tab k="booking">
      {/* BOOKING & PAYMENT — appears at BOOKING DONE; first payment sets the stage to Booked */}
      <PaymentSection leadId={lead.lead_id} opportunityStatus={lead.opportunity_status}
                      onChanged={() => { load(); loadStageHistory() }} />

        </Tab>
        <Tab k="approvals">
      {/* INSURANCE → RTO → OWNER APPROVAL → ATW */}
      {!mgr && <OwnerFlowCard leadId={lead.lead_id} onChanged={() => { load(); loadStageHistory() }} />}
      <HandoffPanel leadId={lead.lead_id} onChanged={() => { load(); loadStageHistory() }} {...(mgr ? { parts: ['invoice', 'insurance', 'rto'], title: 'Invoice, Insurance & RTO' } : {})} />

        </Tab>
        <Tab k="documents">
      {/* CUSTOMER DOCUMENTS — KYC uploads (PBA / CRE); see features/documents */}
      <WhatsAppPanel leadId={lead.lead_id} />
      <DocumentsHub leadId={lead.lead_id} />

        </Tab>
        <Tab k="history">
      {/* STAGE HISTORY — one row per real stage change (app/modules/leads/stages.py) */}
      <div className="card">
        <div className="card-header"><h3>Stage History <span className="muted-note">({stageHistory?.length ?? 0})</span></h3></div>
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Date &amp; Time</th><th>From</th><th>To</th><th>Done By</th><th>Reason</th></tr></thead>
            <tbody>
              {(stageHistory || []).map((h) => (
                <tr key={h.id}>
                  <td className="cell-muted">{fmtDateTime(h.changed_at)}</td>
                  <td>{h.from_stage || '—'}</td>
                  <td><b>{h.to_stage}</b></td>
                  <td>{h.changed_by}</td>
                  <td>{h.reason || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {stageHistory && stageHistory.length === 0 && <Empty>No stage changes yet.</Empty>}
        </div>
      </div>

      {/* CHANGE HISTORY — who edited what, and what it changed from/to.
          Owner/GM/Admin only, matching the backend's /audit-log restriction. */}
      {canViewHistory && (
        <div className="card">
          <div className="card-header">
            <h3>Change History <span className="muted-note">({history ? history.length : '…'})</span></h3>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Date &amp; Time</th><th>Field</th><th>Changed From</th><th>Changed To</th><th>By</th></tr></thead>
              <tbody>
                {history && history.map((h) => (
                  <tr key={h.id}>
                    <td className="cell-muted">{fmtDateTime(h.changed_at)}</td>
                    <td>{fieldLabel(h.field_name)}</td>
                    <td className="cell-muted">{h.old_value || '—'}</td>
                    <td>{h.new_value || '—'}</td>
                    <td>{h.changed_by_name || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {history === null && <Loading />}
            {history && history.length === 0 && <Empty>No changes logged yet.</Empty>}
          </div>
        </div>
      )}

        </Tab>
      </Tabs>

    </Layout>
  )
}