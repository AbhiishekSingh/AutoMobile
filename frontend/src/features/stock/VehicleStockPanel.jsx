// Vehicle stock, one record per bike (chassis number). Owner, GM and Admin maintain it.
// Tabs: Stock (family > model > colour by showroom) | Bike list | Add bike | Upload Excel | Allocate / Move | History
import { askDialog } from '../../components/Dialog'
import { Fragment, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '../../lib/api'
import { Loading, fmtDate, fmtDateTime } from '../../components/ui'
import Pager from '../../components/Pager'

export const CSS = `
.vs-wrap{background:#fbfbf9;border-radius:16px;padding:4px 6px;overflow-x:auto}
.vs-table{width:100%;border-collapse:separate;border-spacing:0;font-size:13px;color:#1f2a24}
.vs-table th{text-transform:none;letter-spacing:0;font-weight:500;font-size:13px;color:#2b332e;background:transparent;text-align:left;padding:14px 10px;border:0}
.vs-table td.vs-nw,.vs-table th.vs-nw{white-space:nowrap}
.vs-table td{padding:12px 10px;border-bottom:1px solid #eeeeea;background:#fff;vertical-align:middle}
.vs-table tbody tr:last-child td{border-bottom:0}
.vs-table tbody tr:hover td{background:#f5f8f5}
.vs-table tr.vs-sel td{background:#eaf2ec}
.vs-table tr.vs-fam td{background:#f1f3ef;font-weight:700}
.vs-table input[type=checkbox]{appearance:none;width:20px;height:20px;border:1.5px solid #d4d8d2;border-radius:5px;background:#fff;cursor:pointer;display:block;margin:0}
.vs-table input[type=checkbox]:checked{background:#1f6b4a;border-color:#1f6b4a;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20'%3E%3Cpath d='M5 10.5l3.2 3.2L15 6.8' fill='none' stroke='white' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");background-size:100%}
.vs-chk{width:36px;padding-right:0!important}
.vs-mono{font-variant-numeric:tabular-nums;letter-spacing:.2px}
.vs-sub{display:block;font-size:12px;color:#7a847d;margin-top:2px}
.vs-pill{display:inline-block;white-space:nowrap;padding:4px 12px;border-radius:999px;font-size:12px;font-weight:500}
.vs-in{background:#d9ecdc;color:#1d5a35}.vs-sold{background:#fdeccb;color:#a35c00}
.vs-dots{position:relative;display:inline-block}
.vs-dots>button{border:0;background:none;font-size:20px;cursor:pointer;padding:2px 10px;color:#333}
.vs-menu{position:absolute;right:0;top:100%;z-index:5;background:#fff;border:1px solid #e5e7e2;border-radius:10px;box-shadow:0 6px 18px rgba(0,0,0,.12);min-width:120px;overflow:hidden}
.vs-menu button{display:block;width:100%;text-align:left;border:0;background:none;padding:10px 14px;cursor:pointer;font-size:14px}
.vs-menu button:hover{background:#f3f5f2}
.sk-cards{display:flex;gap:12px;margin-bottom:14px;flex-wrap:wrap}
.sk-card{flex:1 1 200px;display:flex;align-items:center;gap:12px;padding:11px 16px;border-radius:16px;border:1px solid rgba(255,255,255,.9);box-shadow:0 6px 22px rgba(15,23,42,.05);cursor:pointer;text-align:left;font:inherit;transition:transform .12s}
.sk-card:hover{transform:translateY(-1px)}.sk-card.on{outline:2px solid #2563EB}
.sk-card .ic{width:34px;height:34px;border-radius:11px;background:rgba(255,255,255,.75);display:grid;place-items:center;font-size:16px;flex:none}
.sk-card .n{font-size:24px;font-weight:600;line-height:1}.sk-card h3{margin:0;font-size:13.5px}.sk-card p{margin:1px 0 0;font-size:11px;opacity:.75}
.sk-blue{background:#DBEAFE;color:#1E3A8A}.sk-green{background:#D1FAE5;color:#065F46}.sk-amber{background:#FEF3C7;color:#78350F}.sk-purple{background:#EDE9FE;color:#4C1D95}
.sk-top{display:flex;align-items:center;gap:10px;margin-bottom:14px;flex-wrap:wrap}.sk-top h2{margin:0;font-size:20px;flex:1}
.sk-bar{display:flex;gap:10px;flex-wrap:wrap;padding:14px 16px;border-bottom:1px solid #edf1f7;align-items:center}
.sk-bar .input{max-width:190px}.sk-bar .grow{flex:1;max-width:none;min-width:200px}
.sk-pill{display:inline-block;padding:3px 11px;border-radius:99px;font-size:11.5px;font-weight:600;white-space:nowrap}
.sk-p-blue{background:#DBEAFE;color:#1E3A8A}.sk-p-green{background:#D1FAE5;color:#065F46}.sk-p-amber{background:#FEF3C7;color:#78350F}
.sk-p-grey{background:#E5E7EB;color:#374151}.bj{background:#f8fafc;border:1px solid #e8edf5;border-radius:14px;padding:12px 6px 8px;margin-top:12px}.bj h4{margin:0 0 10px 8px;font-size:12.5px;color:#334155}.bj-st{display:flex}.bj-s{flex:1;text-align:center;position:relative}.bj-s:not(:first-child):before{content:'';position:absolute;top:12px;right:50%;width:100%;height:3px;background:#dbe2ee}.bj-s.done:not(:first-child):before,.bj-s.current:not(:first-child):before{background:#22c55e}.bj-s.delivered:not(:first-child):before{background:#8b5cf6}.bj-dot{position:relative;z-index:1;width:26px;height:26px;border-radius:50%;margin:0 auto 5px;display:grid;place-items:center;font-size:12px;font-weight:700;background:#e5e7eb;color:#94a3b8}.bj-s.done .bj-dot{background:#22c55e;color:#fff}.bj-s.current .bj-dot{background:#2563EB;color:#fff;box-shadow:0 0 0 4px #dbeafe}.bj-s.delivered .bj-dot{background:#8b5cf6;color:#fff}.bj-s b{display:block;font-size:11.5px;line-height:1.2}.bj-s small{display:block;color:#64748b;font-size:10.5px;margin-top:2px;min-height:13px}.bj-s.todo b{color:#94a3b8}
.sk-p-purple{background:#EDE9FE;color:#4C1D95}.sk-cnt{display:inline-block;min-width:18px;padding:0 6px;margin-left:7px;border-radius:99px;background:#ef4444;color:#fff;font-size:11px;font-weight:700;text-align:center;line-height:18px}.sk-bar{flex-wrap:nowrap!important;overflow-x:auto}.sk-bar .input{flex:0 1 150px;min-width:110px;max-width:170px;padding-left:10px;padding-right:8px}.sk-bar .grow{flex:1 1 160px!important;min-width:120px!important;max-width:none!important}.sk-edit{display:grid;grid-template-columns:1fr 1fr;gap:10px 12px;margin-top:6px}.sk-edit .full{grid-column:1/-1}.sk-edit .input{width:100%;box-sizing:border-box}
.sk-link{background:none;border:0;color:#2563EB;font:inherit;font-weight:600;font-size:13px;cursor:pointer;padding:0;white-space:nowrap}
.sk-bg{position:fixed;inset:0;background:rgba(15,23,42,.35);z-index:60;display:flex;align-items:center;justify-content:center;padding:20px}
.sk-modal{scrollbar-width:none;-ms-overflow-style:none;position:relative;background:#fff;border-radius:22px;box-shadow:0 30px 80px rgba(15,23,42,.3);width:min(460px,100%);max-height:calc(100vh - 40px);overflow-y:auto;padding:24px 28px}
.sk-modal::-webkit-scrollbar{display:none}
.sk-modal .co{text-align:center;font-weight:800;letter-spacing:.04em;font-size:18px;color:#2a2a6b}.sk-modal .br{text-align:center;font-size:12.5px;color:#64748b;margin-top:2px}
.sk-modal .ti{text-align:center;color:#EA580C;font-weight:700;font-size:13px;margin:10px 0 8px}
.sk-row{display:flex;justify-content:space-between;gap:14px;padding:9px 0;border-bottom:1px dashed #e2e8f0;font-size:13.5px}.sk-row span{color:#64748b}.sk-row b{text-align:right;word-break:break-all}
.sk-x{position:absolute;top:12px;right:14px;border:0;background:none;font-size:18px;color:#64748b;cursor:pointer}
`
const err = (e, d) => e.response?.data?.detail || d
const R = { textAlign: 'right' }
const EVENT = { ADDED: 'Added', ALLOCATED: 'Allocated to showroom', TRANSFERRED: 'Transferred', SOLD: 'Sold', EDITED: 'Edited', REMOVED: 'Removed', RESTORED: 'Restored' }
const Field = ({ label, children }) => (<div className="field" style={{ marginBottom: 0 }}><label>{label}</label>{children}</div>)
const EMPTY_BIKE = { chassis_no: '', engine_no: '', model_name: '', color: '', color_code: '', model_code: '', branch_id: '', supplier: '', cost: '', supplier_invoice_no: '', supplier_invoice_date: '', received_on: '', note: '' }

export default function VehicleStockPanel() {
  const [d, setD] = useState(null)
  const [tab, setTab] = useState('list')
  const [card, setCard] = useState('instock')                 // instock | model (allocated to a showroom) | allocate (still in the warehouse)
  const [view, setView] = useState(null)                      // the bike open in the preview pop-up
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState({})                        // models whose colours are shown
  const [lf, setLfRaw] = useState({ branch_id: '', family: '', model: '', color: '', status: 'IN_STOCK', q: '' })
  const [page, setPage] = useState(1)
  const [psize, setPsize] = useState(50)
  const [total, setTotal] = useState(0)
  const setLf = (v) => { setLfRaw(v); setPage(1) }        // a new filter always starts from page 1
  const [units, setUnits] = useState(null)
  const [pick, setPick] = useState({})                        // selected bike ids
  const [moveTo, setMoveTo] = useState('')
  const [edit, setEdit] = useState(null)
  const [menu, setMenu] = useState(null)
  const [nb, setNb] = useState(EMPTY_BIKE)
  const [bulk, setBulk] = useState({ model_name: '', color: '', branch_id: '', chassis_list: '', supplier_invoice_no: '' })
  const [file, setFile] = useState(null)
  const [ures, setUres] = useState(null)
  const [mv, setMv] = useState({ from_branch_id: '', model_name: '', color: '', qty: '', to_branch_id: '', note: '' })

  const load = () => api.get('/vstock/summary').then((r) => setD(r.data)).catch(() => setD(false))
  const loadUnits = () => { setUnits(null)
    api.get('/vstock/units', { params: { ...Object.fromEntries(Object.entries(lf).filter(([, v]) => v)), ...(card === 'model' ? { place: 'showroom' } : card === 'allocate' ? { place: 'warehouse' } : {}), page, page_size: psize } })
      .then((r) => { setUnits(r.data.rows); setTotal(r.data.total || 0); if (r.data.page && r.data.page !== page) setPage(r.data.page) }).catch(() => setUnits([])) }
  useEffect(() => { load() }, [])
  useEffect(() => { if (tab === 'list') loadUnits() }, [tab, card, lf, page, psize])
  useEffect(() => { setPick({}) }, [card, lf, page, psize])   // eslint-disable-line

  const manage = !!d?.can_manage
  const nav = useNavigate()
  const [jr, setJr] = useState(null)                     // the bike journey shown in the preview pop-up
  useEffect(() => { setJr(null); if (view?.id) api.get(`/vstock/units/${view.id}/journey`).then((r) => setJr(r.data.steps)).catch(() => setJr(false)) }, [view?.id])
  const [pendingReq, setPendingReq] = useState(0)        // PBA requests waiting for the GM (button badge)
  useEffect(() => { if (manage) api.get('/stock-requests', { params: { status: 'PENDING' } }).then((r) => setPendingReq((r.data.counts || {}).PENDING || 0)).catch(() => {}) }, [manage])
  const branches = d?.branches || []
  const models = useMemo(() => (d?.families || []).flatMap((f) => f.models.map((m) => m.model)), [d])
  const colors = useMemo(() => [...new Set((d?.families || []).flatMap((f) => f.models.flatMap((m) => m.colors.map((c) => c.color))))], [d])
  if (d === null) return <Loading />
  if (d === false) return <div className="hint">Could not load vehicle stock.</div>

  const note = msg && <div className="hint" style={{ margin: '10px 0', ...(msg.ok ? {} : { background: 'var(--red-light)', color: '#7a2318' }) }}>{msg.text}</div>
  const T = ({ id, children }) => (<button className={'btn btn-sm ' + (tab === id ? 'btn-primary' : 'btn-outline')} onClick={() => { setTab(id); setMsg(null) }}>{children}</button>)
  const goList = (f) => { setLf({ branch_id: '', family: '', model: '', color: '', status: 'IN_STOCK', q: '', ...f }); setCard('instock'); setTab('list') }
  const openCard = (c) => { setLf({ branch_id: '', family: '', model: '', color: '', status: 'IN_STOCK', q: '', }); setPick({}); setCard(c); setTab('list'); setMsg(null) }
  const done = (text) => { setMsg({ ok: true, text }); load() }

  async function run(fn, okText) {
    setBusy(true); setMsg(null)
    try { await fn(); if (okText) done(okText) } catch (e) { setMsg({ ok: false, text: err(e, 'Could not save.') }) } finally { setBusy(false) }
  }
  const bikeBody = (b) => ({ ...b, cost: b.cost === '' ? null : Number(b.cost), branch_id: b.branch_id ? Number(b.branch_id) : null, supplier_invoice_date: b.supplier_invoice_date || null, received_on: b.received_on || null })
  const addBike = () => run(async () => { await api.post('/vstock/units', bikeBody(nb)); setNb({ ...EMPTY_BIKE, model_name: nb.model_name, color: nb.color, branch_id: nb.branch_id }) }, 'Bike added.')
  const addBulk = () => run(async () => {
    const r = await api.post('/vstock/units/bulk', { ...bulk, branch_id: bulk.branch_id ? Number(bulk.branch_id) : null, supplier_invoice_no: bulk.supplier_invoice_no || null })
    setMsg({ ok: !r.data.skipped.length, text: `${r.data.added} bike${r.data.added === 1 ? '' : 's'} added.` + (r.data.skipped.length ? ` ${r.data.skipped.length} skipped: ` + r.data.skipped.slice(0, 5).map((x) => `${x.chassis} (${x.reason})`).join('; ') : '') })
    setBulk({ ...bulk, chassis_list: '' }); load()
  })
  const saveEdit = () => run(async () => {
    const { id, location, ...f } = edit
    await api.put(`/vstock/units/${id}`, { chassis_no: f.chassis_no, engine_no: f.engine_no || '', model_name: f.model_name, color: f.color || '', color_code: f.color_code || '', model_code: f.model_code || '', supplier: f.supplier || '',
      supplier_invoice_no: f.supplier_invoice_no || '', supplier_invoice_date: f.supplier_invoice_date || null, received_on: f.received_on || null, note: f.note || '' })
    setEdit(null); setView(null); loadUnits()
  }, 'Saved.')
  const removeBike = async (u) => { const why = await askDialog({ title: 'Remove this bike from stock?', message: `${u.chassis_no} (${u.model_name}). Write the reason.`, label: 'Reason', placeholder: 'e.g. Entered by mistake', confirmText: 'Remove bike', tone: 'danger', minLength: 3 }); if (why) run(async () => { await api.post(`/vstock/units/${u.id}/remove`, { note: why }); loadUnits() }, 'Bike removed.') }
  const moveSelected = () => run(async () => {
    const ids = Object.keys(pick).filter((k) => pick[k]).map(Number)
    const r = await api.post('/vstock/move', { to_branch_id: Number(moveTo), unit_ids: ids }); setPick({}); loadUnits()
    setMsg({ ok: true, text: `${r.data.moved} bike${r.data.moved === 1 ? '' : 's'} moved to ${r.data.to}.` }); load()
  })
  const moveCount = () => run(async () => {
    const r = await api.post('/vstock/move', { to_branch_id: Number(mv.to_branch_id), from_branch_id: mv.from_branch_id ? Number(mv.from_branch_id) : null, model_name: mv.model_name, color: mv.color || null, qty: Number(mv.qty), note: mv.note || null })
    setMv({ ...mv, qty: '', note: '' }); setMsg({ ok: true, text: `${r.data.moved} bike${r.data.moved === 1 ? '' : 's'} moved to ${r.data.to}.` }); load()
  })
  async function runUpload(apply) {
    if (!file) { setMsg({ ok: false, text: 'Choose a file first.' }); return }
    setBusy(true); setMsg(null)
    try {
      const fd = new FormData(); fd.append('file', file); fd.append('apply', apply ? 'true' : 'false')
      const r = await api.post('/vstock/upload', fd, { headers: { 'Content-Type': 'multipart/form-data' } }); setUres(r.data)
      if (r.data.applied) { setMsg({ ok: true, text: `Saved. ${r.data.counts.new} new bike${r.data.counts.new === 1 ? '' : 's'} added to the warehouse.` }); setFile(null); load() }
      else if (r.data.errors) setMsg({ ok: false, text: `${r.data.errors} row${r.data.errors === 1 ? ' has' : 's have'} a problem. Nothing was saved.` })
      else setMsg({ ok: true, text: 'The file is fine. Nothing is saved yet. Press "Save to stock".' })
    } catch (e) { setUres(null); setMsg({ ok: false, text: err(e, 'Could not read the file.') }) } finally { setBusy(false) }
  }
  const sel = (v, f, opts, ph) => (<select className="input" value={v} onChange={(e) => f(e.target.value)}><option value="">{ph}</option>{opts.map(([val, lab]) => <option key={val} value={val}>{lab}</option>)}</select>)
  const brOpts = branches.map((b) => [b.id, b.name])
  const t = d.totals

  // models with stock at the chosen "from" place (for Allocate / Move)
  const fromKey = mv.from_branch_id ? String(mv.from_branch_id) : null
  const atFrom = (node) => (fromKey ? node.by_branch[fromKey] || 0 : node.warehouse)
  const moveModels = (d.families || []).flatMap((f) => f.models).filter((m) => atFrom(m) > 0)
  const moveColors = (moveModels.find((m) => m.model === mv.model_name)?.colors || []).filter((c) => atFrom(c) > 0)
  const avail = mv.model_name ? (mv.color ? moveColors.find((c) => c.color === mv.color) : moveModels.find((m) => m.model === mv.model_name)) : null

  // Export: ticked rows, or everything that matches an applied filter. Never the whole stock in one go.
  const nPick = Object.values(pick).filter(Boolean).length
  const filtered = !!(lf.branch_id || lf.model || lf.color || lf.q || lf.status === 'SOLD' || lf.status === 'DELIVERED')
  const canExport = nPick > 0 || filtered
  async function exportCsv() {
    if (!canExport) return
    setBusy(true)
    try {
      let rows
      if (nPick) rows = (units || []).filter((u) => pick[u.id])
      else {
        const params = { ...Object.fromEntries(Object.entries(lf).filter(([, v]) => v)), ...(card === 'model' ? { place: 'showroom' } : card === 'allocate' ? { place: 'warehouse' } : {}), limit: 3000 }
        rows = (await api.get('/vstock/units', { params })).data.rows
      }
      const head = ['Allocation', 'Location', 'Model', 'Model name', 'Colour code', 'Colour', 'Chassis', 'Engine', 'Supplier', 'Supplier invoice date', 'Status', 'Supplier invoice no.', 'Cost']
      const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
      const body = rows.map((u) => [u.branch_id ? 'Allocated' : 'Not allocated', u.location, u.model_code, u.model_name, u.color_code, u.color, u.chassis_no, u.engine_no, u.supplier, u.supplier_invoice_date, u.status === 'SOLD' ? 'Sold' : 'In stock', u.supplier_invoice_no, u.cost].map(q).join(','))
      const blob = new Blob(['\ufeff' + [head.map(q).join(','), ...body].join('\r\n')], { type: 'text/csv;charset=utf-8' })
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `stock-${nPick ? 'selected' : 'filtered'}.csv`; a.click()
    } catch (e) { setMsg({ ok: false, text: err(e, 'Could not export.') }) } finally { setBusy(false) }
  }

  return (
    <div onClick={() => menu && setMenu(null)}>
      <style>{CSS}</style>
      <div className="sk-top">
        <h2>{tab === 'stock' ? 'Summary by model' : tab === 'add' ? 'Add Model' : tab === 'move' ? 'Allocate / Move by quantity' : 'Stock overview'}</h2>
        {manage && <button className="btn btn-outline btn-sm" onClick={() => nav('/stock-requests')}>Stock requests{pendingReq > 0 && <span className="sk-cnt">{pendingReq}</span>}</button>}
        <button className="btn btn-outline btn-sm" onClick={() => { setTab(tab === 'stock' ? 'list' : 'stock'); setMsg(null) }}>{tab === 'stock' ? 'Back to list' : 'Summary'}</button>
        {manage && <button className="btn btn-outline btn-sm" onClick={() => { setTab('move'); setMsg(null) }}>Move by quantity</button>}
        {manage && <button className="btn btn-primary" onClick={() => { setTab('add'); setMsg(null) }}>＋ Add Model</button>}
      </div>
      <div className="sk-cards">
        {[['instock', '📦', t.all, 'In Stock', 'Bikes in the showroom', 'sk-blue'], ['model', '🏍️', t.showrooms, 'Model', 'Vehicle allocated', 'sk-green'], ['allocate', '⏳', t.warehouse, 'Allocate', 'Yet to be allocated', 'sk-amber'], ['upload', '⬆️', null, 'Upload Excel', 'Add many bikes at once', 'sk-purple']]
          .filter(([k]) => k !== 'upload' || manage).map(([k, ic, n, title, sub, tone]) => (
          <button key={k} type="button" className={`sk-card ${tone}` + ((k === 'upload' ? tab === 'upload' : tab === 'list' && card === k) ? ' on' : '')}
            onClick={() => (k === 'upload' ? (setTab('upload'), setMsg(null)) : openCard(k))}>
            <span className="ic">{ic}</span>{n !== null && <span className="n">{n}</span>}<span><h3>{title}</h3><p>{sub}</p></span></button>))}
      </div>
      {note}

      {tab === 'stock' && (<div className="card"><div className="card-pad"><div className="vs-wrap">
        {!d.families.length ? <div className="muted-note">No bikes in stock yet.{manage && ' Use "Upload Excel" or "Add bike".'}</div> : (
          <table className="vs-table"><thead><tr><th>Family / model / colour</th><th style={R}>Warehouse</th>{branches.map((b) => <th key={b.id} style={R}>{b.name}</th>)}<th style={R}>Total</th></tr></thead>
            <tbody>{d.families.map((f) => (<Fragment key={f.family}>
              <tr className="vs-fam"><td>{f.label}</td><td style={R}>{f.models.reduce((a, m) => a + m.warehouse, 0)}</td>
                {branches.map((b) => <td key={b.id} style={R}>{f.models.reduce((a, m) => a + (m.by_branch[b.id] || 0), 0)}</td>)}<td style={R}>{f.total}</td></tr>
              {f.models.map((m) => (<Fragment key={m.model}>
                <tr style={{ cursor: 'pointer' }} onClick={() => setOpen({ ...open, [m.model]: !open[m.model] })}>
                  <td style={{ paddingLeft: 24, fontWeight: 600 }}>{open[m.model] ? '▾' : '▸'} {m.model}</td>
                  <td style={R}>{m.warehouse ? <a href="#!" onClick={(e) => { e.stopPropagation(); e.preventDefault(); goList({ branch_id: 'warehouse', model: m.model }) }}>{m.warehouse}</a> : 0}</td>
                  {branches.map((b) => <td key={b.id} style={R}>{m.by_branch[b.id] ? <a href="#!" onClick={(e) => { e.stopPropagation(); e.preventDefault(); goList({ branch_id: String(b.id), model: m.model }) }}>{m.by_branch[b.id]}</a> : 0}</td>)}
                  <td style={{ ...R, fontWeight: 700 }}>{m.total}</td></tr>
                {open[m.model] && m.colors.map((c) => (<tr key={c.color} style={{ color: '#475569' }}><td style={{ paddingLeft: 48 }}>{c.color}</td><td style={R}>{c.warehouse}</td>
                  {branches.map((b) => <td key={b.id} style={R}>{c.by_branch[b.id] || 0}</td>)}<td style={R}>{c.total}</td></tr>))}
              </Fragment>))}
            </Fragment>))}
              <tr style={{ fontWeight: 700, borderTop: '2px solid #cbd5e1' }}><td>Total</td><td style={R}>{t.warehouse}</td>{branches.map((b) => <td key={b.id} style={R}>{b.count}</td>)}<td style={R}>{t.all}</td></tr></tbody></table>)}
        </div><div className="muted-note" style={{ marginTop: 8 }}>Click a model to see its colours. Click a number to see those bikes.</div>
      </div></div>)}

      {tab === 'list' && (<div className="card" style={{ overflow: 'hidden' }}>
        <div className="sk-bar">
          {card === 'instock' && <select className="input" value={lf.branch_id} onChange={(e) => setLf({ ...lf, branch_id: e.target.value })}><option value="">All locations</option><option value="warehouse">Warehouse</option>{brOpts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>}
          {card === 'model' && <select className="input" value={lf.branch_id} onChange={(e) => setLf({ ...lf, branch_id: e.target.value })}><option value="">All showrooms</option>{brOpts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>}
          <select className="input" value={lf.model} onChange={(e) => setLf({ ...lf, model: e.target.value })}><option value="">All models</option>{models.map((m) => <option key={m} value={m}>{m}</option>)}</select>
          <select className="input" value={lf.color} onChange={(e) => setLf({ ...lf, color: e.target.value })}><option value="">All colours</option>{colors.map((c) => <option key={c} value={c}>{c}</option>)}</select>
          {card === 'instock' && <select className="input" value={lf.status} onChange={(e) => setLf({ ...lf, status: e.target.value })}><option value="IN_STOCK">In stock</option><option value="SOLD">Sold</option><option value="DELIVERED">Delivered</option></select>}
          <input className="input grow" placeholder="Search chassis / engine / colour code / invoice no." value={lf.q} onChange={(e) => setLf({ ...lf, q: e.target.value })} />
          <button className="btn btn-outline btn-sm" style={{ whiteSpace: 'nowrap' }} disabled={busy || !canExport} onClick={exportCsv}
            title={canExport ? '' : 'Tick some rows or use a filter first'}>⬇ Export Excel{nPick ? ` (${nPick} selected)` : filtered ? ' (filtered)' : ''}</button>
        </div>
        <div className="card-pad" style={{ paddingTop: 12 }}>
        {manage && lf.status !== 'SOLD' && lf.status !== 'DELIVERED' && nPick > 0 && (<div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10, background: '#e8eefc', padding: '8px 12px', borderRadius: 10, flexWrap: 'wrap' }}>
          <b>{nPick} selected</b>{sel(moveTo, setMoveTo, brOpts, card === 'allocate' ? 'Allocate to showroom…' : 'Move to showroom…')}
          <button className="btn btn-primary btn-sm" disabled={busy || !moveTo} onClick={moveSelected}>{card === 'allocate' ? 'Allocate' : 'Move'}</button>
          <button className="btn btn-outline btn-sm" onClick={() => setPick({})}>Clear</button></div>)}
        {units === null ? <Loading /> : (<div className="vs-wrap"><table className="vs-table" style={{ minWidth: 760 }}>
          <thead><tr><th className="vs-chk"><input type="checkbox" title="Select all rows on this page" checked={!!units.length && units.every((u) => pick[u.id])} onChange={(e) => setPick(e.target.checked ? Object.fromEntries(units.map((u) => [u.id, true])) : {})} /></th><th>Allocation</th><th>Model</th><th>Colour code</th><th>Supplier invoice date</th><th>Status</th><th /></tr></thead>
          <tbody>{units.map((u) => {
            const sold = u.status === 'SOLD'
            const al = u.branch_id ? ['Allocated', 'sk-p-green'] : ['Not allocated', 'sk-p-amber']
            const st = (u.delivered || lf.status === 'DELIVERED') ? ['Delivered', 'sk-p-purple'] : sold ? ['Sold', 'sk-p-grey'] : ['In stock', 'sk-p-blue']
            return (<tr key={u.id} className={pick[u.id] ? 'vs-sel' : ''}>
              <td className="vs-chk"><input type="checkbox" checked={!!pick[u.id]} onChange={(e) => setPick({ ...pick, [u.id]: e.target.checked })} /></td>
              <td className="vs-nw"><span className={'sk-pill ' + al[1]}>{al[0]}</span></td><td className="cell-primary">{u.model_name}</td><td className="vs-nw">{u.color_code || '—'}</td>
              <td className="vs-nw">{u.supplier_invoice_date ? fmtDate(u.supplier_invoice_date) : '—'}</td>
              <td className="vs-nw"><span className={'sk-pill ' + st[1]}>{st[0]}</span></td>
              <td style={{ textAlign: 'right' }}><button type="button" className="sk-link" onClick={() => { setEdit(null); setView(u) }}>Preview ›</button></td></tr>)
          })}</tbody></table>
          {!units.length && <div className="muted-note" style={{ padding: 10 }}>{card === 'allocate' ? 'Every bike has been allocated to a showroom.' : 'No bikes match.'}</div>}</div>)}
        <Pager page={page} size={psize} total={total} onPage={setPage} onSize={(n) => { setPsize(n); setPage(1) }} />
        </div>
      </div>)}

      {view && (<div className="sk-bg" onClick={() => !edit && setView(null)}><div className="sk-modal" onClick={(e) => e.stopPropagation()}>
        <button className="sk-x" onClick={() => setView(null)} aria-label="Close">✕</button>
        <div className="co">S.K AUTOMOBILES</div><div className="br">{view.location}</div><div className="ti">{edit ? 'EDIT BIKE' : 'STOCK DETAILS'}</div>
        {!edit ? (<>
          {[['Location', view.location], ['Model · Colour code', `${view.model_name}${view.color_code ? ' · ' + view.color_code : ''}`], ['Colour', view.color || '—'], ['Chassis no.', view.chassis_no], ['Engine no.', view.engine_no || '—'],
            ['Supplier', view.supplier || '—'], ['Supplier invoice no.', view.supplier_invoice_no || '—'], ['Supplier invoice date', view.supplier_invoice_date ? fmtDate(view.supplier_invoice_date) : '—'],
            ['Allocation', view.branch_id ? 'Allocated' : 'Not allocated'], ['Status', view.delivered ? 'Delivered' : view.status === 'SOLD' ? 'Sold' : 'In stock'],
            ['Cost', view.cost != null ? '₹ ' + Number(view.cost).toLocaleString('en-IN') : '—'],
            ...(view.delivered ? [['Customer', view.customer_name || '—'], ['PBA', view.pba_name || '—']] : [])].map(([k, v]) => (<div className="sk-row" key={k}><span>{k}</span><b>{v}</b></div>))}
          {jr && (<div className="bj"><h4>Bike journey</h4><div className="bj-st">{jr.map((x) => (
            <div key={x.key} className={'bj-s ' + x.state}><div className="bj-dot">{x.state === 'current' ? '●' : x.state === 'todo' ? '' : '✓'}</div><b>{x.label}</b>
              <small>{x.date ? new Date(x.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : x.state === 'todo' ? '' : '—'}</small></div>))}</div></div>)}
          <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
            <button className="btn btn-outline" style={{ flex: 1 }} onClick={() => setView(null)}>Close</button>
            {manage && <button className="btn btn-primary" style={{ flex: 1 }} onClick={() => { setMsg(null); setEdit({ ...view }) }}>Edit</button>}</div>
          {manage && view.status === 'IN_STOCK' && !view.delivered && <div style={{ textAlign: 'center', marginTop: 12 }}><button className="sk-link" style={{ color: '#b42318' }} onClick={() => { const u = view; setView(null); removeBike(u) }}>Remove this bike</button></div>}
        </>) : (<>
          <div className="sk-edit">
            {[['chassis_no', 'Chassis no.'], ['engine_no', 'Engine no.'], ['model_name', 'Model name'], ['model_code', 'Model code'], ['color', 'Colour'], ['color_code', 'Colour code'], ['supplier', 'Supplier'], ['supplier_invoice_no', 'Supplier invoice no.']].map(([k, l]) => (
              <Field key={k} label={l}><input className="input" value={edit[k] || ''} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} /></Field>))}
            <Field label="Supplier invoice date"><input className="input" type="date" value={edit.supplier_invoice_date || ''} onChange={(e) => setEdit({ ...edit, supplier_invoice_date: e.target.value })} /></Field>
            <Field label="Received on"><input className="input" type="date" value={edit.received_on || ''} onChange={(e) => setEdit({ ...edit, received_on: e.target.value })} /></Field>
            <div className="full"><Field label="Note"><input className="input" value={edit.note || ''} onChange={(e) => setEdit({ ...edit, note: e.target.value })} /></Field></div>
          </div>
          {msg && !msg.ok && <div style={{ marginTop: 10, padding: "8px 12px", borderRadius: 10, background: "#FEF2F2", color: "#991B1B", fontSize: 13 }}>{msg.text}</div>}
          <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
            <button className="btn btn-outline" style={{ flex: 1 }} onClick={() => { setEdit(null); setMsg(null) }}>Cancel</button>
            <button className="btn btn-primary" style={{ flex: 1 }} disabled={busy} onClick={saveEdit}>Save changes</button></div>
        </>)}
      </div></div>)}

      {tab === 'add' && manage && (<div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(380px,1fr))', gap: 14 }}>
        <datalist id="vs-models">{models.map((m) => <option key={m} value={m} />)}</datalist><datalist id="vs-colors">{colors.map((c) => <option key={c} value={c} />)}</datalist>
        <div className="card"><div className="card-pad">
          <h4 style={{ margin: '0 0 8px' }}>Add one bike</h4>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))', gap: 10 }}>
            <Field label="Chassis no. *"><input className="input" value={nb.chassis_no} onChange={(e) => setNb({ ...nb, chassis_no: e.target.value })} /></Field>
            <Field label="Engine no."><input className="input" value={nb.engine_no} onChange={(e) => setNb({ ...nb, engine_no: e.target.value })} /></Field>
            <Field label="Model name *"><input className="input" list="vs-models" value={nb.model_name} onChange={(e) => setNb({ ...nb, model_name: e.target.value })} /></Field>
            <Field label="Colour *"><input className="input" list="vs-colors" value={nb.color} onChange={(e) => setNb({ ...nb, color: e.target.value })} /></Field>
            <Field label="Location">{sel(nb.branch_id, (v) => setNb({ ...nb, branch_id: v }), brOpts, 'Warehouse')}</Field>
            <Field label="Colour code"><input className="input" value={nb.color_code} onChange={(e) => setNb({ ...nb, color_code: e.target.value })} /></Field>
            <Field label="Supplier"><input className="input" value={nb.supplier} onChange={(e) => setNb({ ...nb, supplier: e.target.value })} /></Field>
            <Field label="Cost (₹)"><input className="input" type="number" min="0" value={nb.cost} onChange={(e) => setNb({ ...nb, cost: e.target.value })} /></Field>
            <Field label="Supplier invoice no."><input className="input" value={nb.supplier_invoice_no} onChange={(e) => setNb({ ...nb, supplier_invoice_no: e.target.value })} /></Field>
            <Field label="Supplier invoice date"><input className="input" type="date" value={nb.supplier_invoice_date} onChange={(e) => setNb({ ...nb, supplier_invoice_date: e.target.value })} /></Field>
            <Field label="Note"><input className="input" value={nb.note} onChange={(e) => setNb({ ...nb, note: e.target.value })} /></Field>
          </div>
          <div style={{ marginTop: 12 }}><button className="btn btn-primary" disabled={busy || !nb.chassis_no.trim() || !nb.model_name.trim() || !nb.color.trim()} onClick={addBike}>Add bike</button></div>
        </div></div>
        <div className="card"><div className="card-pad">
          <h4 style={{ margin: '0 0 8px' }}>Add several bikes of one model and colour</h4>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))', gap: 10 }}>
            <Field label="Model name *"><input className="input" list="vs-models" value={bulk.model_name} onChange={(e) => setBulk({ ...bulk, model_name: e.target.value })} /></Field>
            <Field label="Colour *"><input className="input" list="vs-colors" value={bulk.color} onChange={(e) => setBulk({ ...bulk, color: e.target.value })} /></Field>
            <Field label="Location">{sel(bulk.branch_id, (v) => setBulk({ ...bulk, branch_id: v }), brOpts, 'Warehouse')}</Field>
            <Field label="Supplier invoice no."><input className="input" value={bulk.supplier_invoice_no} onChange={(e) => setBulk({ ...bulk, supplier_invoice_no: e.target.value })} /></Field>
          </div>
          <Field label="Chassis numbers (one per line)"><textarea className="input" rows={6} value={bulk.chassis_list} onChange={(e) => setBulk({ ...bulk, chassis_list: e.target.value })} /></Field>
          <div style={{ marginTop: 12 }}><button className="btn btn-primary" disabled={busy || !bulk.chassis_list.trim() || !bulk.model_name.trim() || !bulk.color.trim()} onClick={addBulk}>Add bikes</button></div>
        </div></div>
      </div>)}

      {tab === 'upload' && manage && (<div className="card"><div className="card-pad">
        <div className="muted-note" style={{ marginBottom: 10 }}>Upload the supplier's <b>Vehicle Stock Position</b> Excel (or a CSV with the same columns: Chassis No, Model Name, Color, Engine No, Supplier Invoice No / Date, Cost).
          All bikes go to the <b>Warehouse</b>. A chassis number already in the system is skipped, so you can upload new stock again and again. The KTM Vashi rows are left out for now.</div>
        <input className="input" type="file" accept=".xlsx,.csv" onChange={(e) => { setFile(e.target.files?.[0] || null); setUres(null); setMsg(null) }} />
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <button className="btn btn-outline" disabled={busy || !file} onClick={() => runUpload(false)}>Check file</button>
          <button className="btn btn-primary" disabled={busy || !file || !ures || ures.errors > 0 || ures.applied || ures.counts.new === 0} onClick={() => runUpload(true)}>Save to stock</button></div>
        {ures && (<div style={{ marginTop: 18 }}>
          <div style={{ display: 'flex', gap: 22, flexWrap: 'wrap', marginBottom: 12 }}>
            <span style={{ color: '#0f6b3a' }}><b>{ures.counts.new}</b> new bikes</span><span><b>{ures.counts.duplicate}</b> already in the system (skipped)</span>
            <span><b>{ures.counts.skipped}</b> left out (Vashi)</span><span style={{ color: ures.errors ? '#b42318' : '#0f6b3a' }}><b>{ures.errors}</b> problem{ures.errors === 1 ? '' : 's'}</span></div>
          {ures.by_model.length > 0 && (<div className="table-wrap" style={{ marginBottom: 14 }}><h4 style={{ margin: '0 0 6px' }}>What will be added</h4>
            <table className="data-table"><thead><tr><th>Family</th><th>Model</th><th>Colour</th><th style={R}>Bikes</th></tr></thead>
              <tbody>{ures.by_model.map((r, i) => <tr key={i}><td>{r.family}</td><td>{r.model}</td><td>{r.color || '—'}</td><td style={R}>{r.count}</td></tr>)}</tbody></table></div>)}
          {ures.results.some((r) => r.status !== 'new') && (<div className="table-wrap"><h4 style={{ margin: '0 0 6px' }}>Rows that are not added</h4>
            <table className="data-table"><thead><tr><th>Row</th><th>Chassis</th><th>Model</th><th>Result</th></tr></thead>
              <tbody>{ures.results.filter((r) => r.status !== 'new').slice(0, 200).map((r) => (<tr key={r.line} style={r.status === 'error' ? { background: 'var(--red-light)' } : undefined}>
                <td>{r.line}</td><td>{r.chassis}</td><td>{r.model}</td><td style={{ color: r.status === 'error' ? '#7a2318' : '#475569' }}>{r.message}</td></tr>))}</tbody></table></div>)}
        </div>)}
      </div></div>)}

      {tab === 'move' && manage && (<div className="card"><div className="card-pad">
        <div className="muted-note" style={{ marginBottom: 10 }}>Give bikes from the warehouse to a showroom, or move them between showrooms. The oldest bikes are used first. To move specific bikes, tick them in the Bike list.</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(190px,1fr))', gap: 12 }}>
          <Field label="From">{sel(mv.from_branch_id, (v) => setMv({ ...mv, from_branch_id: v, model_name: '', color: '' }), brOpts, 'Warehouse')}</Field>
          <Field label="Model">{sel(mv.model_name, (v) => setMv({ ...mv, model_name: v, color: '' }), moveModels.map((m) => [m.model, `${m.model} (${atFrom(m)})`]), 'Select model')}</Field>
          <Field label="Colour (optional)">{sel(mv.color, (v) => setMv({ ...mv, color: v }), moveColors.map((c) => [c.color, `${c.color} (${atFrom(c)})`]), 'Any colour')}</Field>
          <Field label={`How many${avail ? ` (max ${atFrom(avail)})` : ''}`}><input className="input" type="number" min="1" value={mv.qty} onChange={(e) => setMv({ ...mv, qty: e.target.value })} /></Field>
          <Field label="To showroom">{sel(mv.to_branch_id, (v) => setMv({ ...mv, to_branch_id: v }), brOpts.filter(([v]) => String(v) !== String(mv.from_branch_id)), 'Select showroom')}</Field>
          <Field label="Note"><input className="input" value={mv.note} onChange={(e) => setMv({ ...mv, note: e.target.value })} /></Field>
        </div>
        <div style={{ marginTop: 12 }}><button className="btn btn-primary" disabled={busy || !mv.model_name || !mv.qty || !mv.to_branch_id} onClick={moveCount}>Move bikes</button></div>
      </div></div>)}

    </div>)
}
