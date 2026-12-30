import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Layout from '../../components/Layout'
import { Empty, Loading, fmtDateTime } from '../../components/ui'
import api from '../../lib/api'
import BranchFilter, { useBranchFilter } from '../../components/BranchFilter'
import BranchViewToggle, { useBranchView } from '../branch/BranchViewToggle'
import FollowupCards from './FollowupCards'

const EMPTY_WALKIN = {
  full_name: '', phone: '', alt_phone: '', city: '', pincode: '',
  mode_id: '', model_id: '', color: '', lead_type: 'SALES', source: 'WALKIN',
  branch_id: '', assigned_user_id: '',   // CRE only: which branch + which PBA (optional)
  more_models: [],                       // extra models of interest: [{ model_id, color }]
}

// Icon + accent colour for each source tile, keyed by the mode name (lowercased).
// Source tile icon helper — same pattern as PipeIco
function SrcIco({ src, ext = 'svg', w = 20, h = 20, alt = '' }) {
  return (
    <img
      src={`/image/${src}.${ext}`}
      width={w}
      height={h}
      alt={alt}
      style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }}
    />
  )
}

const SOURCE_META = {
  total:           { icon: <SrcIco src="lead/01-total-leads"    ext="png" w={20} h={20} alt="total" />,          accent: '#7C3AED' },
  'walk in':       { icon: <SrcIco src="lead/10-walk-in"        ext="png" w={20} h={20} alt="walk-in" />,        accent: '#059669' },
  hyperlocal:      { icon: <SrcIco src="lead/02-hyperlocal"     ext="png" w={20} h={20} alt="hyperlocal" />,     accent: '#D97706' },
  digital:         { icon: <SrcIco src="lead/03-digital"        ext="png" w={20} h={20} alt="digital" />,        accent: '#2563EB' },
  aggregators:     { icon: <SrcIco src="lead/04-aggregators"    ext="png" w={20} h={20} alt="aggregators" />,   accent: '#DC2626' },
  'dealer digital':{ icon: <SrcIco src="lead/05-dealer-digital" ext="png" w={20} h={20} alt="dealer digital" />, accent: '#2563EB' },
  'cross sell':    { icon: <SrcIco src="lead/06-cross-sell"     ext="png" w={20} h={20} alt="cross sell" />,     accent: '#0EA5E9' },
  activity:        { icon: <SrcIco src="lead/07-activity"       ext="png" w={20} h={20} alt="activity" />,       accent: '#7C3AED' },
  mbo:             { icon: <SrcIco src="lead/08-mbo"            ext="png" w={20} h={20} alt="mbo" />,            accent: '#D97706' },
  'tele in':       { icon: <SrcIco src="lead/09-tele-in"        ext="png" w={20} h={20} alt="tele-in" />,        accent: '#DB2777' },
}
// Tile names come from the DB, and imports may spell them differently
// ("Cross-Sell" / "Cross Sell", "Walk-In" / "Walk-in"), so compare on a
// normalised key: lowercase, any run of non-letters/digits -> one space.
const normKey = (s) => (s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const sourceMeta = (key) => SOURCE_META[normKey(key)] || { icon: '•', accent: '#64748B' }

// Pipeline icon helper
function PipeIco({ src, w = 20, h = 20, alt = '' }) {
  return (
    <img
      src={`/image/${src}`}
      width={w}
      height={h}
      alt={alt}
      style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }}
    />
  )
}

const PIPELINE_META = {
  all:       { icon: <PipeIco src="pipeline/01-all-leads.png"            w={20} h={20} alt="all leads" />,         sub: 'every lead' },
  completed: { icon: <PipeIco src="pipeline/02-completed.png"            w={20} h={20} alt="completed" />,         sub: 'within 3 hrs' },
  pending:   { icon: <PipeIco src="pipeline/03-pending.png"              w={20} h={20} alt="pending" />,           sub: 'not done in 3 hrs' },
  overdue:   { icon: <PipeIco src="pipeline/04-overdue.png"              w={22} h={22} alt="overdue" />,           sub: 'not done in 24 hrs' },
  calllater: { icon: <PipeIco src="pipeline/05-call-later.png"           w={20} h={20} alt="call later" />,        sub: 'next follow-up set' },
  testride:  { icon: <PipeIco src="pipeline/06-test-ride.png"            w={24} h={16} alt="test ride" />,         sub: 'test ride done' },
  casual:    { icon: <PipeIco src="pipeline/07-casual-enquiry.png"       w={18} h={22} alt="casual enquiry" />,    sub: 'based on remark' },
  future:    { icon: <PipeIco src="pipeline/08-future-lead.png"          w={20} h={20} alt="future lead" />,       sub: 'future lead' },
  service:   { icon: <PipeIco src="pipeline/09-service-_-spare-part.png" w={22} h={22} alt="service / spare" />,   sub: 'service / spare' },
  closed:    { icon: <PipeIco src="pipeline/10-closed.png" w={20} h={20} alt="closed" /> },
  // closed:    { icon: '🔒', sub: 'closed' },
}
const pipeMeta = (key) => PIPELINE_META[key] || { icon: '•', sub: '' }

// Colour a status/disposition badge by keyword.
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
  if (n.includes('TEST RIDE')) return 'badge-amber'
  if (n.includes('SWITCH OFF') || n.includes('CANCEL')) return 'badge-red'
  return 'badge-sky'
}
const Badge = ({ name, kind }) =>
  name ? <span className={'badge ' + (kind === 'disp' ? dispClass(name) : oppClass(name))}>{name}</span> : <span style={{ color: '#94A3B8' }}>—</span>


