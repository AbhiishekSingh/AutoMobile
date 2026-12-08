// Vehicle stock, one record per bike (chassis number). GM and Admin maintain it; Owner views it.
// Tabs: Stock (family > model > colour by showroom) | Bike list | Add bike | Upload Excel | Allocate / Move | History
import { askDialog } from '../../components/Dialog'
import { Fragment, useEffect, useMemo, useState } from 'react'
import api from '../../lib/api'
import { Loading, fmtDateTime } from '../../components/ui'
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
`
const err = (e, d) => e.response?.data?.detail || d
const R = { textAlign: 'right' }
const EVENT = { ADDED: 'Added', ALLOCATED: 'Allocated to showroom', TRANSFERRED: 'Transferred', SOLD: 'Sold', EDITED: 'Edited', REMOVED: 'Removed', RESTORED: 'Restored' }
const Field = ({ label, children }) => (<div className="field" style={{ marginBottom: 0 }}><label>{label}</label>{children}</div>)
const EMPTY_BIKE = { chassis_no: '', engine_no: '', model_name: '', color: '', color_code: '', model_code: '', branch_id: '', supplier_invoice_no: '', supplier_invoice_date: '', received_on: '', note: '' }

export default function VehicleStockPanel() {
  const [d, setD] = useState(null)
  const [tab, setTab] = useState('stock')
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
    api.get('/vstock/units', { params: { ...Object.fromEntries(Object.entries(lf).filter(([, v]) => v)), page, page_size: psize } })
      .then((r) => { setUnits(r.data.rows); setTotal(r.data.total || 0); if (r.data.page && r.data.page !== page) setPage(r.data.page) }).catch(() => setUnits([])) }
  useEffect(() => { load() }, [])
  useEffect(() => { if (tab === 'list') loadUnits() }, [tab, lf, page, psize])   // eslint-disable-line

  const manage = !!d?.can_manage
  const branches = d?.branches || []
  const models = useMemo(() => (d?.families || []).flatMap((f) => f.models.map((m) => m.model)), [d])
  const colors = useMemo(() => [...new Set((d?.families || []).flatMap((f) => f.models.flatMap((m) => m.colors.map((c) => c.color))))], [d])
  if (d === null) return <Loading />
  if (d === false) return <div className="hint">Could not load vehicle stock.</div>

  const note = msg && <div className="hint" style={{ margin: '10px 0', ...(msg.ok ? {} : { background: 'var(--red-light)', color: '#7a2318' }) }}>{msg.text}</div>
  const T = ({ id, children }) => (<button className={'btn btn-sm ' + (tab === id ? 'btn-primary' : 'btn-outline')} onClick={() => { setTab(id); setMsg(null) }}>{children}</button>)
  const goList = (f) => { setLf({ branch_id: '', family: '', model: '', color: '', status: 'IN_STOCK', q: '', ...f }); setTab('list') }
  const done = (text) => { setMsg({ ok: true, text }); load() }

  async function run(fn, okText) {
    setBusy(true); setMsg(null)
    try { await fn(); if (okText) done(okText) } catch (e) { setMsg({ ok: false, text: err(e, 'Could not save.') }) } finally { setBusy(false) }
  }
  const bikeBody = (b) => ({ ...b, branch_id: b.branch_id ? Number(b.branch_id) : null, supplier_invoice_date: b.supplier_invoice_date || null, received_on: b.received_on || null })
  const addBike = () => run(async () => { await api.post('/vstock/units', bikeBody(nb)); setNb({ ...EMPTY_BIKE, model_name: nb.model_name, color: nb.color, branch_id: nb.branch_id }) }, 'Bike added.')
  const addBulk = () => run(async () => {
    const r = await api.post('/vstock/units/bulk', { ...bulk, branch_id: bulk.branch_id ? Number(bulk.branch_id) : null, supplier_invoice_no: bulk.supplier_invoice_no || null })
    setMsg({ ok: !r.data.skipped.length, text: `${r.data.added} bike${r.data.added === 1 ? '' : 's'} added.` + (r.data.skipped.length ? ` ${r.data.skipped.length} skipped: ` + r.data.skipped.slice(0, 5).map((x) => `${x.chassis} (${x.reason})`).join('; ') : '') })
    setBulk({ ...bulk, chassis_list: '' }); load()
  })
  const saveEdit = () => run(async () => {
    const { id, location, ...f } = edit
    await api.put(`/vstock/units/${id}`, { chassis_no: f.chassis_no, engine_no: f.engine_no || '', model_name: f.model_name, color: f.color || '', color_code: f.color_code || '', model_code: f.model_code || '',
      supplier_invoice_no: f.supplier_invoice_no || '', supplier_invoice_date: f.supplier_invoice_date || null, received_on: f.received_on || null, note: f.note || '' })
    setEdit(null); loadUnits()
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

  return (
    <div onClick={() => menu && setMenu(null)}>
      <style>{CSS}</style>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(210px,1fr))', gap: 12, marginBottom: 14 }}>
        {[['Bikes in stock', t.all, 'All places together'], ['In the warehouse', t.warehouse, 'Not yet given to a showroom'], ['In the showrooms', t.showrooms, 'Allocated to the 6 showrooms']].map(([l, v, s]) => (
          <div className="card" key={l}><div className="card-pad"><div className="muted-note">{l}</div><div style={{ fontSize: 28, fontWeight: 700 }}>{v}</div><div className="muted-note">{s}</div></div></div>))}
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        <T id="stock">Stock</T><T id="list">Bike list</T>
        {manage && <T id="add">Add bike</T>}{manage && <T id="upload">Upload Excel</T>}{manage && <T id="move">Allocate / Move</T>}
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

      {tab === 'list' && (<div className="card"><div className="card-pad">
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
          <select className="input" style={{ maxWidth: 190 }} value={lf.branch_id} onChange={(e) => setLf({ ...lf, branch_id: e.target.value })}><option value="">All places</option><option value="warehouse">Warehouse</option>{brOpts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          <select className="input" style={{ maxWidth: 150 }} value={lf.family} onChange={(e) => setLf({ ...lf, family: e.target.value })}><option value="">All families</option>{d.families.map((f) => <option key={f.family} value={f.family}>{f.label}</option>)}</select>
          <select className="input" style={{ maxWidth: 220 }} value={lf.model} onChange={(e) => setLf({ ...lf, model: e.target.value })}><option value="">All models</option>{models.map((m) => <option key={m} value={m}>{m}</option>)}</select>
          <select className="input" style={{ maxWidth: 140 }} value={lf.status} onChange={(e) => setLf({ ...lf, status: e.target.value })}><option value="IN_STOCK">In stock</option><option value="SOLD">Sold</option></select>
          <input className="input" style={{ maxWidth: 220 }} placeholder="Search chassis / engine / model" value={lf.q} onChange={(e) => setLf({ ...lf, q: e.target.value })} />
          {lf.model && <button className="btn btn-outline btn-sm" onClick={() => setLf({ ...lf, model: '', color: '' })}>Clear model{lf.color ? ' / colour' : ''}</button>}
        </div>
        {manage && Object.values(pick).some(Boolean) && (<div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10, background: '#e8eefc', padding: '8px 12px', borderRadius: 10 }}>
          <b>{Object.values(pick).filter(Boolean).length} selected</b>{sel(moveTo, setMoveTo, brOpts, 'Move to showroom…')}
          <button className="btn btn-primary btn-sm" disabled={busy || !moveTo} onClick={moveSelected}>Move</button>
          <button className="btn btn-outline btn-sm" onClick={() => setPick({})}>Clear</button></div>)}
        {edit && (<div className="card" style={{ marginBottom: 12, border: '2px solid #2f80ed' }}><div className="card-pad">
          <h4 style={{ margin: '0 0 8px' }}>Edit bike</h4>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(190px,1fr))', gap: 10 }}>
            {[['chassis_no', 'Chassis no.'], ['engine_no', 'Engine no.'], ['model_name', 'Model name'], ['color', 'Colour'], ['color_code', 'Colour code'], ['model_code', 'Model code'], ['supplier_invoice_no', 'Supplier invoice no.']].map(([k, l]) => (
              <Field key={k} label={l}><input className="input" value={edit[k] || ''} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} /></Field>))}
            <Field label="Supplier invoice date"><input className="input" type="date" value={edit.supplier_invoice_date || ''} onChange={(e) => setEdit({ ...edit, supplier_invoice_date: e.target.value })} /></Field>
            <Field label="Received on"><input className="input" type="date" value={edit.received_on || ''} onChange={(e) => setEdit({ ...edit, received_on: e.target.value })} /></Field>
            <Field label="Note"><input className="input" value={edit.note || ''} onChange={(e) => setEdit({ ...edit, note: e.target.value })} /></Field>
          </div>
          <div style={{ marginTop: 10, display: 'flex', gap: 8 }}><button className="btn btn-primary btn-sm" disabled={busy} onClick={saveEdit}>Save changes</button><button className="btn btn-outline btn-sm" onClick={() => setEdit(null)}>Cancel</button></div>
        </div></div>)}
        {units === null ? <Loading /> : (<div className="vs-wrap"><table className="vs-table" style={{ tableLayout: 'fixed', minWidth: 900 }}>
          <colgroup>{manage && <col style={{ width: '4%' }} />}<col style={{ width: '17%' }} /><col style={{ width: '13%' }} /><col style={{ width: '13%' }} /><col style={{ width: '17%' }} /><col style={{ width: '12%' }} /><col style={{ width: '9%' }} /><col style={{ width: '11%' }} /><col style={{ width: '4%' }} /></colgroup>
          <thead><tr>{manage && <th className="vs-chk" />}<th>Chassis no.</th><th>Engine no.</th><th>Model</th><th>Colour</th><th>Location</th><th>Status</th><th>Invoice</th><th /></tr></thead>
          <tbody>{units.map((u) => (<tr key={u.id} className={pick[u.id] ? 'vs-sel' : ''}>
            {manage && <td className="vs-chk">{u.status === 'IN_STOCK' && <input type="checkbox" checked={!!pick[u.id]} onChange={(e) => setPick({ ...pick, [u.id]: e.target.checked })} />}</td>}
            <td className="cell-primary vs-mono vs-nw">{u.chassis_no}</td><td className="vs-mono vs-nw">{u.engine_no || '—'}</td><td>{u.model_name}</td><td>{u.color || '—'}</td><td>{u.location}</td>
            <td className="vs-nw"><span className={'vs-pill ' + (u.status === 'SOLD' ? 'vs-sold' : 'vs-in')}>{u.status === 'SOLD' ? 'Sold' : 'In stock'}</span></td>
            <td>{u.supplier_invoice_no ? <>{u.supplier_invoice_no}<span className="vs-sub">{u.supplier_invoice_date || ''}</span></> : '—'}</td>
            <td style={{ textAlign: 'right' }}>{manage && <span className="vs-dots"><button onClick={(e) => { e.stopPropagation(); setMenu(menu === u.id ? null : u.id) }}>⋮</button>
              {menu === u.id && <div className="vs-menu"><button onClick={() => { setMenu(null); setEdit({ ...u }) }}>Edit</button>{u.status === 'IN_STOCK' && <button style={{ color: '#b42318' }} onClick={() => { setMenu(null); removeBike(u) }}>Remove</button>}</div>}</span>}</td></tr>))}</tbody></table>
          {!units.length && <div className="muted-note" style={{ padding: 10 }}>No bikes match.</div>}</div>)}
        <Pager page={page} size={psize} total={total} onPage={setPage} onSize={(n) => { setPsize(n); setPage(1) }} />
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
