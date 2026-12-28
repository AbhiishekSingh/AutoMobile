// The customers behind a dashboard number (card, chart slice or bar). One list for everything; a row opens the whole journey.
import { useEffect, useMemo, useState } from 'react'
import { Loading } from '../../components/ui'
import api from '../../lib/api'
import { LeadModal, LR_CSS } from '../leadreports/LeadReportsPage'

export default function DrillModal({ drill, params, onClose }) {
  const [d, setD] = useState(null)
  const [s, setS] = useState('')
  const [lead, setLead] = useState(null)
  useEffect(() => {
    setD(null)
    api.get('/owner/home/drill', { params: { ...params, metric: drill.metric, ...(drill.model ? { model: drill.model } : {}) } }).then((r) => setD(r.data)).catch(() => setD(false))
  }, [drill, params])
  const rows = useMemo(() => {
    if (!d) return []
    const t = s.trim().toLowerCase()
    return t ? d.rows.filter((r) => `${r.customer} ${r.phone} ${r.enquiry_no}`.toLowerCase().includes(t)) : d.rows
  }, [d, s])
  const csv = () => {
    const q = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"'
    const head = ['Customer', 'Phone', 'Branch', 'PBA', 'CRE', 'Model', 'Detail', 'Stage']
    const body = rows.map((r) => [r.customer, r.phone, r.branch, r.pba, r.cre, r.model, r.detail, (r.stage || '').replace(/_/g, ' ')])
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob(['\ufeff' + [head, ...body].map((x) => x.map(q).join(',')).join('\n')], { type: 'text/csv' }))
    a.download = (d ? d.label : 'customers') + '.csv'; a.click(); URL.revokeObjectURL(a.href)
  }
  return (
    <div className="lr">
      <style>{LR_CSS}</style>
      <div className="lr-ov" onClick={onClose}>
        <div className="lr-dlg" onClick={(e) => e.stopPropagation()}>
          <div className="lr-hd">
            <div><div className="lr-h" style={{ fontSize: 18 }}>{d ? d.label : 'Customers'}</div>
              <div className="lr-hs">{d ? `${d.total} customer${d.total === 1 ? '' : 's'} · same period and branch as the dashboard · click a row to see the whole journey` : ''}</div></div>
            <div style={{ display: 'flex', gap: 8 }}>
              <input className="lr-in" placeholder="Search name / phone" value={s} onChange={(e) => setS(e.target.value)} />
              <button className="lr-btn" onClick={csv} disabled={!rows.length}>⬇ Excel</button>
              <button className="lr-x" onClick={onClose} aria-label="Close">✕</button>
            </div>
          </div>
          {d === null && <Loading />}
          {d === false && <div className="lr-empty">Could not load the list.</div>}
          {d && (
            <div className="lr-tw" style={{ marginTop: 10 }}>
              <table className="lr-t">
                <thead><tr><th className="l">Customer</th><th className="l">Phone</th><th className="l">Branch</th><th className="l">PBA</th><th className="l">CRE</th><th className="l">Model</th><th className="l">Detail</th><th className="l">Stage</th><th /></tr></thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={r.lead_id + '-' + i} className="ck" onClick={() => setLead(r.lead_id)}>
                      <td>{r.customer}</td><td className="l">{r.phone}</td><td className="l">{r.branch}</td>
                      <td className="l">{r.pba ? <span className="lr-tag lr-tp">{r.pba}</span> : '—'}</td>
                      <td className="l">{r.cre ? <span className="lr-tag lr-tc">{r.cre}</span> : '—'}</td>
                      <td className="l">{r.model || '—'}</td><td className="l">{r.detail}</td>
                      <td className="l"><span className="lr-st">{(r.stage || '').replace(/_/g, ' ')}</span></td>
                      <td style={{ color: '#2563eb', fontWeight: 600, whiteSpace: 'nowrap' }}>Journey ›</td>
                    </tr>))}
                  {!rows.length && <tr><td colSpan={9} className="lr-empty">No customers behind this number.</td></tr>}
                </tbody>
              </table>
            </div>)}
        </div>
      </div>
      {lead && <LeadModal id={lead} onClose={() => setLead(null)} />}
    </div>)
}