const CSS = `
.lp{--ink:#0f172a;--mut:#64748b;--line:#e6ebf4}
.lp-top{display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:10px;margin-bottom:14px}
.lp-src{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:14px;margin-bottom:16px}
@media(max-width:1100px){.lp-src{grid-template-columns:repeat(3,minmax(0,1fr))}.lp-pgrid{grid-template-columns:repeat(3,minmax(0,1fr))!important}}
@media(max-width:640px){.lp-src,.lp-pgrid{grid-template-columns:repeat(2,minmax(0,1fr))!important}}
.lp-tile{background:#fff;border:1px solid var(--line);border-radius:12px;padding:14px 16px;cursor:pointer;display:flex;align-items:center;gap:14px;min-width:0;transition:box-shadow .15s,transform .15s}
.lp-tile:hover{box-shadow:0 6px 18px rgba(15,23,42,.07);transform:translateY(-1px)}
.lp-tile .ic{width:50px;height:50px;border-radius:50%;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.lp-tile .tx{min-width:0;flex:1}
.lp-tile .l{font-size:12.5px;font-weight:600;letter-spacing:.02em;color:#1e293b;text-transform:uppercase;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lp-tile .n{font-size:26px;font-weight:700;color:#1e293b;line-height:1.15;margin-top:3px}
.lp-tile .tr{height:3px;border-radius:3px;background:#e6eaf2;margin-top:7px;overflow:hidden}.lp-tile .tr i{display:block;height:100%;width:66%;border-radius:3px}
.lp-pipe{background:#fff;border:1px solid var(--line);border-radius:14px;padding:16px 18px;margin-bottom:16px}
.lp-h{font-size:16px;font-weight:700;letter-spacing:.04em;color:var(--ink);text-transform:uppercase}
.lp-hs{font-size:13.5px;color:var(--mut);margin:2px 0 12px}
.lp-pgrid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:12px;align-items:stretch}
.lp-p{border:1px solid var(--line);border-radius:12px;padding:14px 16px;cursor:pointer;background:#fff;display:flex;align-items:center;gap:14px;min-width:0;min-height:96px;transition:box-shadow .15s,transform .15s}
.lp-p .ic{width:46px;height:46px;border-radius:50%;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.lp-p .tx{min-width:0;flex:1}
.lp-p:hover{box-shadow:0 6px 18px rgba(15,23,42,.07);transform:translateY(-1px)}
.lp-p .l{font-size:12.5px;font-weight:600;letter-spacing:.02em;color:#1e293b;text-transform:uppercase;line-height:1.25}
.lp-p .n{font-size:24px;font-weight:700;color:#1e293b;line-height:1.15;margin-top:2px}
.lp-p .c{font-size:11.5px;color:#64748b;line-height:1.3;margin-top:2px}
.lp-p.on{border-color:#2563eb;box-shadow:0 0 0 1px #2563eb;background:#f5f8ff}
.lp-tbl{background:#fff;border:1px solid var(--line);border-radius:14px;overflow:hidden}
.lp-ov{position:fixed;inset:0;background:rgba(15,23,42,.45);z-index:150;display:flex;align-items:flex-start;justify-content:center;padding:24px 16px;overflow:auto}
.lp-dlg{width:min(1280px,100%);box-shadow:0 30px 80px rgba(15,23,42,.35);border-radius:16px}
.lp-dlg .lp-tbl{border:0}
.lp-th{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding:14px 16px}
.lp-sr{display:flex;align-items:center;gap:8px;border:1px solid var(--line);border-radius:10px;padding:0 10px;background:#fff;min-width:200px;flex:1 1 240px;max-width:340px}
.lp-sr input{border:0;outline:0;background:transparent;font-size:14px;padding:8px 0;flex:1;min-width:0;font-family:inherit}
.lp-btn{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--line);background:#fff;border-radius:10px;padding:8px 14px;font-size:13.5px;font-weight:600;color:#1e293b;cursor:pointer;font-family:inherit}
.lp-btn:hover{background:#f8fafc}
.lp-tw{overflow-x:hidden}
.lp-t{width:100%;border-collapse:collapse;font-size:13.5px;table-layout:fixed}
.lp-t th{text-align:left;font-weight:600;color:#475569;padding:10px 10px;border-top:1px solid var(--line);border-bottom:1px solid var(--line);background:#fbfcfe;font-size:13px;line-height:1.25;white-space:normal;vertical-align:middle}
.lp-t td{padding:12px 10px;border-bottom:1px solid #eef1f7;color:#1e293b;vertical-align:middle;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lp-t tr:hover td{background:#fafcff}
.lp-pill{display:inline-block;max-width:100%;font-size:11px;font-weight:700;letter-spacing:.02em;text-transform:uppercase;padding:4px 9px;border-radius:6px;white-space:normal;line-height:1.25;text-align:center;overflow:hidden}
.lp-green{background:#dcf5e7;color:#157347}.lp-red{background:#fde4ea;color:#c2264a}.lp-amber{background:#fdecd2;color:#b45309}.lp-sky{background:#dbeafe;color:#1d4ed8}.lp-purple{background:#ede4fd;color:#6d28d9}.lp-gray{background:#eceff4;color:#475569}
.lp-eye{width:30px;height:30px;border-radius:50%;border:1px solid var(--line);background:#fff;display:inline-flex;align-items:center;justify-content:center;cursor:pointer}
.lp-eye:hover{background:#f1f5f9}
.lp-ft{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding:12px 16px;font-size:13.5px;color:var(--mut)}
.lp-pg{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.lp-pg button{min-width:34px;height:34px;border:1px solid var(--line);background:#fff;border-radius:8px;font-size:13.5px;cursor:pointer;color:#334155;font-family:inherit}
.lp-pg button.on{background:#2563eb;border-color:#2563eb;color:#fff;font-weight:700}.lp-pg button:disabled{opacity:.4;cursor:default}
.lp-pg span{padding:0 2px}
.lp-cols{position:absolute;right:0;top:calc(100% + 6px);z-index:20;background:#fff;border:1px solid var(--line);border-radius:12px;box-shadow:0 12px 30px rgba(15,23,42,.14);padding:10px 12px;min-width:200px}
.lp-cols label{display:flex;gap:8px;align-items:center;font-size:12.5px;padding:4px 0;cursor:pointer}
`


