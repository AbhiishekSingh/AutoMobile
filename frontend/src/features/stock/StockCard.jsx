// Stock at the showroom, read-only: a Vehicles tab (each bike with chassis / engine and where it is, with the customer) and an
// Accessories tab (helmets, gloves, jackets, parking covers).
import { useEffect, useMemo, useState } from 'react'
import api from '../../lib/api'

const KINDS = [['HELMET', 'Helmets'], ['GLOVES', 'Gloves'], ['JACKET', 'Jackets'], ['PARKING_COVER', 'Parking covers']]
const ST = { IN_STOCK: ['In stock', '#DBEAFE', '#1E3A8A'], ALLOTTED: ['Allotted', '#D1FAE5', '#065F46'], INVOICED: ['Invoiced', '#FEF3C7', '#78350F'], DELIVERED: ['Delivered', '#EDE9FE', '#4C1D95'] }

const CSS = `
.sc-tabs{display:flex;gap:8px;margin-bottom:14px;flex-wrap:wrap}
.sc-tab{font-family:inherit;font-size:13px;font-weight:600;padding:8px 16px;border-radius:99px;border:1px solid #E2E8F0;background:#fff;color:#334155;cursor:pointer}.sc-tab b{margin-left:5px}
.sc-tab.on{background:#020617;border-color:#020617;color:#fff}
.sc-box{border:1px solid #eee;border-radius:10px;padding:12px}.sc-box .n{font-size:26px;font-weight:700}
.sc-bar{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:12px}.sc-bar select,.sc-bar input{font-family:inherit;font-size:13px;padding:8px 12px;border:1px solid #D9E2EC;border-radius:9px;background:#fff}.sc-bar input{flex:1;min-width:180px}
.sc-pill{display:inline-block;padding:3px 11px;border-radius:99px;font-size:11.5px;font-weight:600;white-space:nowrap}
.sc-mono{font-variant-numeric:tabular-nums;letter-spacing:.2px;white-space:nowrap}
`

function Pager({ n, page, set, PAGE }) {
  if (n <= PAGE) return null
  const pages = Math.ceil(n / PAGE), cur = Math.min(page, pages - 1)
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 10, fontSize: 12.5, color: '#64748B' }}>
      <span>{cur * PAGE + 1}–{Math.min(n, cur * PAGE + PAGE)} of {n}</span>
      <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <button type="button" className="btn btn-sm" disabled={cur === 0} onClick={() => set(cur - 1)}>‹ Prev</button>
        <b>{cur + 1} / {pages}</b>
        <button type="button" className="btn btn-sm" disabled={cur >= pages - 1} onClick={() => set(cur + 1)}>Next ›</button>
      </span>
    </div>
  )
}

function Pill({ s }) { const [t, bg, fg] = ST[s] || ST.IN_STOCK; return <span className="sc-pill" style={{ background: bg, color: fg }}>{t}</span> }

