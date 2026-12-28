// Accessories stock: helmets (Studds / KTM Branding), jackets, gloves, parking covers.
// Owner, GM and Admin maintain it. Same layout as the vehicle stock.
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
const imgCache = new Map()
const ICON = { HELMET: '🪖', JACKET: '🧥', GLOVES: '🧤', PARKING_COVER: '☂️' }
// One product picture. Fetched with the login token (so it stays private) and cached for the session.
function ProductImg({ kind, sub_type, name, has, ver, w = 44, h = 44, r = 12 }) {
  const key = `${kind}|${sub_type}|${name}|${ver}`
  const [url, setUrl] = useState(imgCache.get(key) || null)
  useEffect(() => {
    if (!has) { setUrl(null); return undefined }
    if (imgCache.has(key)) { setUrl(imgCache.get(key)); return undefined }
    let alive = true
    api.get('/stock/product/image', { params: { kind, name, sub_type }, responseType: 'blob' })
      .then((res) => { const u = URL.createObjectURL(res.data); imgCache.set(key, u); if (alive) setUrl(u) }).catch(() => {})
    return () => { alive = false }
  }, [key, has])   // eslint-disable-line
  return (<span className="ak-th" style={{ width: w, height: h, borderRadius: r }}>{url ? <img src={url} alt={name} /> : <span style={{ fontSize: Math.min(w, h) / 2 }}>{ICON[kind] || '📦'}</span>}</span>)
}
const ACSS = `
.ak-th{display:inline-grid;place-items:center;overflow:hidden;background:linear-gradient(135deg,#e2e8f0,#f8fafc);border:1px solid #e2e8f0;flex:none}
.ak-th img{width:100%;height:100%;object-fit:cover;display:block}
.ak-pr{display:inline-flex;align-items:center;gap:8px;font-weight:700}
.ak-pen{border:0;background:#EFF6FF;color:#2563EB;border-radius:8px;padding:2px 8px;font-size:12px;cursor:pointer}
.ak-inl{display:inline-flex;gap:6px;align-items:center}.ak-inl .input{width:96px;padding:5px 9px;border:2px solid #2563EB;border-radius:10px;font-weight:700;text-align:right}
.ak-ok,.ak-no{border:0;width:28px;height:28px;border-radius:9px;color:#fff;cursor:pointer;font-size:14px}.ak-ok{background:#16A34A}.ak-no{background:#94a3b8}
.ak-sub{font-size:12px;color:#64748b;margin-top:1px;font-weight:400}
.ak-rows{width:100%;border-collapse:collapse;font-size:13px;margin:6px 0 4px}.ak-rows th{text-align:left;font-size:11.5px;color:#64748b;padding:4px 6px}.ak-rows td{padding:4px 4px}.ak-rows .input{width:100%;box-sizing:border-box;padding:7px 9px}
.ak-pick{border:2px dashed #C4B5FD;border-radius:16px;background:rgba(237,233,254,.4);display:grid;place-items:center;text-align:center;font-size:12.5px;color:#6D28D9;cursor:pointer;overflow:hidden}
.ak-pick img{width:100%;height:100%;object-fit:cover}
`
const Field = ({ label, children }) => (<div className="field" style={{ marginBottom: 0 }}><label>{label}</label>{children}</div>)
const AT = { HELMET: ['sk-blue', '🪖'], JACKET: ['sk-amber', '🧥'], GLOVES: ['sk-purple', '🧤'], PARKING_COVER: ['sk-green', '☂️'] }   // card colour + icon
const NEW_PRODUCT = { kind: 'HELMET', sub_type: '', name: '', price: '', details: '', reference: '', file: null, rows: [{ variant: '', color: '', qty: '', branch_id: '' }] }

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
  const [stp, setStp] = useState('')                          // helmet type filter
  const [pview, setPview] = useState(null)                    // product open in the preview pop-up
  const [pedit, setPedit] = useState(null)                    // product being edited inside the pop-up
  const [pp, setPp] = useState(null)                          // inline price edit: { key, val }
  const [showAdd, setShowAdd] = useState(false)
  const [ap, setAp] = useState(NEW_PRODUCT)
  const [iv, setIv] = useState(0)                             // bumps after a picture changes
  const [pmsg, setPmsg] = useState(null)                      // message inside a pop-up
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
  useEffect(() => { setPg({ stock: 1, list: 1 }) }, [kind, q, stp])   // eslint-disable-line
  if (d === null) return <Loading />
  if (d === false) return <div className="hint">Could not load accessories stock.</div>

  const note = msg && <div className="hint" style={{ margin: '10px 0', ...(msg.ok ? {} : { background: 'var(--red-light)', color: '#7a2318' }) }}>{msg.text}</div>
  const T = ({ id, children }) => (<button className={'btn ' + (tab === id ? 'btn-primary' : 'btn-outline') + ' btn-sm'} onClick={() => { setTab(id); setMsg(null) }}>{children}</button>)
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

  const SZ = { XS: 0, S: 1, M: 2, L: 3, XL: 4, XXL: 5, '2XL': 5, '3XL': 6 }
  const bySize = (a, b) => (SZ[a.variant?.toUpperCase()] ?? 50) - (SZ[b.variant?.toUpperCase()] ?? 50) || (a.color || '').localeCompare(b.color || '')
  const shown = items.filter((i) => (!kind || i.kind === kind) && (!stp || i.sub_type === stp) && (!q || (i.label + ' ' + i.kind).toLowerCase().includes(q.toLowerCase())))
  // groups: kind > product (type + name)
  const groups = {}
  shown.forEach((i) => { const g = ((groups[i.kind] ||= {})[i.sub_type + '|' + i.name] ||= { sub_type: i.sub_type, name: i.name, price: i.price, details: i.details, rows: [] }); g.rows.push(i); if (!g.price && i.price) g.price = i.price; if (!g.details && i.details) g.details = i.details })
  const allGs = Object.keys(KINDS).filter((k) => groups[k]).flatMap((k) => Object.values(groups[k]).map((g) => [k, g]))   // every product, in order
  const pageGs = allGs.slice((Math.min(pg.stock, Math.max(1, Math.ceil(allGs.length / psz))) - 1) * psz, Math.min(pg.stock, Math.max(1, Math.ceil(allGs.length / psz))) * psz)
  const sortedList = [...shown].sort((a, b) => a.kind.localeCompare(b.kind) || (a.sub_type || '').localeCompare(b.sub_type || '') || a.name.localeCompare(b.name) || bySize(a, b))
  const listPage = Math.min(pg.list, Math.max(1, Math.ceil(sortedList.length / psz)))
  const listRows = sortedList.slice((listPage - 1) * psz, listPage * psz)
  const sum = (rows, f) => rows.reduce((a, r) => a + f(r), 0)

  const pkey = (k, g) => k + '|' + g.sub_type + '|' + g.name
  const hasImg = (g) => g.rows.some((r) => r.has_image)
  const vtext = (rows) => {
    const sz = [...new Set(rows.map((r) => r.variant).filter(Boolean))].sort((a, b) => (SZ[a.toUpperCase()] ?? 50) - (SZ[b.toUpperCase()] ?? 50))
    const cl = new Set(rows.map((r) => r.color).filter(Boolean))
    return [sz.length > 1 ? `${sz[0]}–${sz[sz.length - 1]}` : sz[0], cl.size ? `${cl.size} colour${cl.size > 1 ? 's' : ''}` : null].filter(Boolean).join(' · ')
  }
  const savePrice = (k, g) => run(async () => {
    const price = pp.val === '' ? null : Number(pp.val)
    await api.put('/stock/product/price', { kind: k, name: g.name, sub_type: g.sub_type, price })
    setPp(null)
  }, 'Price saved.')
  const uploadPic = async (k, g, file) => {
    const fd = new FormData(); fd.append('kind', k); fd.append('name', g.name); fd.append('sub_type', g.sub_type || ''); fd.append('file', file)
    await api.post('/stock/product/image', fd, { headers: { 'Content-Type': 'multipart/form-data' } }); setIv((v) => v + 1)
  }
  const saveProduct = async () => {          // edit name / type / price / details (and picture) of a whole product
    const { k, g } = pview; setBusy(true); setPmsg(null)
    try {
      for (const r of g.rows) await api.put(`/stock/items/${r.id}`, body({ ...r, name: pedit.name, sub_type: k === 'HELMET' ? pedit.sub_type : r.sub_type, price: pedit.price, details: pedit.details }))
      const ng = { ...g, name: pedit.name.trim(), sub_type: k === 'HELMET' ? (pedit.sub_type || '').trim() : g.sub_type }
      if (pedit.file) await uploadPic(k, ng, pedit.file)
      setPedit(null); setPview(null); setMsg({ ok: true, text: 'Saved.' }); load()
    } catch (e) { setPmsg(err(e, 'Could not save.')) } finally { setBusy(false) }
  }
  const saveNew = async () => {              // one product, one or more size / colour rows
    const f = ap; setBusy(true); setPmsg(null)
    if (!f.name.trim()) { setPmsg('Enter the name'); setBusy(false); return }
    const rows = f.rows.filter((r) => r.variant.trim() || r.color.trim() || r.qty !== '')
    if (!rows.length) rows.push(f.rows[0])
    let done = 0
    try {
      for (const r of rows) {
        const it = await api.post('/stock/items', body({ kind: f.kind, name: f.name, variant: r.variant, color: r.color, sub_type: f.kind === 'HELMET' ? f.sub_type : '', price: f.price, details: f.details }))
        if (r.qty) await api.post('/stock/movements', { item_id: it.data.id, move_type: r.branch_id ? 'RECEIPT' : 'RECEIVE', to_branch_id: r.branch_id ? Number(r.branch_id) : null, qty: Number(r.qty), reference: f.reference || null })
        done += 1
      }
      if (f.file) await uploadPic(f.kind, { name: f.name.trim(), sub_type: f.kind === 'HELMET' ? f.sub_type.trim() : '' }, f.file)
      setShowAdd(false); setMsg({ ok: true, text: `${done} item${done === 1 ? '' : 's'} saved.` }); load()
    } catch (e) {
      setPmsg((done ? `${done} saved. ` : '') + `Row ${done + 1}: ` + err(e, 'could not be saved.')); setAp({ ...f, rows: rows.slice(done), file: f.file }); if (done) load()
    } finally { setBusy(false) }
  }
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
  const filterBar = (<div className="sk-bar">
    <select className="input" value={kind} onChange={(e) => setKind(e.target.value)}><option value="">All accessories</option>{Object.entries(KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
    {subTypes.length > 0 && <select className="input" value={stp} onChange={(e) => setStp(e.target.value)}><option value="">All types</option>{subTypes.map((t) => <option key={t} value={t}>{t}</option>)}</select>}
    <input className="input grow" placeholder="Search name / type / size / colour" value={q} onChange={(e) => setQ(e.target.value)} /></div>)

  return (
    <div onClick={() => menu && setMenu(null)}>
      <style>{CSS + ACSS}</style>
      <datalist id="ac-sub">{[...new Set(['Studds', 'KTM Branding', ...subTypes])].map((s) => <option key={s} value={s} />)}</datalist>
      <datalist id="ac-size">{SIZES.map((s) => <option key={s} value={s} />)}</datalist>
      <div className="sk-top">
        <h2>Accessories overview</h2>
        <T id="stock">Stock</T><T id="list">Item list</T>
        {manage && <T id="upload">Upload Excel</T>}{manage && <T id="move">Allocate / Move</T>}
        {manage && <button className="btn btn-primary" onClick={() => { setAp(NEW_PRODUCT); setPmsg(null); setShowAdd(true) }}>＋ Add accessory</button>}
      </div>
      <div className="sk-cards">
        {Object.entries(KINDS).map(([k, l]) => (
          <button type="button" key={k} className={`sk-card ${AT[k][0]}` + (kind === k ? ' on' : '')} onClick={() => { setKind(kind === k ? '' : k); setTab('stock') }}>
            <span className="ic">{AT[k][1]}</span><span className="n">{kt[k]?.available_total ?? 0}</span>
            <span><h3>{l}</h3><p>Warehouse {kt[k]?.warehouse ?? 0} · Showrooms {kt[k]?.allocated ?? 0}</p></span></button>))}
      </div>
      {note}

      {tab === 'stock' && (<div className="card" style={{ overflow: 'hidden' }}>{filterBar}<div className="card-pad"><div className="vs-wrap">
        {!shown.length ? <div className="muted-note" style={{ padding: 10 }}>No accessories yet.{manage && ' Use "＋ Add accessory" or "Upload Excel".'}</div> : (
          <table className="vs-table" style={{ minWidth: 760 }}><thead><tr><th style={{ width: 64 }} /><th>Product</th><th>Category</th><th style={R}>Price</th><th style={R}>Warehouse</th><th style={R}>Showrooms</th><th style={R}>Total</th><th /></tr></thead>
            <tbody>{pageGs.map(([k, g]) => {
              const key = pkey(k, g); const wh = sum(g.rows, (r) => r.warehouse); const tot = sum(g.rows, (r) => r.total)
              return (<tr key={key}>
                <td>{manage ? (<label title="Click to add or change the picture" style={{ cursor: 'pointer', display: 'inline-block' }}>
                  <ProductImg kind={k} sub_type={g.sub_type} name={g.name} has={hasImg(g)} ver={iv} />
                  <input type="file" accept=".jpg,.jpeg,.png,.webp" style={{ display: 'none' }} onChange={async (e) => {
                    const f = e.target.files?.[0]; e.target.value = ''; if (!f) return
                    setBusy(true); setMsg(null)
                    try { await uploadPic(k, g, f); setMsg({ ok: true, text: `Picture saved for ${g.name}.` }); load() } catch (er) { setMsg({ ok: false, text: err(er, 'Could not save the picture.') }) } finally { setBusy(false) }
                  }} /></label>) : <ProductImg kind={k} sub_type={g.sub_type} name={g.name} has={hasImg(g)} ver={iv} />}</td>
                <td><div className="cell-primary">{g.name}</div><div className="ak-sub">{[g.sub_type, vtext(g.rows)].filter(Boolean).join(' · ') || '—'}</div></td>
                <td className="vs-nw"><KindPill k={k} /></td>
                <td style={R}>{pp?.key === key ? (<span className="ak-inl"><input className="input" type="number" min="0" autoFocus value={pp.val} onChange={(e) => setPp({ ...pp, val: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') savePrice(k, g); if (e.key === 'Escape') setPp(null) }} />
                  <button className="ak-ok" disabled={busy} onClick={() => savePrice(k, g)} title="Save price">✓</button><button className="ak-no" onClick={() => setPp(null)} title="Cancel">✕</button></span>)
                  : (<span className="ak-pr">{rupee(g.price) || '—'}{manage && <button className="ak-pen" title="Change price" onClick={() => setPp({ key, val: g.price ?? '' })}>✎</button>}</span>)}</td>
                <td style={R}>{wh}</td><td style={R}>{tot - wh}</td><td style={{ ...R, fontWeight: 700 }}>{tot}</td>
                <td style={R}><button type="button" className="sk-link" onClick={() => { setPedit(null); setPmsg(null); setPview({ k, g }) }}>Preview ›</button></td></tr>)
            })}</tbody></table>)}
      </div><Pager page={pg.stock} size={psz} total={allGs.length} onPage={(n) => setPg({ ...pg, stock: n })} onSize={(n) => { setPsz(n); setPg({ stock: 1, list: 1 }) }} />
        <div className="muted-note" style={{ marginTop: 8 }}>Counts are for the whole product. Open Preview to see every size and colour, and each showroom.{manage ? ' Click ✎ beside a price to change it for all sizes and colours. Click a picture to add or change it.' : ' Only the Owner, GM and Admin can change prices and pictures.'}</div>
      </div></div>)}

      {tab === 'list' && (<div className="card" style={{ overflow: 'hidden' }}>{filterBar}<div className="card-pad">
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

      {pview && (() => { const { k, g } = pview; const cur = items.filter((i) => i.kind === k && i.sub_type === g.sub_type && i.name === g.name); const rows = [...cur].sort(bySize)
        const close = () => { setPview(null); setPedit(null); setPmsg(null) }
        return (<div className="sk-bg" onClick={() => !pedit && close()}><div className="sk-modal" style={{ width: 'min(620px,100%)' }} onClick={(e) => e.stopPropagation()}>
          <button className="sk-x" onClick={close} aria-label="Close">✕</button>
          {!pedit ? (<>
            <div style={{ display: 'flex', gap: 16, alignItems: 'center', marginBottom: 8 }}>
              <ProductImg kind={k} sub_type={g.sub_type} name={g.name} has={cur.some((r) => r.has_image)} ver={iv} w={110} h={138} r={16} />
              <div><div style={{ fontSize: 19, fontWeight: 800 }}>{g.name}</div><div className="ak-sub" style={{ fontSize: 13 }}>{[g.sub_type, ONE[k]].filter(Boolean).join(' · ')}</div>
                <div className="ak-pr" style={{ marginTop: 8, fontSize: 18 }}>{rupee(cur[0]?.price) || '—'}</div></div></div>
            {cur[0]?.details && <div style={{ fontSize: 13, color: '#475569', margin: '10px 0', lineHeight: 1.55 }}>{cur[0].details}</div>}
            <div className="vs-wrap"><table className="vs-table"><thead><tr><th>Size</th><th>Colour</th><th style={R}>Warehouse</th>{branches.map((b) => <th key={b.id} style={R}>{b.name.replace(/^S\.?K\.? ?(KTM )?/i, '')}</th>)}<th style={R}>Total</th></tr></thead>
              <tbody>{rows.map((r) => (<tr key={r.id}><td><b>{r.variant || '—'}</b></td><td>{r.color || '—'}</td><td style={R}>{r.warehouse}</td>{branches.map((b) => <td key={b.id} style={R}>{r.by_branch[b.id] || 0}</td>)}<td style={{ ...R, fontWeight: 700 }}>{r.total}</td></tr>))}</tbody></table></div>
            <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
              <button className="btn btn-outline" style={{ flex: 1 }} onClick={close}>Close</button>
              {manage && <button className="btn btn-primary" style={{ flex: 1 }} onClick={() => { setPmsg(null); setPedit({ name: g.name, sub_type: g.sub_type, price: cur[0]?.price ?? '', details: cur[0]?.details || '', file: null }) }}>Edit details</button>}</div>
          </>) : (<>
            <div className="ti" style={{ marginTop: 0 }}>EDIT {(ONE[k] || '').toUpperCase()}</div>
            <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', gap: 16 }}>
              <label className="ak-pick" style={{ height: 150 }}>{pedit.file ? <img src={URL.createObjectURL(pedit.file)} alt="" /> : <span><div style={{ fontSize: 28 }}>🖼️</div>Change picture<br /><span style={{ color: '#94a3b8' }}>JPG / PNG</span></span>}
                <input type="file" accept=".jpg,.jpeg,.png,.webp" style={{ display: 'none' }} onChange={(e) => setPedit({ ...pedit, file: e.target.files?.[0] || null })} /></label>
              <div className="sk-edit" style={{ gridTemplateColumns: '1fr', margin: 0 }}>
                <Field label="Name *"><input className="input" value={pedit.name} onChange={(e) => setPedit({ ...pedit, name: e.target.value })} /></Field>
                {k === 'HELMET' && <Field label="Helmet type"><input className="input" list="ac-sub" value={pedit.sub_type} onChange={(e) => setPedit({ ...pedit, sub_type: e.target.value })} /></Field>}
                <Field label="Price (₹)"><input className="input" type="number" min="0" value={pedit.price} onChange={(e) => setPedit({ ...pedit, price: e.target.value })} /></Field></div></div>
            <div style={{ marginTop: 10 }}><Field label="Details (specification / benefits)"><textarea className="input" rows={3} style={{ width: '100%', boxSizing: 'border-box' }} value={pedit.details} onChange={(e) => setPedit({ ...pedit, details: e.target.value })} /></Field></div>
            <div className="muted-note" style={{ marginTop: 6 }}>Name, type, price and details apply to every size and colour of this product.</div>
            {pmsg && <div style={{ marginTop: 10, padding: '8px 12px', borderRadius: 10, background: '#FEF2F2', color: '#991B1B', fontSize: 13 }}>{pmsg}</div>}
            <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
              <button className="btn btn-outline" style={{ flex: 1 }} onClick={() => { setPedit(null); setPmsg(null) }}>Cancel</button>
              <button className="btn btn-primary" style={{ flex: 1 }} disabled={busy || !pedit.name.trim()} onClick={saveProduct}>Save changes</button></div>
          </>)}
        </div></div>) })()}

      {showAdd && manage && (<div className="sk-bg"><div className="sk-modal" style={{ width: 'min(720px,100%)' }}>
        <button className="sk-x" onClick={() => setShowAdd(false)} aria-label="Close">✕</button>
        <div style={{ fontSize: 18, fontWeight: 800, marginBottom: 14 }}>Add accessory</div>
        <div style={{ display: 'grid', gridTemplateColumns: '150px 1fr', gap: 18 }}>
          <label className="ak-pick" style={{ height: 170 }}>{ap.file ? <img src={URL.createObjectURL(ap.file)} alt="" /> : <span><div style={{ fontSize: 30 }}>🖼️</div>Add picture<br /><span style={{ color: '#94a3b8' }}>JPG / PNG</span></span>}
            <input type="file" accept=".jpg,.jpeg,.png,.webp" style={{ display: 'none' }} onChange={(e) => setAp({ ...ap, file: e.target.files?.[0] || null })} /></label>
          <div className="sk-edit" style={{ margin: 0 }}>
            <Field label="Type *">{sel(ap.kind, (v) => setAp({ ...ap, kind: v }), Object.entries(ONE), '')}</Field>
            {ap.kind === 'HELMET' ? <Field label="Helmet type"><input className="input" list="ac-sub" value={ap.sub_type} onChange={(e) => setAp({ ...ap, sub_type: e.target.value })} placeholder="Studds / KTM Branding" /></Field> : <div />}
            <div className="full"><Field label="Name *"><input className="input" value={ap.name} onChange={(e) => setAp({ ...ap, name: e.target.value })} /></Field></div>
            <Field label="Price (₹)"><input className="input" type="number" min="0" value={ap.price} onChange={(e) => setAp({ ...ap, price: e.target.value })} /></Field>
            <Field label="Challan / reference"><input className="input" value={ap.reference} onChange={(e) => setAp({ ...ap, reference: e.target.value })} /></Field></div></div>
        <div style={{ fontWeight: 700, margin: '14px 0 2px', fontSize: 14 }}>{ap.kind === 'PARKING_COVER' ? 'Colours' : 'Sizes and colours'} <span style={{ fontWeight: 400, color: '#64748b', fontSize: 12.5 }}>(one row each, all saved together)</span></div>
        <table className="ak-rows"><thead><tr>{ap.kind !== 'PARKING_COVER' && <th>Size</th>}<th>Colour</th><th>Quantity</th><th>Location</th><th /></tr></thead>
          <tbody>{ap.rows.map((r, i) => { const up = (k, v) => setAp({ ...ap, rows: ap.rows.map((x, j) => (j === i ? { ...x, [k]: v } : x)) })
            return (<tr key={i}>{ap.kind !== 'PARKING_COVER' && <td><input className="input" list="ac-size" value={r.variant} onChange={(e) => up('variant', e.target.value)} /></td>}
              <td><input className="input" value={r.color} onChange={(e) => up('color', e.target.value)} /></td>
              <td><input className="input" type="number" min="0" value={r.qty} onChange={(e) => up('qty', e.target.value)} /></td>
              <td><select className="input" value={r.branch_id} onChange={(e) => up('branch_id', e.target.value)}><option value="">Warehouse</option>{brOpts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></td>
              <td>{ap.rows.length > 1 && <button className="ak-no" onClick={() => setAp({ ...ap, rows: ap.rows.filter((_, j) => j !== i) })} title="Remove this row">✕</button>}</td></tr>) })}</tbody></table>
        <button type="button" className="sk-link" onClick={() => setAp({ ...ap, rows: [...ap.rows, { variant: '', color: '', qty: '', branch_id: ap.rows[ap.rows.length - 1]?.branch_id || '' }] })}>＋ Add another {ap.kind === 'PARKING_COVER' ? 'colour' : 'size / colour'}</button>
        <div style={{ marginTop: 12 }}><Field label="Details (specification / benefits)"><textarea className="input" rows={2} style={{ width: '100%', boxSizing: 'border-box' }} value={ap.details} onChange={(e) => setAp({ ...ap, details: e.target.value })} /></Field></div>
        {pmsg && <div style={{ marginTop: 10, padding: '8px 12px', borderRadius: 10, background: '#FEF2F2', color: '#991B1B', fontSize: 13 }}>{pmsg}</div>}
        <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
          <button className="btn btn-outline" style={{ flex: 1 }} onClick={() => setShowAdd(false)}>Cancel</button>
          <button className="btn btn-primary" style={{ flex: 1 }} disabled={busy || !ap.name.trim()} onClick={saveNew}>Save accessory</button></div>
        <div className="muted-note" style={{ marginTop: 8 }}>Quantity is optional. To add stock to an existing product later, use Allocate / Move or the Excel upload.</div>
      </div></div>)}

      {tab === 'upload' && manage && (<div className="card"><div className="card-pad" style={{ padding: 22 }}>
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

      {tab === 'move' && manage && (<div className="card"><div className="card-pad" style={{ padding: 22 }}>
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
