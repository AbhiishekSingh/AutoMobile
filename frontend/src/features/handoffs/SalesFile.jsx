// Read-only cards for the Owner / GM / Admin customer file: follow-ups (PBA + CRE), quotation, test rides and the CRE's after-delivery feedback.
import KV from '../../components/KV'
import { fmtDate, fmtDateTime } from '../../components/ui'

const CSS = `
.sf-chips{display:flex;flex-wrap:wrap;gap:8px;padding:14px 20px 4px}
.sf-chip{border:1px solid #e5e9f0;border-radius:10px;padding:8px 14px;background:#fff;min-width:118px}
.sf-chip b{display:block;font-size:17px;color:#14213d;line-height:1.2}.sf-chip span{font-size:11.5px;color:#6b7a90}
.sf-chip.red{background:#fdeceb;border-color:#f5c6c2}.sf-chip.red b{color:#b3261e}
.sf-chip.green{background:#e8f6ee;border-color:#bfe3cd}.sf-chip.green b{color:#17673a}
.sf-chip.amber{background:#fff4e0;border-color:#f3d9a4}.sf-chip.amber b{color:#8a5a00}
.sf-tbl{width:100%;border-collapse:collapse;font-size:13px}
.sf-tbl th{text-align:left;font-weight:600;font-size:12px;color:#6b7a90;padding:9px 12px;background:#fafbfc;border-bottom:1px solid #edf0f4}
.sf-tbl td{padding:10px 12px;border-bottom:1px solid #f1f3f6;vertical-align:top}
.sf-wrap{overflow-x:auto;padding:8px 8px 10px}
.sf-tag{display:inline-block;font-size:11px;font-weight:700;padding:2px 8px;border-radius:20px;margin-left:6px}
.sf-tag.PBA{background:#e6efff;color:#1d4ed8}.sf-tag.CRE{background:#f1e8ff;color:#6d28d9}
.sf-no{color:#b3261e;font-size:11.5px;font-weight:600}
.sf-note{padding:18px 20px;color:#6b7a90;font-size:13.5px}
.sf-opp{display:inline-block;padding:3px 11px;border-radius:20px;font-weight:700;font-size:12.5px;background:#fff4e0;color:#8a5a00}
.sf-opp.hot{background:#fdeceb;color:#b3261e}.sf-opp.warm{background:#fff4e0;color:#8a5a00}.sf-opp.cold,.sf-opp.future,.sf-opp.standard{background:#eaf1fb;color:#1d4ed8}.sf-opp.booking{background:#e8f6ee;color:#17673a}
.sf-stars{letter-spacing:2px;color:#e0a100}
.sf-quote{border-top:1px solid #edf0f4}.sf-quote:first-of-type{border-top:0}
.sf-qhead{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center;padding:14px 20px 0;font-size:13px;color:#5b6b82}.sf-qhead b{color:#14213d;font-size:14px}
`
const inr = (n) => (n === null || n === undefined ? null : '₹ ' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 0 }))
const title = (s) => (s ? String(s).replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (m) => m.toUpperCase()) : null)

export function OppChip({ name }) {
  if (!name) return <span>—</span>
  const k = name.toLowerCase()
  const cls = k.includes('hot') ? 'hot' : k.includes('warm') ? 'warm' : k.includes('book') ? 'booking' : k.includes('future') ? 'future' : 'standard'
  return <span className={`sf-opp ${cls}`}>{name}</span>
}

function Chip({ v, l, tone }) { return <div className={`sf-chip ${tone || ''}`}><b>{v}</b><span>{l}</span></div> }