// Line icons drawn to match the client's design (coloured, on a soft round / rounded-square background)
const ICON_PATHS = {
  users: <><circle cx="9" cy="8" r="3.4" fill="currentColor" stroke="none" /><path d="M2.6 20c0-3.5 2.8-5.8 6.4-5.8s6.4 2.3 6.4 5.8z" fill="currentColor" stroke="none" /><circle cx="17.2" cy="9" r="2.6" fill="currentColor" stroke="none" /><path d="M16.8 14.4c2.9.2 4.8 2 4.8 5.6h-4" fill="currentColor" stroke="none" /></>,
  walk: <><circle cx="13" cy="4.5" r="1.8" fill="currentColor" /><path d="M13 8l-3.2 2.4L8.5 13M13 8l2.2 3 3 .8M12 12l2.2 3 .8 5.5M11.6 13l-2.4 3-1.2 4.5" /></>,
  pin: <><path d="M12 21.5s-7-6-7-11.3a7 7 0 0 1 14 0c0 5.3-7 11.3-7 11.3z" fill="currentColor" stroke="none" /><circle cx="12" cy="10" r="2.6" fill="#fff" stroke="none" /></>,
  globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 2.6 4.5 5.6 4.5 9s-1.5 6.4-4.5 9c-3-2.6-4.5-5.6-4.5-9S9 5.6 12 3z" /></>,
  monitor: <><rect x="2.5" y="3.5" width="19" height="13" rx="2" /><path d="M8 21h8M12 16.5V21" /><path d="M12.6 6.5 10 10h3l-1.6 3" /></>,
  cross: <><path d="M3 7h13M13 4l3 3-3 3M3 12h18M3 17h13M13 14l3 3-3 3" /></>,
  pulse: <><path d="M3 12h4l2.5-6 4 12 2.5-6H21" /></>,
  medal: <><circle cx="12" cy="9.5" r="6" fill="currentColor" stroke="none" /><path d="m12 6.6.9 1.9 2 .3-1.5 1.4.4 2-1.8-1-1.8 1 .4-2-1.5-1.4 2-.3z" fill="#fff" stroke="none" /><path d="m8.5 14.5-1.5 7 5-3 5 3-1.5-7" /></>,
  phone: <><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z" fill="currentColor" stroke="none" /></>,
  list: <><path d="M8.5 6H21M8.5 12H21M8.5 18H21" /><circle cx="3.8" cy="6" r="1" fill="currentColor" /><circle cx="3.8" cy="12" r="1" fill="currentColor" /><circle cx="3.8" cy="18" r="1" fill="currentColor" /></>,
  check: <><circle cx="12" cy="12" r="9.2" /><path d="m7.8 12.2 3 3 5.4-6" /></>,
  clock: <><circle cx="12" cy="12" r="9.2" /><path d="M12 7v5.2l3.4 2" /></>,
  clockred: <><circle cx="12" cy="12" r="9.2" /><path d="M12 7v5.2l3.4 2M12 1.8V3.5" /></>,
  cal: <><rect x="3.5" y="5" width="17" height="16" rx="2.4" /><path d="M16 3v4M8 3v4M3.5 10.5h17M8 15h.01M12 15h.01M16 15h.01" /></>,
  help: <><circle cx="12" cy="12" r="9.2" /><path d="M9.4 9.3a2.7 2.7 0 0 1 5.2.8c0 1.8-2.6 2.2-2.6 4M12 17.4h.01" /></>,
  wrench: <><path d="M14.7 6.3a4.2 4.2 0 0 0-5.5 5.4L3.2 17.7l3.1 3.1 6-6a4.2 4.2 0 0 0 5.4-5.5l-2.6 2.6-2.5-.6-.6-2.5z" /></>,
  ride: <><circle cx="5.5" cy="16.5" r="3.2" /><circle cx="18.5" cy="16.5" r="3.2" /><path d="M5.5 16.5 9 9h5l4.5 7.5M9 9 7.5 6.5H5M13.5 9l1-2.5H17" /></>,
  lock: <><rect x="5" y="11" width="14" height="10" rx="2.2" /><path d="M8 11V7.5a4 4 0 0 1 8 0V11M12 15v2" /></>,
}
function Ico({ n, size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block', flexShrink: 0 }}>
      {ICON_PATHS[n]}
    </svg>)
}
// source tiles: icon, accent (icon + bar colour) and the soft circle behind the icon
const SRC_UI = {
  total: ['users', '#7C3AED', '#EDE9FE'], 'walk in': ['walk', '#16A34A', '#E3F5EA'], hyperlocal: ['pin', '#F97316', '#FFEDD5'],
  digital: ['globe', '#2563EB', '#DBEAFE'], aggregators: ['users', '#EF4444', '#FEE2E2'], 'dealer digital': ['monitor', '#0E9FB5', '#D3F1F5'],
  'cross sell': ['cross', '#2563EB', '#E0EAFF'], activity: ['pulse', '#7C3AED', '#EDE9FE'], mbo: ['medal', '#F59E0B', '#FEF3C7'], 'tele in': ['phone', '#16A34A', '#DCF5E7'],
}
const PIPE_UI = {
  all: ['list', '#2563EB', '#DBEAFE'], completed: ['check', '#16A34A', '#DCF5E7'], pending: ['clock', '#F97316', '#FFEDD5'], overdue: ['clockred', '#EF4444', '#FEE2E2'],
  calllater: ['cal', '#7C3AED', '#EDE9FE'], testride: ['ride', '#0EA5E9', '#E0F2FE'], casual: ['help', '#F97316', '#FFEDD5'], future: ['cal', '#2563EB', '#DBEAFE'],
  service: ['wrench', '#16A34A', '#DCF5E7'], closed: ['lock', '#64748B', '#E8ECF2'],
}

const SUBS = {
  all: '', completed: '(Within 3 hrs)', pending: '(Not completed within 3 hrs)', overdue: '(Not completed within 24 hrs)',
  calllater: '(Next follow-up scheduled)', testride: '(Test ride done)', casual: '(Based on remark)', future: '(Based on remark)',
  service: '(Based on remark)', closed: '(Based on disposition)',
}
const PIPE_ACCENT = { all: '#2563eb', completed: '#16a34a', pending: '#f59e0b', overdue: '#dc2626', calllater: '#7c3aed', testride: '#0ea5e9', casual: '#f59e0b', future: '#7c3aed', service: '#16a34a', closed: '#64748b' }

// pill colour classes (soft background, coloured text) from the existing keyword rules
const pillCls = (badge) => 'lp-' + (badge || 'badge-gray').replace('badge-', '')
const Pill = ({ name, kind }) =>
  name ? <span className={'lp-pill ' + pillCls(kind === 'disp' ? dispClass(name) : oppClass(name))}>{name}</span> : <span style={{ color: '#94A3B8' }}>—</span>

