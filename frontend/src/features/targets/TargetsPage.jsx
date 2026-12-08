// Monthly booking targets per PBA and bike model. Owner/GM/Admin set them; PBA/CRE view.
// Cards follow the same look as the other report pages (soft tiles, round icon circles, clean rows).
import { Fragment, useEffect, useMemo, useState } from 'react'
import Layout from '../../components/Layout'
import { Loading } from '../../components/ui'
import api from '../../lib/api'

const istNow = () => new Date(Date.now() + 330 * 60 * 1000)
const thisMonth = () => istNow().toISOString().slice(0, 7)
const initials = (n) => (n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('')
const pctColor = (p) => (p == null ? '#94a3b8' : p >= 100 ? '#16a34a' : p >= 60 ? '#2563eb' : p >= 30 ? '#f59e0b' : '#ef4444')

const CSS = `
.tg{--line:#e6ebf4;--ink:#1e293b;--mut:#64748b}
.tg-bar{display:flex;flex-wrap:wrap;align-items:center;gap:12px;margin-bottom:16px}
.tg-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px;margin-bottom:8px}
.tg-tile{border-radius:14px;padding:16px 18px;display:flex;gap:14px;align-items:center;min-width:0}
.tg-tile .ic{width:46px;height:46px;border-radius:50%;background:rgba(255,255,255,.7);display:flex;align-items:center;justify-content:center;font-size:20px;flex-shrink:0}
.tg-tile .l{font-size:12px;font-weight:600;letter-spacing:.02em;text-transform:uppercase;opacity:.9}
.tg-tile .n{font-size:28px;font-weight:700;line-height:1.15;margin-top:2px}
.tg-tile .s{font-size:12px;opacity:.85;margin-top:2px}
.tg-prog{height:6px;border-radius:6px;background:rgba(255,255,255,.65);overflow:hidden;margin-top:8px}.tg-prog i{display:block;height:100%;border-radius:6px;background:currentColor}
.tg-card{background:#fff;border:1px solid var(--line);border-radius:14px;margin-bottom:16px;overflow:hidden}
.tg-ch{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;padding:14px 18px;border-bottom:1px solid var(--line)}
.tg-h{font-size:15px;font-weight:700;color:var(--ink);letter-spacing:.02em;text-transform:uppercase}.tg-hs{font-size:12.5px;color:var(--mut)}
.tg-row{display:grid;grid-template-columns:minmax(150px,1.1fr) minmax(160px,2fr) 70px 90px 70px auto;gap:14px;align-items:center;padding:14px 18px;border-bottom:1px solid #eef1f7}
.tg-row:last-child{border-bottom:0}
.tg-who{display:flex;gap:12px;align-items:center;min-width:0}
.tg-av{width:42px;height:42px;border-radius:50%;background:#dbeafe;color:#1d4ed8;font-weight:700;font-size:14px;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.tg-nm{font-weight:700;color:var(--ink);font-size:14.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.tg-br{font-size:12px;color:var(--mut)}
.tg-track{height:8px;border-radius:8px;background:#e8edf5;overflow:hidden}.tg-track i{display:block;height:100%;border-radius:8px}
.tg-cap{font-size:12px;color:var(--mut);margin-top:5px}
.tg-num{text-align:right}.tg-num small{display:block;font-size:11px;color:var(--mut);font-weight:500}.tg-num b{font-size:17px;color:var(--ink)}
.tg-btn{border:1px solid var(--line);background:#fff;border-radius:10px;padding:8px 14px;font-size:13px;font-weight:600;color:var(--ink);cursor:pointer;font-family:inherit;white-space:nowrap}
.tg-btn:hover{background:#f8fafc}.tg-btn.pri{background:#2563eb;border-color:#2563eb;color:#fff}.tg-btn:disabled{opacity:.5;cursor:default}
.tg-chips{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:8px;padding-top:2px}
.tg-chip{border-radius:8px;padding:5px 10px;font-size:12px;background:#f3f6fb;color:var(--ink)}.tg-chip b{font-weight:700}
.tg-mgrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:14px;padding:16px 18px}
.tg-m{border:1px solid var(--line);border-radius:12px;padding:14px 16px;min-width:0}
.tg-m .t{display:flex;justify-content:space-between;align-items:baseline;gap:8px}.tg-m .t b{font-size:15px;color:var(--ink)}.tg-m .t span{font-weight:700}
.tg-m .by{margin-top:10px;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:5px 10px;font-size:12.5px;color:var(--mut)}
.tg-m .by b{color:var(--ink);text-align:right;white-space:nowrap}.tg-m .by span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tg-tw{overflow-x:auto}
.tg-t{width:100%;border-collapse:collapse;font-size:13.5px}
.tg-t th{text-align:center;font-weight:600;color:#475569;padding:10px 12px;background:#fbfcfe;border-bottom:1px solid var(--line);font-size:12.5px}
.tg-t th:first-child,.tg-t td:first-child{text-align:left;position:sticky;left:0;background:#fff;font-weight:600;color:var(--ink)}
.tg-t th:first-child{background:#fbfcfe}
.tg-t td{padding:10px 12px;border-bottom:1px solid #eef1f7;text-align:center;color:var(--ink)}
.tg-t td .a{font-weight:700}.tg-t td .tt{color:var(--mut)}
.tg-t tr.tot td{font-weight:700;background:#fbfcfe}
.tg-empty{padding:26px;text-align:center;color:#94a3b8;font-size:13.5px}
.tg-ov{position:fixed;inset:0;background:rgba(15,23,42,.45);z-index:200;display:flex;align-items:center;justify-content:center;padding:16px}
.tg-dlg{background:#fff;border-radius:16px;width:min(520px,100%);max-height:90vh;display:flex;flex-direction:column;box-shadow:0 24px 60px rgba(15,23,42,.25)}
.tg-dh{padding:16px 20px;border-bottom:1px solid var(--line)}.tg-dh b{font-size:16px;color:var(--ink)}
.tg-db{padding:14px 20px;overflow-y:auto;display:grid;grid-template-columns:minmax(0,1fr) 90px;gap:10px 14px;align-items:center}
.tg-db label{font-size:13.5px;color:var(--ink)}.tg-db small{display:block;color:var(--mut);font-size:11.5px}
.tg-db input{width:100%;border:1px solid var(--line);border-radius:8px;padding:7px 9px;font-size:14px;font-family:inherit;text-align:right}
.tg-df{padding:14px 20px;border-top:1px solid var(--line);display:flex;justify-content:space-between;align-items:center;gap:10px}
@media(max-width:900px){.tg-row{grid-template-columns:1fr 1fr}.tg-row .tg-bw{grid-column:1/-1}}
`

export default function TargetsPage() {
  const [month, setMonth] = useState(thisMonth())
  const [d, setD] = useState(null)
  const [open, setOpen] = useState(null)       // PBA whose per-model chips are expanded
  const [dlg, setDlg] = useState(null)         // { pba, vals }
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const [q, setQ] = useState('')              // search PBAs
  const [shown, setShown] = useState(10)      // PBAs shown in the list
  const [mdlg, setMdlg] = useState(null)      // model whose full PBA list is open
  const [mq, setMq] = useState('')

  const load = () => { setD(null); api.get('/targets', { params: { month } }).then((r) => setD(r.data)).catch(() => setD(false)) }
  useEffect(() => { load() }, [month])

  const calc = useMemo(() => {
    if (!d) return null
    const pbas = d.pbas || [], models = d.models || []
    const totT = pbas.reduce((a, p) => a + p.target, 0), totA = pbas.reduce((a, p) => a + p.achieved, 0)
    const byModel = models.map((m) => {
      const per = pbas.map((p) => ({ id: p.user_id, name: p.name, t: p.cells[m.id]?.target || 0, a: p.cells[m.id]?.achieved || 0 }))
      const t = per.reduce((x, c) => x + c.t, 0), a = per.reduce((x, c) => x + c.a, 0)
      return { ...m, per, t, a, pct: t ? Math.round(a * 100 / t) : null }
    })
    return { totT, totA, byModel }
  }, [d])

  if (d === null) return <Layout title="Targets"><Loading /></Layout>
  if (d === false) return <Layout title="Targets"><div className="hint">Could not load targets.</div></Layout>

  const now = istNow(), cur = thisMonth()
  const [yy, mm] = month.split('-').map(Number)
  const dim = new Date(Date.UTC(yy, mm, 0)).getUTCDate()
  const isCur = month === cur, past = month < cur
  const day = isCur ? now.getUTCDate() : past ? dim : 0
  const daysLeft = isCur ? dim - day : past ? 0 : dim
  const expected = Math.round(day * 100 / dim)
  const { totT, totA, byModel } = calc
  const ach = totT ? Math.round(totA * 100 / totT) : null
  const canEdit = d.can_edit && !past
  const listPbas = d.pbas.filter((p) => !q.trim() || p.name.toLowerCase().includes(q.trim().toLowerCase()))
  const monthLabel = new Date(Date.UTC(yy, mm - 1, 1)).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })

  function openDlg(p) {
    const vals = {}; d.models.forEach((m) => { vals[m.id] = String(p.cells[m.id]?.target ?? 0) })
    setMsg(null); setDlg({ pba: p, vals })
  }
  async function save() {
    setBusy(true); setMsg(null)
    try {
      const cells = d.models.map((m) => ({ user_id: dlg.pba.user_id, model_id: m.id, qty: Math.max(0, parseInt(dlg.vals[m.id] || '0', 10) || 0) }))
      await api.put('/targets', { month, cells })
      setDlg(null); load()
    } catch (e) { setMsg(e.response?.data?.detail || 'Could not save.') } finally { setBusy(false) }
  }

  return (
    <Layout title="Targets" sub="Booking target vs achievement, by PBA and model">
      <style>{CSS}</style>
      <div className="tg">
        <div className="tg-bar">
          <input className="input" type="month" style={{ maxWidth: 180 }} value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
          {d.can_edit && past && <span className="muted-note">Past months can't be changed.</span>}
        </div>

        <div className="tg-tiles">
          <div className="tg-tile" style={{ background: '#DBEAFE', color: '#1E3A8A' }}>
            <span className="ic">🎯</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="l">Achieved {isCur ? 'this month' : monthLabel}</div>
              <div className="n">{totA} <span style={{ fontSize: 14, fontWeight: 500 }}>of {totT} target</span></div>
              <div className="tg-prog"><i style={{ width: Math.min(100, ach || 0) + '%' }} /></div>
              <div className="s">{totT ? `${ach}% achieved` : 'No targets set yet'}</div>
            </div>
          </div>
          <div className="tg-tile" style={{ background: '#D1FAE5', color: '#065F46' }}>
            <span className="ic">📈</span>
            <div><div className="l">Achievement</div><div className="n">{ach == null ? '—' : ach + '%'}</div>
              <div className="s">Expected by today: {expected}%</div></div>
          </div>
          <div className="tg-tile" style={{ background: '#EDE9FE', color: '#4C1D95' }}>
            <span className="ic">📅</span>
            <div><div className="l">Days left</div><div className="n">{daysLeft}</div>
              <div className="s">{totT && daysLeft ? `~${Math.ceil(Math.max(0, totT - totA) / daysLeft)} bookings a day to hit target` : 'Set targets to see the daily pace'}</div></div>
          </div>
          <div className="tg-tile" style={{ background: '#FEF3C7', color: '#78350F' }}>
            <span className="ic">🏍️</span>
            <div><div className="l">Still to book</div><div className="n">{Math.max(0, totT - totA)}</div>
              <div className="s">{d.pbas.length} PBA{d.pbas.length === 1 ? '' : 's'}</div></div>
          </div>
        </div>
        <div className="muted-note" style={{ margin: '4px 0 16px' }}>Achieved = bookings made in the month (cancelled bookings not counted).</div>

        {/* ---------------- by PBA ---------------- */}
        <div className="tg-card">
          <div className="tg-ch"><div className="tg-h">By PBA</div>
            <div className="tg-hs">{canEdit ? 'Click “Set targets” to enter numbers per model · click a row to see models' : 'Click a row to see the models'}</div></div>
          {d.pbas.length > 8 && (
            <div style={{ padding: '10px 18px', borderBottom: '1px solid #e6ebf4' }}>
              <input className="input" placeholder="Search PBA…" value={q} onChange={(e) => { setQ(e.target.value); setShown(10) }} style={{ maxWidth: 280 }} />
            </div>)}
          {d.pbas.length === 0 && <div className="tg-empty">No PBAs to show.</div>}
          {d.pbas.length > 0 && listPbas.length === 0 && <div className="tg-empty">No PBA matches “{q}”.</div>}
          {listPbas.slice(0, shown).map((p) => (
            <div key={p.user_id} className="tg-row" style={{ cursor: 'pointer' }} onClick={() => setOpen(open === p.user_id ? null : p.user_id)}>
              <div className="tg-who"><span className="tg-av">{initials(p.name)}</span>
                <div style={{ minWidth: 0 }}><div className="tg-nm">{p.name}</div><div className="tg-br">{p.branch_name || p.branch || ''}</div></div></div>
              <div className="tg-bw"><div className="tg-track"><i style={{ width: Math.min(100, p.pct || 0) + '%', background: pctColor(p.pct) }} /></div>
                <div className="tg-cap">{p.achieved} booked of {p.target}</div></div>
              <div className="tg-num"><small>Target</small><b>{p.target}</b></div>
              <div className="tg-num"><small>Achieved</small><b style={{ color: pctColor(p.pct) }}>{p.pct == null ? '—' : p.pct + '%'}</b></div>
              <div className="tg-num"><small>Booked</small><b>{p.achieved}</b></div>
              <div>{canEdit && <button type="button" className="tg-btn" onClick={(e) => { e.stopPropagation(); openDlg(p) }}>Set targets</button>}</div>
              {open === p.user_id && (
                <div className="tg-chips">{d.models.map((m) => { const c = p.cells[m.id] || { target: 0, achieved: 0 }
                  return <span key={m.id} className="tg-chip">{m.name}: <b>{c.achieved}</b> / {c.target}</span> })}</div>)}
            </div>))}
          {listPbas.length > shown && (
            <div style={{ padding: 12, textAlign: 'center' }}>
              <button type="button" className="tg-btn" onClick={() => setShown(shown + 10)}>Show more ({listPbas.length - shown} more)</button>
            </div>)}
        </div>

        {/* ---------------- by model ---------------- */}
        <div className="tg-card">
          <div className="tg-ch"><div className="tg-h">By model</div><div className="tg-hs">Target is the total of every PBA's target for that model</div></div>
          {byModel.filter((m) => m.t || m.a).length === 0 ? <div className="tg-empty">No targets or bookings for any model yet.</div> : (
            <div className="tg-mgrid">
              {byModel.filter((m) => m.t || m.a).map((m) => (
                <div key={m.id} className="tg-m">
                  <div className="t"><b>{m.name}</b><span style={{ color: pctColor(m.pct) }}>{m.pct == null ? '—' : m.pct + '%'}</span></div>
                  <div className="tg-track" style={{ marginTop: 8 }}><i style={{ width: Math.min(100, m.pct || 0) + '%', background: pctColor(m.pct) }} /></div>
                  <div className="tg-cap">{m.a} booked of {m.t}</div>
                  {(() => {
                    const act = m.per.filter((c) => c.t || c.a).sort((x, y) => y.a - x.a || y.t - x.t)
                    return (<>
                      <div className="by">{act.slice(0, 3).map((c) => (<Fragment key={c.id}><span title={c.name}>{c.name}</span><b>{c.a} / {c.t}</b></Fragment>))}</div>
                      {act.length > 3 && <button type="button" className="tg-btn" style={{ marginTop: 10, padding: '5px 10px', fontSize: 12 }} onClick={() => { setMq(''); setMdlg({ m, act }) }}>View all {act.length} PBAs</button>}
                    </>)
                  })()}
                </div>))}
            </div>)}
        </div>

      </div>

      {mdlg && (
        <div className="tg-ov" onMouseDown={(e) => { if (e.target === e.currentTarget) setMdlg(null) }}>
          <div className="tg-dlg">
            <div className="tg-dh"><b>{mdlg.m.name} — by PBA</b><div className="tg-hs">{monthLabel} · booked / target, highest first</div></div>
            <div style={{ padding: '12px 20px 0' }}>
              <input className="input" placeholder="Search PBA…" value={mq} onChange={(e) => setMq(e.target.value)} style={{ width: '100%' }} />
            </div>
            <div style={{ padding: '10px 20px', overflowY: 'auto' }}>
              {mdlg.act.filter((c) => !mq.trim() || c.name.toLowerCase().includes(mq.trim().toLowerCase())).map((c) => (
                <div key={c.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '8px 0', borderBottom: '1px solid #eef1f7', fontSize: 13.5 }}>
                  <span>{c.name}</span><b>{c.a} / {c.t}</b></div>))}
            </div>
            <div className="tg-df"><span className="tg-hs">{mdlg.act.length} PBAs · total {mdlg.m.a} / {mdlg.m.t}</span>
              <button type="button" className="tg-btn" onClick={() => setMdlg(null)}>Close</button></div>
          </div>
        </div>)}

      {dlg && (
        <div className="tg-ov" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) setDlg(null) }}>
          <div className="tg-dlg">
            <div className="tg-dh"><b>Set targets — {dlg.pba.name}</b><div className="tg-hs">{monthLabel} · bikes to book per model</div></div>
            <div className="tg-db">
              {d.models.map((m) => (
                <Fragment key={m.id}>
                  <label htmlFor={'tg' + m.id}>{m.name}<small>booked so far: {dlg.pba.cells[m.id]?.achieved || 0}</small></label>
                  <input id={'tg' + m.id} type="number" min="0" value={dlg.vals[m.id]} onChange={(e) => setDlg({ ...dlg, vals: { ...dlg.vals, [m.id]: e.target.value } })} />
                </Fragment>))}
            </div>
            <div className="tg-df">
              <span style={{ fontSize: 12.5, color: msg ? '#b91c1c' : '#64748b' }}>{msg || `Total: ${Object.values(dlg.vals).reduce((a, v) => a + (parseInt(v || '0', 10) || 0), 0)}`}</span>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="tg-btn" disabled={busy} onClick={() => setDlg(null)}>Cancel</button>
                <button type="button" className="tg-btn pri" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save targets'}</button>
              </div>
            </div>
          </div>
        </div>)}
    </Layout>
  )
}