export function FollowupsCard({ d }) {
  const s = d.summary || {}
  const calls = d.calls || []
  return (
    <div className="card">
      <style>{CSS}</style>
      <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h3>Follow-ups</h3><span>Opportunity status: <OppChip name={d.opportunity} /></span>
      </div>
      {!calls.length
        ? <div className="sf-note">No follow-up call has been recorded yet.{s.first_flag === 'RED' ? ' The first call is more than 3 hours late.' : ''}</div>
        : <>
          <div className="sf-chips">
            <Chip v={s.total} l={`calls · ${s.pba} PBA, ${s.cre} CRE`} />
            <Chip v={s.first_flag === 'GREEN' ? 'On time' : s.first_flag === 'RED' ? 'Late' : '—'} l="first call (within 3 hrs)" tone={s.first_flag === 'GREEN' ? 'green' : s.first_flag === 'RED' ? 'red' : ''} />
            <Chip v={s.last_call ? fmtDate(s.last_call) : '—'} l={s.days_since !== null && s.days_since !== undefined ? `last contact · ${s.days_since} day${s.days_since === 1 ? '' : 's'} ago` : 'last contact'} />
            <Chip v={s.next ? fmtDate(s.next) : 'None set'} l={s.overdue ? 'next follow-up · overdue' : 'next follow-up'} tone={s.overdue ? 'red' : ''} />
          </div>
          <div className="sf-wrap">
            <table className="sf-tbl">
              <thead><tr><th>Date</th><th>Called by</th><th>Result</th><th>Remark / what the customer said</th><th>Next call</th></tr></thead>
              <tbody>
                {calls.map((c, i) => (
                  <tr key={i}>
                    <td style={{ whiteSpace: 'nowrap' }}>{fmtDateTime(c.when)}</td>
                    <td>{c.by || '—'}{c.role && <span className={`sf-tag ${c.role}`}>{c.role}</span>}</td>
                    <td>{c.reached ? [title(c.outcome), c.disposition].filter(Boolean).join(' · ') || 'Spoke to customer' : <span className="sf-no">Not reached</span>}
                      {c.opportunity && <div style={{ marginTop: 4 }}><OppChip name={c.opportunity} /></div>}</td>
                    <td>{[c.remark, c.customer_said && `“${c.customer_said}”`].filter(Boolean).join(' · ') || '—'}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{c.next ? fmtDate(c.next) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>}
    </div>
  )
}

export function QuotationCard({ d, hidePrice }) {
  const qs = d.quotations || []
  return (
    <div className="card">
      <style>{CSS}</style>
      <div className="card-header"><h3>Quotation</h3></div>
      {!qs.length && <div className="sf-note">No quotation has been shared with this customer yet.</div>}
      {qs.map((q, i) => (
        <div className="sf-quote" key={q.no}>
          <div className="sf-qhead"><b>{q.no}</b>{i === 0 && qs.length > 1 && <span>(latest)</span>}<span>{fmtDate(q.when)}</span>{q.by && <span>by {q.by}</span>}<span>{title(q.status)}</span></div>
          <div className="kv-wrap">
            <KV items={[
              ['Model', q.model], ['Colour', q.color],
              ['On-road price', inr(q.on_road)], ['Discount / offered price', hidePrice ? null : inr(q.offered)],
              ['Payment type', title(q.payment_type)], ['Down payment', inr(q.down_payment)],
              ['Registration type', title(q.reg_type)], ['Engine warranty', q.engine_warranty_years ? `${q.engine_warranty_years} years` : null],
              ['We give', (q.gives || []).join(', ') || null], ['Valid until', q.valid_until ? fmtDate(q.valid_until) : null],
              ...(q.emi && q.emi.length ? [['EMI options', q.emi.map((e) => `${e.months} months: ${inr(e.emi) || '—'}${e.roi ? ` @ ${e.roi}%` : ''}`).join('  |  '), 'wide']] : []),
            ].map(([k, v, w]) => (w ? [k, v || '—', w] : [k, v || '—']))} />
          </div>
        </div>
      ))}
    </div>
  )
}

export function TestRideCard({ d }) {
  const rs = d.test_rides || []
  return (
    <div className="card">
      <style>{CSS}</style>
      <div className="card-header"><h3>Test ride</h3></div>
      {!rs.length
        ? <div className="sf-note">No test ride has been booked for this customer.</div>
        : <div className="sf-wrap">
          <table className="sf-tbl">
            <thead><tr><th>Date</th><th>Status</th><th>Model</th><th>Colour</th><th>Where</th><th>Slot</th></tr></thead>
            <tbody>{rs.map((r, i) => (
              <tr key={i}><td style={{ whiteSpace: 'nowrap' }}>{fmtDateTime(r.when)}</td><td><b>{title(r.status) || '—'}</b></td><td>{r.model || '—'}</td><td>{r.color || '—'}</td><td>{r.place || '—'}</td><td>{r.slot || '—'}</td></tr>
            ))}</tbody>
          </table>
        </div>}
    </div>
  )
}

const Stars = ({ n }) => <span><span className="sf-stars">{'★'.repeat(n || 0)}{'☆'.repeat(5 - (n || 0))}</span> {n}/5</span>

export function ReviewCard({ d }) {
  const r = d.review
  return (
    <div className="card">
      <style>{CSS}</style>
      <div className="card-header"><h3>CRE feedback</h3></div>
      {!r
        ? <div className="sf-note">The CRE has not recorded the after-delivery feedback yet. It is taken after the bike is delivered.</div>
        : <div className="kv-wrap">
          <KV items={[
            ['Review date', r.date ? fmtDate(r.date) : '—'], ['Taken by (CRE)', r.by || '—'],
            ['Product satisfaction', <Stars key="p" n={r.product} />], ['Customer experience', <Stars key="e" n={r.experience} />],
            ['Status', r.status || '—'], ['Calls made', r.attempts || '—'],
            ['What the customer said', r.feedback || '—', 'wide'], ['CRE remarks', r.remarks || '—', 'wide'],
          ]} />
        </div>}
    </div>
  )
}