const COLS = [
  ['enq', 'Enquiry No.'], ['date', 'Enquiry Date'], ['mode', 'Enquiry Mode'], ['cust', 'Customer Name'], ['phone', 'Contact No.'],
  ['model', 'Model Name'], ['opp', 'Opportunity Sts'], ['disp', 'Followup Disposition'],
]

function pageList(cur, total) {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1)
  if (cur <= 4) return [1, 2, 3, 4, 5, '…', total]
  if (cur >= total - 3) return [1, '…', total - 4, total - 3, total - 2, total - 1, total]
  return [1, '…', cur - 1, cur, cur + 1, '…', total]
}

// Last 10 digits of an Indian mobile ("+91 98220 10001" -> "9822010001").
// Same rule as normalize_phone() in backend app/modules/leads/service.py.
function phone10(v) {
  let p = String(v || '').replace(/\D/g, '')
  if (p.length === 12 && p.startsWith('91')) p = p.slice(2)
  else if (p.length === 11 && p.startsWith('0')) p = p.slice(1)
  return p
}

// Shown in the walk-in form when the mobile number is already a customer.
// The PBA doesn't re-enter details: "Take lead" moves the latest enquiry to
// them (reopened if closed) and opens it to update the follow-up.
function ExistingCustomer({ data }) {
  const c = data.customer
  const latest = data.enquiries[0]
  return (
    <div style={{ gridColumn: '1 / -1', border: '1px solid #F5C77E', background: '#FFF8EC', borderRadius: 12, padding: 14 }}>
      <div style={{ fontWeight: 700, color: '#92400E', marginBottom: 8 }}>
        Phone number already exists — this customer is already in the CRM
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: '6px 16px', fontSize: 13 }}>
        <div><span className="muted-note">Name</span><div className="cell-primary">{c.full_name}</div></div>
        <div><span className="muted-note">Mobile</span><div>{c.phone}</div></div>
        <div><span className="muted-note">Alt. mobile</span><div>{c.alt_phone || '—'}</div></div>
        <div><span className="muted-note">City</span><div>{c.city || '—'}</div></div>
        <div><span className="muted-note">PIN code</span><div>{c.pincode || '—'}</div></div>
        <div><span className="muted-note">Email</span><div>{c.email || '—'}</div></div>
      </div>
      {data.enquiries.length > 0 && (
        <div className="table-wrap" style={{ marginTop: 12, background: '#fff', borderRadius: 8 }}>
          <table className="data-table">
            <thead><tr><th>Enquiry No</th><th>Date</th><th>Model</th><th>Stage</th><th>Opportunity Sts</th><th>PBA</th><th>Branch</th></tr></thead>
            <tbody>
              {data.enquiries.map((e) => (
                <tr key={e.lead_id}>
                  <td className="cell-muted">{e.enquiry_no}</td>
                  <td>{fmtDateTime(e.enquiry_at)}</td>
                  <td>{e.model_name || '—'}</td>
                  <td>{e.enquiry_stage || '—'}</td>
                  <td><Badge name={e.opportunity_status} /></td>
                  <td>{e.assigned_to || 'Unassigned'}</td>
                  <td>{e.branch_name || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {latest && (
        <div style={{ fontSize: 12.5, color: '#92400E', marginTop: 10 }}>
          “Take lead” assigns enquiry <b>{latest.enquiry_no}</b> to you{latest.enquiry_stage === 'CLOSED' ? ' and reopens it' : ''}.
          No new enquiry is created and the customer's details stay as they are — just update the follow-up.
        </div>
      )}
    </div>
  )
}

export default function LeadsPage() {
  const nav = useNavigate()
  const [tiles, setTiles] = useState([])
  const [pipeline, setPipeline] = useState([])
  const [lookups, setLookups] = useState(null)

  const [mode, setMode] = useState('total')
  const [bucket, setBucket] = useState('all')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [list, setList] = useState(null)

  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState(EMPTY_WALKIN)
  const [msg, setMsg] = useState('')

  const [pageSize, setPageSize] = useState(10)
  const [colsOpen, setColsOpen] = useState(false)
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [opp, setOpp] = useState('')
  const [disp, setDisp] = useState('')
  const [listOpen, setListOpen] = useState(false)   // the leads table opens in a pop-up when a card is clicked
  const [pop, setPop] = useState(null)             // 'date' | 'filters' | null
  const [draft, setDraft] = useState({ from: '', to: '', opp: '', disp: '' })
  const rangeParams = { date_from: dateFrom || undefined, date_to: dateTo || undefined }
  const [hidden, setHidden] = useState(() => { try { return JSON.parse(localStorage.getItem('sk-leads-hidden-cols') || '[]') } catch { return [] } })
  useEffect(() => { try { localStorage.setItem('sk-leads-hidden-cols', JSON.stringify(hidden)) } catch { /* ignore */ } }, [hidden])
  const show = (k) => !hidden.includes(k)
  const branch = useBranchFilter()   // CRE only: All my branches / one branch
  const bview = useBranchView()      // PBA under a branch login: my customers / whole branch
  const fuParams = useMemo(() => ({ ...(branch.branchId ? { branch_id: Number(branch.branchId) } : {}), date_from: dateFrom || undefined, date_to: dateTo || undefined }), [branch.branchId, dateFrom, dateTo])
  const [pbas, setPbas] = useState([])   // CRE walk-in form: PBAs of the chosen branch

  // Returning customer: as soon as a full mobile number is typed, ask the
  // server if it's already a customer. null = not checked / new customer.
  const [existing, setExisting] = useState(null)
  const [checking, setChecking] = useState(false)
  const phoneDigits = phone10(form.phone)
  useEffect(() => {
    if (!showForm || phoneDigits.length !== 10) { setExisting(null); setChecking(false); return }
    let alive = true
    setChecking(true)
    const t = setTimeout(() => {
      api.get('/customers/lookup', { params: { phone: phoneDigits } })
        .then((r) => { if (alive) setExisting(r.data.exists ? r.data : null) })
        .catch(() => { if (alive) setExisting(null) })
        .finally(() => { if (alive) setChecking(false) })
    }, 350)
    return () => { alive = false; clearTimeout(t) }
  }, [showForm, phoneDigits])

  function loadTiles() {
    if (!branch.ready) return
    const params = { ...branch.params, ...rangeParams }
    api.get('/leads/tiles', { params }).then((r) => setTiles(r.data)).catch(() => setTiles([]))
    api.get('/leads/pipeline', { params }).then((r) => setPipeline(r.data)).catch(() => setPipeline([]))
  }

  useEffect(() => {
    api.get('/lookups').then((r) => setLookups(r.data)).catch(() => setLookups(null))
  }, [])
  useEffect(() => { loadTiles() }, [branch.ready, branch.branchId, dateFrom, dateTo])

  // CRE walk-in form: reload the PBA list whenever the chosen branch changes
  useEffect(() => {
    if (!branch.show || !form.branch_id) { setPbas([]); return }
    api.get(`/me/branches/${form.branch_id}/pbas`).then((r) => setPbas(r.data)).catch(() => setPbas([]))
  }, [branch.show, form.branch_id])

  function loadList() {
    if (!branch.ready || !listOpen) return
    setList(null)
    api.get('/leads', { params: { mode, bucket, search: search || undefined, page, page_size: pageSize, ...branch.params, ...bview.params, ...rangeParams, opportunity: opp || undefined, disposition: disp || undefined } })
      .then((r) => setList(r.data))
      .catch(() => setList({ total: 0, page: 1, page_size: pageSize, rows: [] }))
  }

  // Re-fetch whenever a filter changes — this is what makes the tiles/pipeline clickable.
  useEffect(() => { loadList() }, [mode, bucket, page, pageSize, branch.ready, branch.branchId, bview.whole, dateFrom, dateTo, opp, disp, listOpen])

  function pickSource(key) { setMode(key); setPage(1); setListOpen(true) }
  function pickBucket(key) { setBucket(key); setPage(1); setListOpen(true) }
  function closeList() { setListOpen(false); setMode('total'); setBucket('all'); setSearch(''); setPage(1) }
  function clearFilters() { setMode('total'); setBucket('all'); setSearch(''); setOpp(''); setDisp(''); setDateFrom(''); setDateTo(''); setPage(1) }
  function submitSearch(e) { e.preventDefault(); setPage(1); loadList() }

  const setF = (k) => (e) => setForm({ ...form, [k]: e.target.value })
  // changing the branch clears the PBA picked for the old branch
  const setBranchF = (e) => setForm({ ...form, branch_id: e.target.value, assigned_user_id: '' })

  function openWalkin() {
    if (showForm) { setShowForm(false); return }
    // CRE: start on the branch the screen is filtered to (or their first branch)
    const startBranch = branch.branchId || (branch.branches.length === 1 ? String(branch.branches[0].branch_id) : '')
    setForm({ ...EMPTY_WALKIN, branch_id: branch.show ? startBranch : '' })
    setMsg('')
    setShowForm(true)
  }

  async function addWalkin(e) {
    e.preventDefault()
    setMsg('')
    try {
      const target = {
        // CRE: branch is required, PBA is optional (empty = unassigned in that branch)
        branch_id: form.branch_id ? Number(form.branch_id) : null,
        assigned_user_id: form.assigned_user_id ? Number(form.assigned_user_id) : null,
      }
      // Returning customer: the server moves their latest enquiry to this
      // PBA (no new enquiry, details unchanged) — then open it to update the follow-up.
      if (existing) {
        const { data } = await api.post('/leads', {
          ...target, full_name: existing.customer.full_name, phone: phoneDigits,
        })
        nav(`/leads/${data.lead_id}`)
        return
      }
      // several models of interest: the first row is the main model
      const extra = (form.more_models || []).filter((m) => m.model_id)
      const models = form.model_id
        ? [{ model_id: Number(form.model_id), color: form.color || null },
           ...extra.map((m) => ({ model_id: Number(m.model_id), color: m.color || null }))]
        : null
      const { more_models, ...formRest } = form
      const payload = {
        ...formRest,
        ...target,
        models,
        phone: phoneDigits || form.phone,
        mode_id: form.mode_id ? Number(form.mode_id) : null,
        model_id: form.model_id ? Number(form.model_id) : null,
      }
      const { data } = await api.post('/leads', payload)
      if (data.existing) { nav(`/leads/${data.lead_id}`); return }
      setMsg(`Lead ${data.enquiry_no} created.`)
      setForm(EMPTY_WALKIN); setShowForm(false)
      loadTiles(); setPage(1); loadList()
    } catch (err) {
      setMsg(err.response?.data?.detail || 'Could not create lead.')
    }
  }

  // Export the current filtered result set to CSV (fetches all matching rows, not just this page).
  async function exportCsv() {
    try {
      const { data } = await api.get('/leads', { params: { mode, bucket, search: search || undefined, page: 1, page_size: 100000, ...branch.params, ...rangeParams, opportunity: opp || undefined, disposition: disp || undefined } })
      const rows = data.rows || []
      const head = ['Enquiry No', 'Enquiry Date', 'Enquiry Mode', 'Customer', 'Contact', 'Model', 'Opportunity Status', 'Disposition', 'SLA']
      const body = rows.map((l) => [
        l.enquiry_no, l.enquiry_at || '', l.enquiry_mode || '', l.customer_name || '',
        l.contact_masked || '', l.model_name || '', l.opportunity_status || '', l.disposition || '', l.sla_flag || '',
      ])
      const csv = [head, ...body].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
      const a = document.createElement('a')
      a.href = url; a.download = 'leads.csv'; a.click()
      URL.revokeObjectURL(url)
    } catch { /* ignore */ }
  }

  const activeSourceLabel = tiles.find((t) => t.key === mode)?.label
  const activeBucketLabel = pipeline.find((p) => p.key === bucket)?.label
  const filtering = mode !== 'total' || bucket !== 'all' || !!search || !!opp || !!disp || !!dateFrom || !!dateTo
  // the ten source tiles exactly as the client's design: spelling variants ("Cross-Sell" / "Cross Sell") merged, nothing extra
  const TILE_ORDER = [['total', 'Total Leads'], ['walk in', 'Walkin Leads'], ['hyperlocal', 'Hyperlocal'], ['digital', 'Digital'], ['aggregators', 'Aggregators'],
    ['dealer digital', 'Dealer Digital'], ['cross sell', 'Cross Sell'], ['activity', 'Activity'], ['mbo', 'MBO'], ['tele in', 'Tele-In']]
  const shownTiles = TILE_ORDER.map(([nk, label]) => {
    const hit = tiles.filter((t) => normKey(t.key) === nk)
    return hit.length ? { key: hit[0].key, label, count: hit.reduce((a, t) => a + (t.count || 0), 0), nk } : { key: nk === 'total' ? 'total' : null, label, count: 0, nk }
  })
  const PIPE_ORDER = [['all', 'All Leads'], ['completed', 'Completed'], ['pending', 'Pending'], ['overdue', 'Overdue'], ['calllater', 'Call Later'],
    ['testride', 'Test Ride'], ['casual', 'Casual Enquiry'], ['future', 'Future Lead'], ['service', 'Service or Spare Part'], ['closed', 'Closed']]
  const shownPipe = PIPE_ORDER.map(([k, label]) => ({ key: k, label, count: pipeline.find((p) => p.key === k)?.count ?? 0 }))
  const todayIso = new Date(Date.now() + 330 * 60 * 1000).toISOString().slice(0, 10)
  const fmtD = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
  const dateLabel = !dateFrom && !dateTo ? 'All dates' : dateFrom === todayIso && dateTo === todayIso ? `Today, ${fmtD(todayIso)}`
    : `${dateFrom ? fmtD(dateFrom) : '…'} – ${dateTo ? fmtD(dateTo) : '…'}`
  const nFilters = (opp ? 1 : 0) + (disp ? 1 : 0)
  function openPop(which) {
    if (pop === which) { setPop(null); return }
    setDraft({ from: dateFrom, to: dateTo, opp, disp }); setPop(which)
  }
  function applyDate(from, to) { setDateFrom(from); setDateTo(to); setPage(1); setPop(null) }

  return (
    <Layout title="LEADS" sub="Track, manage and convert your leads">
      <style>{CSS}</style>
      <div className="lp">
      <div className="lp-top">
        <button type="button" className="lp-btn" style={{ padding: '9px 14px' }} onClick={() => nav('/future-customers')}>⏰ Future customers</button>
        {branch.show && <BranchFilter branch={branch} onChange={() => setPage(1)} />}
        {branch.show && <BranchViewToggle view={bview} onChange={() => setPage(1)} />}
        <div style={{ position: 'relative' }}>
          <button type="button" className="lp-btn" style={{ padding: '9px 14px' }} onClick={() => openPop('date')}>📅 {dateLabel} <span style={{ color: '#94a3b8' }}>⌄</span></button>
          {pop === 'date' && (
            <div className="lp-cols" style={{ minWidth: 260 }}>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
                <button type="button" className="lp-btn" style={{ padding: '3px 10px' }} onClick={() => applyDate(todayIso, todayIso)}>Today</button>
                <button type="button" className="lp-btn" style={{ padding: '3px 10px' }} onClick={() => applyDate(new Date(Date.now() + 330 * 60 * 1000 - 6 * 86400000).toISOString().slice(0, 10), todayIso)}>Last 7 days</button>
                <button type="button" className="lp-btn" style={{ padding: '3px 10px' }} onClick={() => applyDate(todayIso.slice(0, 8) + '01', todayIso)}>This month</button>
                <button type="button" className="lp-btn" style={{ padding: '3px 10px' }} onClick={() => applyDate('', '')}>All dates</button>
              </div>
              <label style={{ display: 'block', fontSize: 12 }}>From<input className="input" type="date" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} /></label>
              <label style={{ display: 'block', fontSize: 12, marginTop: 6 }}>To<input className="input" type="date" value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} /></label>
              <button type="button" className="btn btn-primary btn-sm" style={{ marginTop: 10, width: '100%' }} onClick={() => applyDate(draft.from, draft.to)}>Apply</button>
            </div>)}
        </div>
        <div style={{ position: 'relative' }}>
          <button type="button" className="lp-btn" style={{ padding: '9px 14px' }} onClick={() => openPop('filters')}>⛛ Filters{nFilters ? ` (${nFilters})` : ''}</button>
          {pop === 'filters' && (
            <div className="lp-cols" style={{ minWidth: 260 }}>
              <label style={{ display: 'block', fontSize: 12 }}>Opportunity status
                <select className="input" value={draft.opp} onChange={(e) => setDraft({ ...draft, opp: e.target.value })}>
                  <option value="">All</option>{lookups?.opportunity_statuses?.map((o) => <option key={o.id} value={o.name}>{o.name}</option>)}</select></label>
              <label style={{ display: 'block', fontSize: 12, marginTop: 6 }}>Followup disposition
                <select className="input" value={draft.disp} onChange={(e) => setDraft({ ...draft, disp: e.target.value })}>
                  <option value="">All</option>{lookups?.dispositions?.map((o) => <option key={o.id} value={o.name}>{o.name}</option>)}</select></label>
              <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                <button type="button" className="lp-btn" style={{ flex: 1, justifyContent: 'center' }} onClick={() => { setOpp(''); setDisp(''); setPage(1); setPop(null) }}>Reset</button>
                <button type="button" className="btn btn-primary btn-sm" style={{ flex: 1 }} onClick={() => { setOpp(draft.opp); setDisp(draft.disp); setPage(1); setPop(null); setListOpen(true) }}>Apply</button>
              </div>
            </div>)}
        </div>
        <button className="btn btn-primary" onClick={openWalkin}>{showForm ? 'Close' : '+ Add Lead'}</button>
      </div>
      {/* ---------- source tiles (counts from DB) ---------- */}
      <div className="lp-src">
        {shownTiles.map((t) => {
          const [ico, accent, soft] = SRC_UI[t.nk]
          const active = t.key != null && mode === t.key && t.key !== 'total'
          return (
            <div key={t.nk} className="lp-tile" onClick={() => t.key != null && pickSource(t.key)}
              style={active ? { borderColor: accent, boxShadow: `0 0 0 1px ${accent}` } : undefined}>
              <span className="ic" style={{ background: soft, color: accent }}><Ico n={ico} size={24} /></span>
              <div className="tx">
                <div className="l" title={t.label}>{t.label}</div>
                <div className="n" style={t.nk === 'total' ? { color: accent } : undefined}>{(t.count ?? 0).toLocaleString('en-IN')}</div>
                <div className="tr"><i style={{ background: accent }} /></div>
              </div>
            </div>)
        })}
      </div>

      {/* ---------- pipeline (counts from DB) ---------- */}
      <div className="lp-pipe">
        <div className="lp-h">Pipeline</div>
        <div className="lp-hs">Click on any status to view the leads</div>
        <div className="lp-pgrid">
          {shownPipe.map((p) => {
            const [pico, pacc, psoft] = PIPE_UI[p.key]
            const active = bucket === p.key
            return (
              <div key={p.key} className={'lp-p' + (active ? ' on' : '')} onClick={() => pickBucket(p.key)}>
                <span className="ic" style={{ background: psoft, color: pacc }}><Ico n={pico} size={22} /></span>
                <div className="tx">
                  <div className="l" title={p.label}>{p.label}</div>
                  <div className="n">{(p.count ?? 0).toLocaleString('en-IN')}</div>
                  <div className="c">{SUBS[p.key] ?? ''}</div>
                </div>
              </div>)
          })}
        </div>
      </div>

      {/* ---------- follow-ups (Today's / Pending / Completed / Overdue) ---------- */}
      {branch.ready && <FollowupCards params={fuParams} />}

      {/* ---------- add walk-in ---------- */}
      {showForm && (
        <div className="card" style={{ marginTop: 16 }}>
          <div className="card-header"><h3>New Walk-in Lead</h3></div>
          <form className="card-pad" onSubmit={addWalkin}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 14 }}>
              {branch.show && (
                <>
                  <div className="field"><label>Branch *</label>
                    <select className="input" value={form.branch_id} onChange={setBranchF} required>
                      <option value="">— select branch —</option>
                      {branch.branches.map((b) => <option key={b.branch_id} value={b.branch_id}>{b.name}</option>)}
                    </select></div>
                  <div className="field"><label>Assign to PBA</label>
                    <select className="input" value={form.assigned_user_id} onChange={setF('assigned_user_id')}
                            disabled={!form.branch_id}>
                      <option value="">— Leave unassigned —</option>
                      {pbas.map((p) => <option key={p.user_id} value={p.user_id}>{p.full_name} ({p.login_id})</option>)}
                    </select></div>
                  <div />
                </>
              )}
              {/* Mobile first: a number that's already a customer replaces the rest of the form */}
              <div className="field"><label>Mobile *</label>
                <input className="input" value={form.phone} onChange={setF('phone')} required
                       inputMode="numeric" placeholder="10-digit mobile number" />
                {checking && <div className="muted-note" style={{ fontSize: 11.5, marginTop: 4 }}>Checking number…</div>}
              </div>
              {existing ? (
                <ExistingCustomer data={existing} />
              ) : (<>
              <div className="field"><label>Full name *</label>
                <input className="input" value={form.full_name} onChange={setF('full_name')} required /></div>
              <div className="field"><label>Alt. mobile</label>
                <input className="input" value={form.alt_phone} onChange={setF('alt_phone')} /></div>
              <div className="field"><label>City</label>
                <input className="input" value={form.city} onChange={setF('city')} /></div>
              <div className="field"><label>Pincode</label>
                <input className="input" value={form.pincode} onChange={setF('pincode')} /></div>
              <div className="field"><label>Enquiry mode</label>
                <select className="input" value={form.mode_id} onChange={setF('mode_id')}>
                  <option value="">— select —</option>
                  {lookups?.enquiry_modes?.map((mm) => <option key={mm.id} value={mm.id}>{mm.name}</option>)}
                </select></div>
              <div className="field"><label>Model interested</label>
                <select className="input" value={form.model_id} onChange={setF('model_id')}>
                  <option value="">— select —</option>
                  {lookups?.models?.map((mm) => <option key={mm.id} value={mm.id}>{mm.name}</option>)}
                </select></div>
              <div className="field"><label>Colour</label>
                <input className="input" value={form.color} onChange={setF('color')} /></div>
              {form.model_id && (form.more_models || []).map((mm, i) => (
                <div key={i} style={{ gridColumn: 'span 2', display: 'flex', gap: 8, alignItems: 'flex-end' }}>
                  <div className="field" style={{ flex: 1, marginBottom: 0 }}><label>Another model</label>
                    <select className="input" value={mm.model_id}
                            onChange={(e) => setForm({ ...form, more_models: form.more_models.map((x, j) => j === i ? { ...x, model_id: e.target.value } : x) })}>
                      <option value="">— select —</option>
                      {lookups?.models?.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                    </select></div>
                  <div className="field" style={{ flex: 1, marginBottom: 0 }}><label>Colour</label>
                    <input className="input" value={mm.color}
                           onChange={(e) => setForm({ ...form, more_models: form.more_models.map((x, j) => j === i ? { ...x, color: e.target.value } : x) })} /></div>
                  <button type="button" className="btn btn-outline btn-sm"
                          onClick={() => setForm({ ...form, more_models: form.more_models.filter((_, j) => j !== i) })}>Remove</button>
                </div>
              ))}
              {form.model_id && (form.more_models || []).length < 5 && (
                <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                  <button type="button" className="btn btn-outline btn-sm"
                          onClick={() => setForm({ ...form, more_models: [...(form.more_models || []), { model_id: '', color: '' }] })}>+ Add another model</button>
                </div>
              )}
              <div className="field"><label>Lead type</label>
                <select className="input" value={form.lead_type} onChange={setF('lead_type')}>
                  <option value="SALES">SALES</option>
                  <option value="SERVICE">SERVICE</option>
                </select></div>
              </>)}
            </div>
            <div style={{ marginTop: 14, display: 'flex', gap: 10 }}>
              <button type="button" className="btn btn-outline" onClick={() => { setShowForm(false); setForm(EMPTY_WALKIN) }}>Cancel</button>
              <button className="btn btn-primary" disabled={checking}>
                {existing ? 'Take lead & update follow-up' : 'Create lead'}
              </button>
            </div>
            {msg && <div className="hint" style={{ marginTop: 12 }}>{msg}</div>}
          </form>
        </div>
      )}

      {/* ---------- all leads table (rows from DB) ---------- */}
      {listOpen && (
      <div className="lp-ov" onClick={closeList}>
      <div className="lp-dlg" onClick={(e) => e.stopPropagation()}>
      <div className="lp-tbl">
        <div className="lp-th">
          <div className="lp-h">All Leads {list && <span style={{ fontWeight: 500, color: '#64748b', letterSpacing: 0 }}>({list.total.toLocaleString('en-IN')})</span>}</div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', flex: '1 1 auto', justifyContent: 'flex-end' }}>
            <form onSubmit={submitSearch} className="lp-sr">
              <span style={{ color: '#94a3b8' }}>⌕</span>
              <input placeholder="Search by name, contact no. or enquiry no." value={search} onChange={(e) => setSearch(e.target.value)} />
            </form>
            <button type="button" className="lp-btn" onClick={exportCsv}>⬇ Export</button>
            <button type="button" className="lp-btn" onClick={closeList} aria-label="Close" style={{ fontSize: 16 }}>✕</button>
            <div style={{ position: 'relative' }}>
              <button type="button" className="lp-btn" onClick={() => setColsOpen((o) => !o)}>⚙ Column Settings</button>
              {colsOpen && (
                <div className="lp-cols">
                  {COLS.map(([k, l]) => (
                    <label key={k}><input type="checkbox" checked={show(k)}
                      onChange={() => setHidden((h) => (h.includes(k) ? h.filter((x) => x !== k) : [...h, k]))} />{l}</label>))}
                  <button type="button" className="lp-btn" style={{ marginTop: 6, width: '100%', justifyContent: 'center' }} onClick={() => setColsOpen(false)}>Done</button>
                </div>)}
            </div>
          </div>
        </div>

        {filtering && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '0 16px 12px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12, color: '#64748B', fontWeight: 600 }}>Filtered by:</span>
            {mode !== 'total' && <span className="lp-pill lp-sky">Source: {activeSourceLabel || mode}</span>}
            {bucket !== 'all' && <span className="lp-pill lp-sky">Status: {activeBucketLabel || bucket}</span>}
            {search && <span className="lp-pill lp-sky">Search: “{search}”</span>}
            {(dateFrom || dateTo) && <span className="lp-pill lp-sky">Date: {dateLabel}</span>}
            {opp && <span className="lp-pill lp-sky">Opportunity: {opp}</span>}
            {disp && <span className="lp-pill lp-sky">Disposition: {disp}</span>}
            <button type="button" className="lp-btn" style={{ padding: '3px 10px' }} onClick={clearFilters}>Clear all</button>
          </div>
        )}

        <div className="lp-tw">
          <table className="lp-t">
            <colgroup>
              {(() => {
                const W = { enq: 11, date: 11, mode: 11, cust: 12, phone: 10, model: 11, opp: 17, disp: 16 }
                const vis = COLS.filter(([k]) => show(k)).map(([k]) => [k, W[k]])
                const tot = vis.reduce((a, [, w]) => a + w, 0) + 6
                return (<>{vis.map(([k, w]) => <col key={k} style={{ width: (w / tot * 100).toFixed(2) + '%' }} />)}<col style={{ width: (6 / tot * 100).toFixed(2) + '%' }} /></>)
              })()}
            </colgroup>
            <thead>
              <tr>
                {COLS.filter(([k]) => show(k)).map(([k, l]) => <th key={k}>{l}</th>)}
                <th style={{ textAlign: 'center' }}>Details</th>
              </tr>
            </thead>
            <tbody>
              {list?.rows?.map((l) => (
                <tr key={l.lead_id}>
                  {show('enq') && <td>{l.enquiry_no}</td>}
                  {show('date') && <td>{(() => { const [d, ...t] = String(fmtDateTime(l.enquiry_at) || '—').split(', '); return (<><div>{d}</div>{t.length > 0 && <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>{t.join(', ')}</div>}</>) })()}</td>}
                  {show('mode') && <td>{l.enquiry_mode || '—'}</td>}
                  {show('cust') && <td style={{ fontWeight: 600 }} title={l.customer_name}>{l.customer_name}{!l.is_mine && <div className="muted-note" style={{ fontWeight: 400 }}>PBA: {l.assigned_pba} · view only</div>}</td>}
                  {show('phone') && <td>{l.contact_masked}</td>}
                  {show('model') && <td>{l.model_name || '—'}</td>}
                  {show('opp') && <td><Pill name={l.opportunity_status} /></td>}
                  {show('disp') && <td><Pill name={l.disposition} kind="disp" /></td>}
                  <td style={{ textAlign: 'center' }}><button type="button" className="lp-eye" title="View details" onClick={() => nav(`/leads/${l.lead_id}`)}><img src="/image/eye.png" width={16} height={12} alt="view" /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
          {!list && <Loading />}
          {list && list.rows.length === 0 && <Empty>No leads match this filter.</Empty>}
        </div>

        {list && list.total > 0 && (
          <div className="lp-ft">
            <span>Showing {(page - 1) * pageSize + 1} to {Math.min(page * pageSize, list.total)} of {list.total.toLocaleString('en-IN')} leads</span>
            <div className="lp-pg">
              <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>‹</button>
              {pageList(page, Math.max(1, Math.ceil((list?.total || 0) / pageSize))).map((n, i) => n === '…' ? <span key={'e' + i}>…</span>
                : <button type="button" key={n} className={n === page ? 'on' : ''} onClick={() => setPage(n)}>{n}</button>)}
              <button type="button" disabled={page >= Math.max(1, Math.ceil((list?.total || 0) / pageSize))} onClick={() => setPage(page + 1)}>›</button>
            </div>
            <span>Rows per page:{' '}
              <select value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1) }}
                style={{ border: '1px solid #e6ebf4', borderRadius: 8, padding: '6px 10px', fontSize: 13.5, fontFamily: 'inherit', background: '#fff' }}>
                {[10, 25, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
              </select></span>
          </div>
        )}
      </div>
      </div>
      </div>
      )}
      </div>
    </Layout>
  )
}