// Accessories stock: helmets (Studds / KTM Branding), jackets, gloves, parking covers.
// Owner and Admin maintain it; the GM views it. Same layout as the vehicle stock.
import { confirmDialog } from '../../components/Dialog'
import { Fragment, useEffect, useMemo, useState } from 'react'
import Pager from '../../components/Pager'
import api from '../../lib/api'
import { Loading } from '../../components/ui'
import { CSS } from './VehicleStockPanel'

const err = (e, d) => e.response?.data?.detail || d
const R = { textAlign: 'right' }
const KINDS = { HELMET: 'Helmets', JACKET: 'Jackets', GLOVES: 'Gloves', PARKING_COVER: 'Parking covers' }
const ONE = { HELMET: 'Helmet', JACKET: 'Jacket', GLOVES: 'Gloves', PARKING_COVER: 'Parking cover' }
const SIZES = ['S', 'M', 'L', 'XL', 'XXL', '2XL', '3XL']
const rupee = (v) => (v || v === 0 ? '₹' + Number(v).toLocaleString('en-IN') : '')
const KC = { HELMET: ['#e3edff', '#1d4ed8'], JACKET: ['#ffe9d2', '#b45309'], GLOVES: ['#efe3ff', '#7e22ce'], PARKING_COVER: ['#d8f3ef', '#0f766e'] }
const TC = { studds: ['#fde2e8', '#be123c'], 'ktm branding': ['#ffe9d2', '#c2410c'] }
const SWATCH = { black: '#1f2937', white: '#f8fafc', orange: '#f97316', blue: '#2563eb', red: '#dc2626', grey: '#9ca3af', gray: '#9ca3af', silver: '#cbd5e1', yellow: '#facc15', green: '#16a34a' }
const Pill = ({ c, children }) => (<span className="vs-pill" style={{ background: c[0], color: c[1] }}>{children}</span>)
const KindPill = ({ k }) => <Pill c={KC[k] || ['#eee', '#333']}>{ONE[k] || k}</Pill>
const TypePill = ({ t }) => (t ? <Pill c={TC[t.toLowerCase()] || ['#e5e7eb', '#374151']}>{t}</Pill> : <span style={{ color: '#9ca3af' }}>—</span>)
const SZC = { XS: ['#e0f2fe', '#0369a1'], S: ['#dcfce7', '#15803d'], M: ['#fef9c3', '#a16207'], L: ['#ffedd5', '#c2410c'], XL: ['#fee2e2', '#b91c1c'], XXL: ['#f3e8ff', '#7e22ce'], '2XL': ['#f3e8ff', '#7e22ce'], '3XL': ['#e0e7ff', '#4338ca'] }
const SizePill = ({ v }) => (v ? <span className="vs-pill" style={{ background: (SZC[v.toUpperCase()] || ['#e5e7eb', '#374151'])[0], color: (SZC[v.toUpperCase()] || ['#e5e7eb', '#374151'])[1], minWidth: 38, textAlign: 'center', fontWeight: 600 }}>{v}</span> : <span style={{ color: '#9ca3af' }}>—</span>)
const ColorTag = ({ v }) => {
  if (!v) return <span style={{ color: '#9ca3af' }}>—</span>
  const dot = SWATCH[v.toLowerCase().split(/[\s(]/)[0]] || '#94a3b8'
  return <span className="vs-pill" style={{ background: '#f3f4f6', color: '#1f2937', display: 'inline-flex', alignItems: 'center', gap: 7 }}><i style={{ width: 10, height: 10, borderRadius: '50%', background: dot, border: '1px solid rgba(0,0,0,.2)', display: 'inline-block' }} />{v}</span>
}
const Field = ({ label, children }) => (<div className="field" style={{ marginBottom: 0 }}><label>{label}</label>{children}</div>)
const EMPTY = { kind: 'HELMET', sub_type: '', name: '', variant: '', color: '', price: '', details: '', qty: '', branch_id: '', reference: '' }

export default function AccessoriesPanel() {
  const [d, setD] = useState(null)
  const [tab, setTab] = useState('stock')
  const [kind, setKind] = useState('')
  const [open, setOpen] = useState({})
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const [q, setQ] = useState('')
  const [menu, setMenu] = useState(null)
  const [edit, setEdit] = useState(null)
  const [nf, setNf] = useState(EMPTY)
  const [mv, setMv] = useState({ action: 'ALLOCATE', item_id: '', qty: '', from_branch_id: '', to_branch_id: '', reference: '', note: '' })
  const [file, setFile] = useState(null)
  const [mode, setMode] = useState('add')
  const [ures, setUres] = useState(null)

  const load = () => api.get('/stock/summary').then((r) => setD(r.data)).catch(() => setD(false))
  useEffect(() => { load() }, [])
  const manage = !!d?.can_manage
  const branches = d?.branches || []
  const items = useMemo(() => (d?.items || []).filter((i) => i.kind !== 'VEHICLE'), [d])
  const subTypes = useMemo(() => [...new Set(items.map((i) => i.sub_type).filter(Boolean))], [items])
  const [pg, setPg] = useState({ stock: 1, list: 1 })     // current page of the Stock table and the Item list
  const [psz, setPsz] = useState(50)
  useEffect(() => { setPg({ stock: 1, list: 1 }) }, [kind, q])   // eslint-disable-line
  if (d === null) return <Loading />
  if (d === false) return <div className="hint">Could not load accessories stock.</div>

  const note = msg && <div className="hint" style={{ margin: '10px 0', ...(msg.ok ? {} : { background: 'var(--red-light)', color: '#7a2318' }) }}>{msg.text}</div>
  const T = ({ id, children }) => (<button className={'btn btn-sm ' + (tab === id ? 'btn-primary' : 'btn-outline')} onClick={() => { setTab(id); setMsg(null) }}>{children}</button>)
  async function run(fn, okText) {
    setBusy(true); setMsg(null)
    try { await fn(); if (okText) setMsg({ ok: true, text: okText }); load() } catch (e) { setMsg({ ok: false, text: err(e, 'Could not save.') }) } finally { setBusy(false) }
  }
  const sel = (v, f, opts, ph) => (<select className="input" value={v} onChange={(e) => f(e.target.value)}><option value="">{ph}</option>{opts.map(([val, lab]) => <option key={val} value={val}>{lab}</option>)}</select>)
  const brOpts = branches.map((b) => [b.id, b.name])
  const body = (f) => ({ kind: f.kind, name: f.name.trim(), variant: (f.variant || '').trim(), color: (f.color || '').trim(), sub_type: (f.sub_type || '').trim(), price: f.price === '' || f.price == null ? null : Number(f.price), details: f.details || '' })
  const download = async (path, name, params) => {
    try { const r = await api.get(path, { params, responseType: 'blob' }); const a = document.createElement('a'); a.href = URL.createObjectURL(r.data); a.download = name; a.click() }
    catch (e) { setMsg({ ok: false, text: 'Could not download.' }) }
  }

  const shown = items.filter((i) => (!kind || i.kind === kind) && (!q || (i.label + ' ' + i.kind).toLowerCase().includes(q.toLowerCase())))
  // groups: kind > product (type + name)
  const groups = {}
  shown.forEach((i) => { const g = ((groups[i.kind] ||= {})[i.sub_type + '|' + i.name] ||= { sub_type: i.sub_type, name: i.name, price: i.price, details: i.details, rows: [] }); g.rows.push(i); if (!g.price && i.price) g.price = i.price; if (!g.details && i.details) g.details = i.details })
  const allGs = Object.keys(KINDS).filter((k) => groups[k]).flatMap((k) => Object.values(groups[k]).map((g) => [k, g]))   // every product, in order
  const pageGs = allGs.slice((Math.min(pg.stock, Math.max(1, Math.ceil(allGs.length / psz))) - 1) * psz, Math.min(pg.stock, Math.max(1, Math.ceil(allGs.length / psz))) * psz)
  const SZ = { XS: 0, S: 1, M: 2, L: 3, XL: 4, XXL: 5, '2XL': 5, '3XL': 6 }
  const bySize = (a, b) => (SZ[a.variant?.toUpperCase()] ?? 50) - (SZ[b.variant?.toUpperCase()] ?? 50) || (a.color || '').localeCompare(b.color || '')
  const sortedList = [...shown].sort((a, b) => a.kind.localeCompare(b.kind) || (a.sub_type || '').localeCompare(b.sub_type || '') || a.name.localeCompare(b.name) || bySize(a, b))
  const listPage = Math.min(pg.list, Math.max(1, Math.ceil(sortedList.length / psz)))
  const listRows = sortedList.slice((listPage - 1) * psz, listPage * psz)
  const sum = (rows, f) => rows.reduce((a, r) => a + f(r), 0)

  const addItem = () => run(async () => {
    const r = await api.post('/stock/items', body(nf))
    if (nf.qty) await api.post('/stock/movements', { item_id: r.data.id, move_type: nf.branch_id ? 'RECEIPT' : 'RECEIVE', to_branch_id: nf.branch_id ? Number(nf.branch_id) : null, qty: Number(nf.qty), reference: nf.reference || null })
    setNf({ ...EMPTY, kind: nf.kind, sub_type: nf.sub_type, name: nf.name })
  }, 'Saved.')
  const saveEdit = () => run(async () => { await api.put(`/stock/items/${edit.id}`, body(edit)); setEdit(null) }, 'Saved.')
  const removeItem = async (i) => { if (await confirmDialog({ title: 'Remove this item?', message: `${i.label} will be removed from the list.`, confirmText: 'Remove', tone: 'danger' })) run(() => api.delete(`/stock/items/${i.id}`), 'Item removed.') }
  const moveGo = () => run(async () => {
    const a = mv.action
    await api.post('/stock/movements', { item_id: Number(mv.item_id), move_type: a, qty: Number(mv.qty), reference: mv.reference || null, note: mv.note || null,
      from_branch_id: a === 'TRANSFER' ? Number(mv.from_branch_id) : null, to_branch_id: a === 'RECEIVE' ? null : a === 'ALLOCATE' || a === 'TRANSFER' ? Number(mv.to_branch_id) : null })
    setMv({ ...mv, qty: '', note: '' })
  }, 'Done.')
  async function runUpload(apply) {
    if (!file) { setMsg({ ok: false, text: 'Choose a file first.' }); return }
    setBusy(true); setMsg(null)
    try {
      const fd = new FormData(); fd.append('file', file); fd.append('mode', mode); fd.append('apply', apply ? 'true' : 'false')
      const r = await api.post('/stock/bulk', fd, { headers: { 'Content-Type': 'multipart/form-data' } }); setUres(r.data)
      if (r.data.applied) { setMsg({ ok: true, text: 'Saved to stock.' }); setFile(null); load() }
      else if (r.data.errors) setMsg({ ok: false, text: `${r.data.errors} row${r.data.errors === 1 ? ' has' : 's have'} a problem. Nothing was saved.` })
      else setMsg({ ok: true, text: 'The file is fine. Nothing is saved yet. Press "Save to stock".' })
    } catch (e) { setUres(null); setMsg({ ok: false, text: err(e, 'Could not read the file.') }) } finally { setBusy(false) }
  }

  const src = mv.action === 'TRANSFER' ? mv.from_branch_id : mv.action === 'ALLOCATE' ? 'wh' : null
  const it = items.find((i) => String(i.id) === String(mv.item_id))
  const avail = it && src ? (src === 'wh' ? it.warehouse : it.by_branch[src] || 0) : null
  const kt = d.kinds

  return (
    <div onClick={() => menu && setMenu(null)}>
      <style>{CSS}</style>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(190px,1fr))', gap: 12, marginBottom: 14 }}>
        {Object.entries(KINDS).map(([k, l]) => (
          <div className="card" key={k} style={{ cursor: 'pointer', outline: kind === k ? '2px solid #1f6b4a' : 'none' }} onClick={() => { setKind(kind === k ? '' : k); setTab('stock') }}>
            <div className="card-pad"><div className="muted-note">{l}</div><div style={{ fontSize: 28, fontWeight: 700 }}>{kt[k]?.available_total ?? 0}</div>
              <div className="muted-note">Warehouse {kt[k]?.warehouse ?? 0} · Showrooms {kt[k]?.allocated ?? 0}</div></div></div>))}
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        <T id="stock">Stock</T><T id="list">Item list</T>
        {manage && <T id="add">Add item</T>}{manage && <T id="upload">Upload Excel</T>}{manage && <T id="move">Allocate / Move</T>}
      </div>
      {note}

      {(tab === 'stock' || tab === 'list') && (<div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        <select className="input" style={{ maxWidth: 190 }} value={kind} onChange={(e) => setKind(e.target.value)}><option value="">All accessories</option>{Object.entries(KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <input className="input" style={{ maxWidth: 240 }} placeholder="Search name / type / size / colour" value={q} onChange={(e) => setQ(e.target.value)} /></div>)}

      {tab === 'stock' && (<div className="card"><div className="card-pad"><div className="vs-wrap">
        {!shown.length ? <div className="muted-note" style={{ padding: 10 }}>No accessories yet.{manage && ' Use "Upload Excel" or "Add item".'}</div> : (
          <table className="vs-table"><thead><tr><th>Type / product / size</th><th style={R}>Price</th><th style={R}>Warehouse</th>{branches.map((b) => <th key={b.id} style={R}>{b.name}</th>)}<th style={R}>Total</th></tr></thead>
            <tbody>{Object.keys(KINDS).filter((k) => pageGs.some(([kk]) => kk === k)).map((k) => {
              const gs = pageGs.filter(([kk]) => kk === k).map(([, g]) => g); const all = Object.values(groups[k]).flatMap((g) => g.rows)
              return (<Fragment key={k}>
                <tr className="vs-fam"><td className="vs-nw">{KINDS[k]}</td><td /><td style={R}>{sum(all, (r) => r.warehouse)}</td>{branches.map((b) => <td key={b.id} style={R}>{sum(all, (r) => r.by_branch[b.id] || 0)}</td>)}<td style={R}>{sum(all, (r) => r.total)}</td></tr>
                {gs.map((g) => { const key = k + g.sub_type + g.name; return (<Fragment key={key}>
                  <tr style={{ cursor: 'pointer' }} onClick={() => setOpen({ ...open, [key]: !open[key] })}>
                    <td className="vs-nw" style={{ paddingLeft: 24, fontWeight: 600, minWidth: 300 }}>{open[key] ? '▾' : '▸'} {g.name}{g.sub_type && <span style={{ marginLeft: 8, fontWeight: 400, color: '#64748b', fontSize: 12.5 }}>· {g.sub_type}</span>}</td>
                    <td style={R}>{rupee(g.price)}</td><td style={R}>{sum(g.rows, (r) => r.warehouse)}</td>{branches.map((b) => <td key={b.id} style={R}>{sum(g.rows, (r) => r.by_branch[b.id] || 0)}</td>)}
                    <td style={{ ...R, fontWeight: 700 }}>{sum(g.rows, (r) => r.total)}</td></tr>
                  {open[key] && g.details && <tr><td colSpan={4 + branches.length} style={{ paddingLeft: 48, color: '#475569', whiteSpace: 'normal', fontSize: 12.5, lineHeight: 1.5 }}>{g.details}</td></tr>}
                  {open[key] && [...g.rows].sort(bySize).map((r) => (<tr key={r.id} style={{ color: '#475569' }}><td className="vs-nw" style={{ paddingLeft: 48 }}>{[r.variant && 'Size ' + r.variant, r.color].filter(Boolean).join(' · ') || '—'}</td><td />
                    <td style={R}>{r.warehouse}</td>{branches.map((b) => <td key={b.id} style={R}>{r.by_branch[b.id] || 0}</td>)}<td style={R}>{r.total}</td></tr>))}
                </Fragment>) })}
              </Fragment>) })}</tbody></table>)}
        </div><Pager page={pg.stock} size={psz} total={allGs.length} onPage={(n) => setPg({ ...pg, stock: n })} onSize={(n) => { setPsz(n); setPg({ stock: 1, list: 1 }) }} />
        <div className="muted-note" style={{ marginTop: 8 }}>Click a product to see its sizes, colours and details. The count above is products; open a product to see its sizes.</div>
      </div></div>)}

      {tab === 'list' && (<div className="card"><div className="card-pad">
        {edit && (<div className="card" style={{ marginBottom: 12, border: '2px solid #2f80ed' }}><div className="card-pad">
          <h4 style={{ margin: '0 0 8px' }}>Edit item</h4>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(190px,1fr))', gap: 10 }}>
            <Field label="Type (helmets)"><input className="input" list="ac-sub" value={edit.sub_type || ''} onChange={(e) => setEdit({ ...edit, sub_type: e.target.value })} /></Field>
            <Field label="Name"><input className="input" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <Field label="Size"><input className="input" list="ac-size" value={edit.variant || ''} onChange={(e) => setEdit({ ...edit, variant: e.target.value })} /></Field>
            <Field label="Colour"><input className="input" value={edit.color || ''} onChange={(e) => setEdit({ ...edit, color: e.target.value })} /></Field>
            <Field label="Price (₹)"><input className="input" type="number" min="0" value={edit.price ?? ''} onChange={(e) => setEdit({ ...edit, price: e.target.value })} /></Field>
          </div>
          <div style={{ marginTop: 10 }}><Field label="Details"><textarea className="input" rows={3} value={edit.details || ''} onChange={(e) => setEdit({ ...edit, details: e.target.value })} /></Field></div>
          <div style={{ marginTop: 10, display: 'flex', gap: 8 }}><button className="btn btn-primary btn-sm" disabled={busy} onClick={saveEdit}>Save changes</button><button className="btn btn-outline btn-sm" onClick={() => setEdit(null)}>Cancel</button></div>
        </div></div>)}
        <div className="vs-wrap"><table className="vs-table">
          <thead><tr><th>Item</th><th>Category</th><th>Size</th><th>Colour</th><th style={R}>Price</th><th style={R}>Warehouse</th><th style={R}>Showrooms</th><th style={R}>Total</th><th /></tr></thead>
          <tbody>{listRows.map((i) => (<tr key={i.id}>
            <td className="cell-primary">{i.name}</td><td className="vs-nw"><KindPill k={i.kind} /> {i.kind === 'HELMET' && <TypePill t={i.sub_type} />}</td><td className="vs-nw">{i.variant || '—'}</td><td className="vs-nw">{i.color || '—'}</td>
            <td style={R}>{rupee(i.price) || '—'}</td><td style={R}>{i.warehouse}</td><td style={R}>{i.total - i.warehouse}</td><td style={{ ...R, fontWeight: 700 }}>{i.total}</td>
            <td style={R}>{manage && <span className="vs-dots"><button onClick={(e) => { e.stopPropagation(); setMenu(menu === i.id ? null : i.id) }}>⋮</button>
              {menu === i.id && <div className="vs-menu"><button onClick={() => { setMenu(null); setEdit({ ...i }) }}>Edit</button><button style={{ color: '#b42318' }} onClick={() => { setMenu(null); removeItem(i) }}>Remove</button></div>}</span>}</td></tr>))}</tbody></table>
          {!shown.length && <div className="muted-note" style={{ padding: 10 }}>Nothing matches.</div>}</div>
        <Pager page={listPage} size={psz} total={sortedList.length} onPage={(n) => setPg({ ...pg, list: n })} onSize={(n) => { setPsz(n); setPg({ stock: 1, list: 1 }) }} />
      </div></div>)}

      {tab === 'add' && manage && (<div className="card"><div className="card-pad">
        <datalist id="ac-sub">{[...new Set(['Studds', 'KTM Branding', ...subTypes])].map((s) => <option key={s} value={s} />)}</datalist>
        <datalist id="ac-size">{SIZES.map((s) => <option key={s} value={s} />)}</datalist>
        <h4 style={{ margin: '0 0 8px' }}>Add an item (one size / colour)</h4>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(190px,1fr))', gap: 10 }}>
          <Field label="Type *">{sel(nf.kind, (v) => setNf({ ...nf, kind: v }), Object.entries(ONE), '')}</Field>
          {nf.kind === 'HELMET' && <Field label="Helmet type"><input className="input" list="ac-sub" value={nf.sub_type} onChange={(e) => setNf({ ...nf, sub_type: e.target.value })} placeholder="Studds / KTM Branding" /></Field>}
          <Field label="Name *"><input className="input" value={nf.name} onChange={(e) => setNf({ ...nf, name: e.target.value })} /></Field>
          {nf.kind !== 'PARKING_COVER' && <Field label="Size"><input className="input" list="ac-size" value={nf.variant} onChange={(e) => setNf({ ...nf, variant: e.target.value })} /></Field>}
          <Field label="Colour"><input className="input" value={nf.color} onChange={(e) => setNf({ ...nf, color: e.target.value })} /></Field>
          <Field label="Price (₹)"><input className="input" type="number" min="0" value={nf.price} onChange={(e) => setNf({ ...nf, price: e.target.value })} /></Field>
          <Field label="Opening quantity"><input className="input" type="number" min="0" value={nf.qty} onChange={(e) => setNf({ ...nf, qty: e.target.value })} /></Field>
          <Field label="Location">{sel(nf.branch_id, (v) => setNf({ ...nf, branch_id: v }), brOpts, 'Warehouse')}</Field>
          <Field label="Challan / reference"><input className="input" value={nf.reference} onChange={(e) => setNf({ ...nf, reference: e.target.value })} /></Field>
        </div>
        <div style={{ marginTop: 10 }}><Field label="Details (specification / benefits)"><textarea className="input" rows={3} value={nf.details} onChange={(e) => setNf({ ...nf, details: e.target.value })} /></Field></div>
        <div style={{ marginTop: 12 }}><button className="btn btn-primary" disabled={busy || !nf.name.trim()} onClick={addItem}>Save item</button></div>
        <div className="muted-note" style={{ marginTop: 8 }}>To add stock to an item that already exists, use Allocate / Move &gt; Receive, or the Excel upload.</div>
      </div></div>)}

      {tab === 'upload' && manage && (<div className="card"><div className="card-pad">
        <div className="muted-note" style={{ marginBottom: 10 }}>One row per item and place. Columns: Type, Sub type, Name, Size, Color, Price, Details, Location, Quantity, Reference, Note. Type is Helmet, Jacket, Gloves or Parking cover; Sub type is the helmet type (Studds / KTM Branding).</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          <button className="btn btn-outline btn-sm" onClick={() => download('/stock/bulk/template', 'accessories-upload-template.xlsx', { format: 'xlsx' })}>Download template</button>
          <button className="btn btn-outline btn-sm" onClick={() => download('/stock/bulk/export', 'current-accessories.xlsx')}>Download current stock</button></div>
        <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', marginBottom: 12 }}>
          {[['add', 'Add stock (quantity is added)'], ['set', 'Set stock (quantity becomes the count)'], ['items', 'Items only (no quantity)']].map(([v, l]) => (
            <label key={v} style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="radio" checked={mode === v} onChange={() => { setMode(v); setUres(null); setMsg(null) }} />{l}</label>))}</div>
        <input className="input" type="file" accept=".xlsx,.csv" onChange={(e) => { setFile(e.target.files?.[0] || null); setUres(null); setMsg(null) }} />
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <button className="btn btn-outline" disabled={busy || !file} onClick={() => runUpload(false)}>Check file</button>
          <button className="btn btn-primary" disabled={busy || !file || !ures || ures.errors > 0 || ures.applied} onClick={() => runUpload(true)}>Save to stock</button></div>
        {ures && (<div style={{ marginTop: 18 }}>
          <div style={{ display: 'flex', gap: 22, flexWrap: 'wrap', marginBottom: 10 }}>
            <span><b>{ures.rows}</b> rows</span><span><b>{ures.counts.items_new}</b> new items</span><span><b>{ures.counts.items_existing}</b> items already there</span>
            {mode !== 'items' && <span><b>{ures.counts.stock_changed}</b> stock changes</span>}
            <span style={{ color: ures.errors ? '#b42318' : '#0f6b3a' }}><b>{ures.errors}</b> problem{ures.errors === 1 ? '' : 's'}</span></div>
          <div className="vs-wrap"><table className="vs-table"><thead><tr><th>Row</th><th>Item</th><th>Place</th><th>What happens</th><th>Result</th></tr></thead>
            <tbody>{[...ures.results].sort((a, b) => (a.status === 'error' ? 0 : 1) - (b.status === 'error' ? 0 : 1)).slice(0, 300).map((r) => (
              <tr key={r.line} style={r.status === 'error' ? { background: 'var(--red-light)' } : undefined}><td>{r.line}</td><td>{r.item}</td><td>{r.place || '—'}</td><td>{r.action || '—'}</td>
                <td style={{ fontWeight: 600, color: r.status === 'error' ? '#7a2318' : '#0f6b3a' }}>{r.status === 'error' ? `✕ ${r.message}` : '✓ OK'}</td></tr>))}</tbody></table></div>
        </div>)}
      </div></div>)}

      {tab === 'move' && manage && (<div className="card"><div className="card-pad">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 12 }}>
          <Field label="What">{sel(mv.action, (v) => setMv({ ...mv, action: v }), [['RECEIVE', 'Receive into warehouse'], ['ALLOCATE', 'Warehouse → showroom'], ['TRANSFER', 'Showroom → showroom']], '')}</Field>
          <Field label="Item"><select className="input" value={mv.item_id} onChange={(e) => setMv({ ...mv, item_id: e.target.value })}><option value="">Select item</option>
            {Object.entries(KINDS).map(([k, l]) => (<optgroup key={k} label={l}>{items.filter((i) => i.kind === k).map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}</optgroup>))}</select></Field>
          {mv.action === 'TRANSFER' && <Field label="From showroom">{sel(mv.from_branch_id, (v) => setMv({ ...mv, from_branch_id: v }), brOpts, 'Select')}</Field>}
          {mv.action !== 'RECEIVE' && <Field label="To showroom">{sel(mv.to_branch_id, (v) => setMv({ ...mv, to_branch_id: v }), brOpts.filter(([v]) => String(v) !== String(mv.from_branch_id)), 'Select')}</Field>}
          <Field label={`How many${avail != null ? ` (available ${avail})` : ''}`}><input className="input" type="number" min="1" value={mv.qty} onChange={(e) => setMv({ ...mv, qty: e.target.value })} /></Field>
          <Field label="Challan / reference"><input className="input" value={mv.reference} onChange={(e) => setMv({ ...mv, reference: e.target.value })} /></Field>
          <Field label="Note"><input className="input" value={mv.note} onChange={(e) => setMv({ ...mv, note: e.target.value })} /></Field>
        </div>
        <div style={{ marginTop: 12 }}><button className="btn btn-primary" disabled={busy || !mv.item_id || !mv.qty || (mv.action !== 'RECEIVE' && !mv.to_branch_id) || (mv.action === 'TRANSFER' && !mv.from_branch_id)} onClick={moveGo}>Save</button></div>
      </div></div>)}
    </div>)
}