export default function StockCard({ params, size = 10 }) {   // size = rows per page (10 on the PBA dashboard, 5 on the branch screen)
  const PAGE = size
  const [d, setD] = useState(null)          // accessories (quantity stock)
  const [v, setV] = useState(null)          // the bikes
  const [tab, setTab] = useState('veh')
  const [vf, setVf] = useState({ model: '', status: '', q: '' })
  const [af, setAf] = useState({ kind: '', q: '' })
  const [vp, setVp] = useState(0)
  const [ap, setAp] = useState(0)
  const key = JSON.stringify(params || {})
  useEffect(() => {
    setD(null); setV(null)
    api.get('/stock/summary', { params }).then((r) => setD(r.data)).catch(() => setD(false))
    api.get('/vstock/showroom', { params }).then((r) => setV(r.data)).catch(() => setV(false))
  }, [key])

  const models = useMemo(() => (v && v.rows ? [...new Set(v.rows.map((r) => r.model).filter(Boolean))].sort() : []), [v])
  const vrows = useMemo(() => {
    if (!v || !v.rows) return []
    const q = vf.q.trim().toLowerCase()
    return v.rows.filter((r) => (!vf.model || r.model === vf.model) && (!vf.status || r.status === vf.status)
      && (!q || [r.model, r.color, r.chassis_no, r.engine_no, r.customer].some((x) => (x || '').toLowerCase().includes(q))))
  }, [v, vf])
  const accItems = useMemo(() => (d && d.items ? d.items.filter((i) => i.kind !== 'VEHICLE') : []), [d])
  const arows = useMemo(() => {
    const q = af.q.trim().toLowerCase()
    return accItems.filter((i) => (!af.kind || i.kind === af.kind) && (!q || (i.label || '').toLowerCase().includes(q)))
  }, [accItems, af])
  const accTotal = d && d.kinds ? KINDS.reduce((n, [k]) => n + (d.kinds[k]?.available_total || 0), 0) : 0

  if (d === false && v === false) return null
  return (
    <div className="card" style={{ marginBottom: 16 }}>
      <style>{CSS}</style>
      <div className="card-header"><h3>Stock at showroom</h3></div>
      <div className="card-pad">
        <div className="sc-tabs">
          <button type="button" className={'sc-tab' + (tab === 'veh' ? ' on' : '')} onClick={() => setTab('veh')}>Vehicles <b>{v && v.counts ? v.counts.in_showroom : ''}</b></button>
          <button type="button" className={'sc-tab' + (tab === 'acc' ? ' on' : '')} onClick={() => setTab('acc')}>Accessories <b>{d ? accTotal : ''}</b></button>
        </div>

        {tab === 'veh' && (v === null ? <div className="muted-note">Loading…</div> : v === false ? <div className="muted-note">Vehicle stock could not be loaded.</div> : (<>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))', gap: 12, marginBottom: 12 }}>
            {[['In showroom', v.counts.in_showroom], ['Allotted to a customer', v.counts.allotted], ['Invoiced, not delivered', v.counts.invoiced], ['Delivered this month', v.counts.delivered_month]].map(([l, n]) => (
              <div key={l} className="sc-box"><div className="muted-note">{l}</div><div className="n">{n}</div></div>))}
          </div>
          <div className="sc-bar">
            <select value={vf.model} onChange={(e) => { setVp(0); setVf({ ...vf, model: e.target.value }) }}><option value="">All models</option>{models.map((m) => <option key={m} value={m}>{m}</option>)}</select>
            <select value={vf.status} onChange={(e) => { setVp(0); setVf({ ...vf, status: e.target.value }) }}><option value="">All status</option>{Object.entries(ST).map(([k, x]) => <option key={k} value={k}>{x[0]}</option>)}</select>
            <input placeholder="Search chassis / engine / customer" value={vf.q} onChange={(e) => { setVp(0); setVf({ ...vf, q: e.target.value }) }} />
          </div>
          {v.rows.length === 0 ? <div className="muted-note">No bikes are allocated to this showroom yet.</div> : vrows.length === 0 ? <div className="muted-note">Nothing matches.</div> : (
            <div className="table-wrap"><table className="data-table">
              <thead><tr><th>Model</th><th>Colour</th><th>Chassis no.</th><th>Engine no.</th><th>Status · customer</th></tr></thead>
              <tbody>{vrows.slice(vp * PAGE, vp * PAGE + PAGE).map((r) => (
                <tr key={r.id}><td style={{ fontWeight: 600 }}>{r.model}</td><td>{r.color || '—'}</td><td className="sc-mono">{r.chassis_no}</td><td className="sc-mono">{r.engine_no || '—'}</td>
                  <td><Pill s={r.status} />{r.customer && <b style={{ marginLeft: 8 }}>{r.customer}</b>}</td></tr>))}
              </tbody></table></div>)}
          <Pager n={vrows.length} page={vp} set={setVp} PAGE={PAGE} />
        </>))}

        {tab === 'acc' && (d === null ? <div className="muted-note">Loading…</div> : d === false ? <div className="muted-note">Accessories stock could not be loaded.</div> : (<>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 12, marginBottom: 12 }}>
            {KINDS.map(([k, label]) => (
              <div key={k} className="sc-box"><div className="muted-note">{label}</div><div className="n">{d.kinds[k]?.available_total ?? 0}</div></div>))}
          </div>
          <div className="sc-bar">
            <select value={af.kind} onChange={(e) => { setAp(0); setAf({ ...af, kind: e.target.value }) }}><option value="">All types</option>{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <input placeholder="Search item" value={af.q} onChange={(e) => { setAp(0); setAf({ ...af, q: e.target.value }) }} />
          </div>
          {accItems.length === 0 ? <div className="muted-note">No stock has been entered yet.</div> : arows.length === 0 ? <div className="muted-note">Nothing matches.</div> : (
            <div className="table-wrap"><table className="data-table">
              <thead><tr><th>Item</th><th>Type</th><th style={{ textAlign: 'right' }}>Available</th></tr></thead>
              <tbody>{arows.slice(ap * PAGE, ap * PAGE + PAGE).map((i) => (
                <tr key={i.id}><td>{i.label}</td><td>{i.kind.replace('_', ' ').toLowerCase()}</td>
                  <td style={{ textAlign: 'right', fontWeight: 600, color: i.total === 0 ? '#b42318' : undefined }}>{i.total}</td></tr>))}
              </tbody></table></div>)}
          <Pager n={arows.length} page={ap} set={setAp} PAGE={PAGE} />
        </>))}
      </div>
    </div>
  )
}
