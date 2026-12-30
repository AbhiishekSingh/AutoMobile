import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Layout from '../../components/Layout'
import { Sla, Empty, Loading, Pager } from '../../components/ui'
import api from '../../lib/api'
import BranchFilter, { useBranchFilter } from '../../components/BranchFilter'
import { useAuth } from '../../lib/auth'
import FollowupHistory, { ViewSwitch } from './FollowupHistory'

function copyText(t) {
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(t)
  return new Promise((ok) => {   // plain-http fallback
    const a = document.createElement('textarea'); a.value = t; a.style.position = 'fixed'; a.style.opacity = '0'
    document.body.appendChild(a); a.select(); try { document.execCommand('copy') } catch { /* ignore */ } a.remove(); ok()
  })
}

// compact date for the When column: no year for the current year (03 Jul, 5:36 pm)
function whenText(v) {
  if (!v) return '—'
  const d = new Date(v)
  const t = d.toLocaleString('en-IN', { day: '2-digit', month: 'short', ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }), hour: 'numeric', minute: '2-digit', hour12: true })
  return t.replace(/\b(am|pm)\b/i, (m) => m.toLowerCase())
}

const BUCKETS = [
  { key: 'all', label: 'All' },
  { key: 'overdue', label: 'Overdue' },
  { key: 'today', label: 'Today' },
  { key: 'upcoming', label: 'Upcoming' },
]

const BUCKET_BADGE = {
  overdue: 'badge-red',
  today: 'badge-amber',
  upcoming: 'badge-green',
}

function Shell({ embedded, children, ...p }) {
  return embedded ? <>{children}</> : <Layout {...p}>{children}</Layout>
}

// embedded = shown inside the CRE Leads page; source = '' | WALKIN | CSV
function ScheduleView({ embedded = false, source = '', onCounts, extraFilter = null, switcher = null }) {
  const nav = useNavigate()
  const [bucket, setBucket] = useState('all')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [data, setData] = useState(null)
  const pageSize = 20
  const [copied, setCopied] = useState(null)
  const branch = useBranchFilter()   // CRE only: All my branches / one branch

  function load() {
    if (!branch.ready) return
    setData(null)
    api.get('/followups', { params: { bucket, search: search || undefined, page, page_size: pageSize, ...branch.params, source: source || undefined } })
      .then((r) => { setData(r.data); onCounts && onCounts(r.data.counts) })
      .catch(() => setData({ total: 0, page: 1, page_size: pageSize, counts: {}, rows: [] }))
  }
  useEffect(() => { setPage(1) }, [source])
  useEffect(() => { load() }, [bucket, page, source, branch.ready, branch.branchId])

  function submit(e) { e.preventDefault(); setPage(1); load() }
  const counts = data?.counts || {}

  return (
    <Shell embedded={embedded} title="Follow Ups" sub="Scheduled calls & next actions">
      <div className="card">
        <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            {switcher}
            {BUCKETS.map((b) => (
              <button key={b.key}
                      className={'btn btn-sm ' + (bucket === b.key ? 'btn-primary' : 'btn-outline')}
                      onClick={() => { setBucket(b.key); setPage(1) }}>
                {b.label} <strong style={{ marginLeft: 6 }}>{counts[b.key] ?? 0}</strong>
              </button>
            ))}
          </div>
          <form onSubmit={submit} style={{ display: 'flex', gap: 8 }}>
            <BranchFilter branch={branch} onChange={() => setPage(1)} />
            {extraFilter}
            <input className="input" style={{ maxWidth: 220 }} placeholder="Search name / phone / enquiry"
                   value={search} onChange={(e) => setSearch(e.target.value)} />
            <button className="btn btn-outline btn-sm">Search</button>
          </form>
        </div>
        <div className="table-wrap">
          <style>{`.fu-table{width:100%;font-size:13px}.fu-table th,.fu-table td{padding:11px 10px;vertical-align:middle}.fu-table th:first-child,.fu-table td:first-child{padding-left:14px}.fu-table td.nw,.fu-table th.nw{white-space:nowrap;width:1%}.fu-table .sub{display:block;font-size:12px;color:#64748b;margin-top:2px;line-height:1.3}`}</style>
          <table className="data-table fu-table">
            <thead>
              <tr><th className="nw">When</th><th className="nw">Enquiry No</th><th>Customer</th><th>Model</th><th className="nw">Source</th><th>Status</th><th className="nw">SLA</th></tr>
            </thead>
            <tbody>
              {data?.rows?.map((f) => (
                <tr key={f.lead_id} style={{ cursor: 'pointer' }} onClick={() => nav(`/leads/${f.lead_id}`)}>
                  <td className="nw">
                    <span className={'badge ' + (BUCKET_BADGE[f.bucket] || 'badge-gray')}>{f.bucket}</span>
                    <span className="sub" style={{ marginTop: 3 }}>{whenText(f.next_followup_at)}</span>
                  </td>
                  <td className="nw cell-muted">{f.enquiry_no}</td>
                  <td><span className="cell-primary" style={{ fontWeight: 600 }}>{f.customer_name}</span>{f.contact
                    ? <button type="button" title="Copy number" className="sub"
                        onClick={(e) => { e.stopPropagation(); copyText(f.contact).then(() => { setCopied(f.lead_id); setTimeout(() => setCopied((c) => (c === f.lead_id ? null : c)), 1400) }) }}
                        style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 2, background: 'none', border: 0, padding: 0, cursor: 'pointer', font: 'inherit', fontSize: 12, whiteSpace: 'nowrap', color: copied === f.lead_id ? '#16a34a' : '#64748b' }}>
                        {f.contact}
                        {copied === f.lead_id ? <b>✓</b> : <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>}
                      </button>
                    : <span className="sub" style={{ whiteSpace: 'nowrap' }}>{f.contact_masked}</span>}</td>
                  <td>{f.model_name || '—'}</td>
                  <td className="nw">{f.source ? <span style={{ display: 'inline-block', padding: '1px 8px', borderRadius: 99, fontSize: 11, fontWeight: 600, ...(f.source === 'WALKIN' ? { background: '#dcfce7', color: '#166534' } : { background: '#e0e7ff', color: '#3730a3' }) }}>{f.source === 'WALKIN' ? 'Walkin' : 'LeadSquare'}</span> : '—'}</td>
                  <td><span style={{ fontWeight: 600 }}>{f.opportunity_status || '—'}</span><span className="sub">{f.disposition || '—'}</span></td>
                  <td className="nw"><Sla flag={f.sla_flag} state={f.sla_state} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          {!data && <Loading />}
          {data && data.rows.length === 0 && <Empty>No follow-ups in this view.</Empty>}
        </div>
        {data && <Pager total={data.total} page={page} pageSize={pageSize} onPage={setPage} />}
      </div>
    </Shell>
  )
}

// CRE / Owner / GM / Admin get a switch inside the Follow-up schedule tab: Schedule (who to call next) | Updates history (what was done, by whom).
export default function FollowupsPage(props) {
  const { user } = useAuth()
  const [view, setView] = useState('schedule')
  const canHistory = !!props.embedded && ['CRE', 'OWNER', 'GM', 'ADMIN'].includes(user?.role)
  const switcher = canHistory ? <ViewSwitch view={view} onChange={setView} /> : null
  return canHistory && view === 'history'
    ? <FollowupHistory switcher={switcher} source={props.source} extraFilter={props.extraFilter} />
    : <ScheduleView {...props} switcher={switcher} />
}
