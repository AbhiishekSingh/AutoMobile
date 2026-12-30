// Shown after a branch login: who is working? Pick your name, enter your PIN.
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '../../lib/api'
import { useAuth } from '../../lib/auth'
import StockCard from '../stock/StockCard'

const CSS = `
.bp-page{min-height:100vh;background:linear-gradient(120deg,#e8eef8 0%,#f8fafc 50%,#f3efe6 100%);display:flex;justify-content:center;padding:36px 18px 60px;color:#0f172a}
.bp-in{width:100%;max-width:880px}
.bp-top{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:20px;flex-wrap:wrap}
.bp-top h2{margin:0;font-size:26px;font-weight:600;letter-spacing:-.02em}
.bp-top small{display:block;font-size:13px;color:#64748b;margin-top:3px}
.bp-btn{font-family:inherit;font-size:13px;font-weight:500;color:#334155;background:rgba(255,255,255,.75);border:1px solid rgba(203,213,225,.85);border-radius:99px;padding:8px 16px;cursor:pointer;white-space:nowrap}
.bp-btn:hover{background:#fff}
.bp-card{background:rgba(255,255,255,.66);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);border:1px solid rgba(255,255,255,.85);box-shadow:0 8px 28px rgba(15,23,42,.05);border-radius:22px;padding:18px 20px;margin-bottom:16px}
.bp-ch{display:flex;justify-content:space-between;align-items:baseline;gap:10px;flex-wrap:wrap;margin-bottom:14px}
.bp-ch b{font-size:15px;font-weight:600}.bp-ch span{font-size:11.5px;color:#64748b}
.bp-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}
.bp-tile{border-radius:18px;padding:14px 16px;min-height:104px;display:flex;flex-direction:column;justify-content:space-between;gap:8px}
.bp-tile .l{font-size:10.5px;font-weight:600;letter-spacing:.7px;text-transform:uppercase;opacity:.9}
.bp-tile .n{font-size:32px;font-weight:600;letter-spacing:-.02em;line-height:1}
.bp-tile .s{font-size:11.5px;opacity:.85;min-height:15px;margin-top:3px}
.bp-bar{height:8px;border-radius:99px;background:rgba(203,213,225,.7);margin-top:16px;overflow:hidden}.bp-bar i{display:block;height:100%;border-radius:99px;background:#2563EB}
.bp-ach{font-size:12px;color:#64748b;margin-top:6px}.bp-ach b{color:#0f172a}
.bp-chips{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px;padding-top:14px;border-top:1px solid rgba(203,213,225,.55)}
.bp-chip{font-size:12.5px;font-weight:500;padding:5px 13px;border-radius:99px}.bp-chip b{font-weight:700;margin-left:3px}
.bp-h{font-size:13px;font-weight:600;color:#475569;margin:6px 2px 10px}
.bp-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:14px}
.bp-p{font-family:inherit;background:rgba(255,255,255,.66);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);border:1px solid rgba(255,255,255,.85);box-shadow:0 8px 28px rgba(15,23,42,.05);border-radius:20px;padding:20px 12px 18px;text-align:center;transition:transform .15s,box-shadow .15s;color:#0f172a}
.bp-p:not(:disabled):hover{transform:translateY(-3px);box-shadow:0 14px 30px rgba(15,23,42,.09)}
.bp-av{width:56px;height:56px;border-radius:50%;margin:0 auto 10px;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:18px}
.bp-nm{font-weight:600;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bp-note{font-size:11.5px;color:#64748b;margin-top:3px}
.bp-pin{max-width:420px;margin:0 auto}
.bp-pin h3{margin:0 0 14px;font-size:18px;font-weight:600;text-align:center}
.bp-pin label{display:block;font-size:12px;font-weight:600;color:#475569;margin-bottom:6px}
.bp-pin input{width:100%;box-sizing:border-box;font-family:inherit;font-size:24px;letter-spacing:8px;text-align:center;padding:12px;border-radius:14px;border:1px solid rgba(203,213,225,.9);background:rgba(255,255,255,.85);outline:none}
.bp-pin input:focus{border-color:#2563EB;box-shadow:0 0 0 3px rgba(37,99,235,.12)}
.bp-err{background:#FEE2E2;color:#991B1B;border-radius:12px;padding:9px 12px;font-size:13px;margin:12px 0 0}
.bp-act{display:flex;gap:10px;margin-top:16px}
.bp-act button{font-family:inherit;font-size:14px;font-weight:600;border-radius:99px;padding:11px 0;cursor:pointer}
.bp-back{flex:1;background:rgba(255,255,255,.8);border:1px solid rgba(203,213,225,.9);color:#334155}
.bp-go{flex:2;background:#020617;border:1px solid #020617;color:#fff}.bp-go:disabled{opacity:.45;cursor:not-allowed}
.bp-msg{font-size:13px;color:#64748b;padding:6px 2px}
.bp-hint{background:#FEF3C7;color:#78350F;border-radius:14px;padding:10px 14px;font-size:13px}
@media(max-width:520px){.bp-page{padding:22px 12px 40px}.bp-tile .n{font-size:28px}}
.bp-card+.bp-card{margin-top:16px}
.bp-pk{display:flex;align-items:center;gap:10px;flex-wrap:wrap;background:rgba(255,255,255,.66);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);border:1px solid rgba(255,255,255,.85);box-shadow:0 8px 28px rgba(15,23,42,.05);border-radius:20px;padding:10px 14px;margin-bottom:14px}
.bp-pk .l{font-size:13px;font-weight:600;color:#0f172a;margin-right:4px;white-space:nowrap}
.bp-pc{font-family:inherit;display:inline-flex;align-items:center;gap:9px;border:1px solid rgba(203,213,225,.9);background:#fff;border-radius:99px;padding:5px 16px 5px 5px;cursor:pointer;font-size:13px;font-weight:500;color:#0f172a}
.bp-pc:not(:disabled):hover{border-color:#2563EB;box-shadow:0 0 0 3px rgba(37,99,235,.1)}.bp-pc:disabled{opacity:.5;cursor:not-allowed}
.bp-pc .bp-av{width:30px;height:30px;margin:0;font-size:11px}.bp-pc small{font-size:10.5px;color:#64748b;margin-left:2px}
.bp-tag{font-size:10px;font-weight:700;padding:2px 9px;border-radius:99px;margin-left:8px;background:#DCFCE7;color:#166534;vertical-align:middle}.bp-tag.live{background:#DBEAFE;color:#1E40AF}
.bp-flt{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.bp-mon{display:inline-flex;align-items:center;gap:2px;border:1px solid rgba(203,213,225,.9);background:#fff;border-radius:99px;padding:2px;font-size:12.5px;font-weight:600}
.bp-mon button{font-family:inherit;border:0;background:transparent;cursor:pointer;width:26px;height:26px;border-radius:50%;font-size:15px;color:#334155}.bp-mon button:hover:not(:disabled){background:#eef2f7}.bp-mon button:disabled{opacity:.3;cursor:default}.bp-mon span{padding:0 8px;white-space:nowrap}
.bp-sel,.bp-dt{font-family:inherit;font-size:12px;border:1px solid rgba(203,213,225,.9);background:#fff;border-radius:99px;padding:6px 12px;color:#334155}.bp-dt{border-radius:10px;padding:5px 8px}
.bp-stk{margin-top:16px}
.ol-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(116px,1fr));gap:12px}
.ol-tile{border-radius:18px;padding:12px 14px;min-height:84px;display:flex;flex-direction:column;justify-content:space-between}
.ol-tile .l{font-size:10.5px;font-weight:600;letter-spacing:.7px;text-transform:uppercase;opacity:.9}.ol-tile .n{font-size:28px;font-weight:600;letter-spacing:-.02em;line-height:1}.ol-tile .s{font-size:11px;opacity:.85;margin-top:2px}
.ol-tile.od{background:rgba(255,255,255,.7);border:1.5px solid #FDA4AF;color:#9F1239}
.bp-seg{display:inline-flex;background:rgba(255,255,255,.75);border:1px solid rgba(203,213,225,.85);border-radius:99px;padding:3px}
.bp-seg button{font-family:inherit;font-size:12.5px;font-weight:600;padding:6px 14px;border-radius:99px;color:#475569;white-space:nowrap;border:0;background:transparent;cursor:pointer}.bp-seg .on{background:#020617;color:#fff}
.lb-row{display:grid;grid-template-columns:30px minmax(0,1.3fr) minmax(0,1fr) minmax(0,1fr);gap:14px;align-items:center;padding:11px 4px;border-top:1px solid rgba(203,213,225,.55)}
.lb-head{font-size:11px;font-weight:600;letter-spacing:.6px;text-transform:uppercase;color:#64748b;border-top:0;padding-top:0}
.lb-rk{width:26px;height:26px;border-radius:50%;display:grid;place-items:center;font-weight:700;font-size:12px;background:#eef2f7;color:#475569}.lb-rk.g1{background:#FDE68A;color:#78350F}.lb-rk.g2{background:#E5E7EB;color:#374151}.lb-rk.g3{background:#FED7AA;color:#7C2D12}
.lb-who{display:flex;align-items:center;gap:10px;min-width:0}.lb-av{width:34px;height:34px;min-width:34px;border-radius:50%;display:grid;place-items:center;font-weight:700;font-size:12px}.lb-nm{font-weight:600;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lb-st .t{display:flex;justify-content:space-between;font-size:12px;color:#64748b;margin-bottom:4px}.lb-st .t b{color:#0f172a}.lb-st .b{height:7px;border-radius:99px;background:rgba(203,213,225,.7);overflow:hidden}.lb-st .b i{display:block;height:100%;border-radius:99px}
.lb-st .hd{display:none}
@media(max-width:620px){.lb-head{display:none}.lb-row{grid-template-columns:30px minmax(0,1fr) minmax(0,1fr);gap:8px 12px;padding:12px 4px}.lb-who{grid-column:2 / 4}.lb-st{grid-column:2 / 3}.lb-st+.lb-st{grid-column:3 / 4}.lb-st .hd{display:block}.lb-rk{align-self:start;margin-top:4px}}
@media(max-width:520px){.ol-tiles{grid-template-columns:repeat(2,minmax(0,1fr))}.ol-tile.span{grid-column:span 2}.bp-ch .bp-seg{width:100%;justify-content:center}.bp-seg button{flex:1}}
`
const AV = [['#DBEAFE', '#1E3A8A'], ['#D1FAE5', '#065F46'], ['#EDE9FE', '#4C1D95'], ['#FEF3C7', '#78350F'], ['#FFE4E6', '#9F1239'], ['#CCFBF1', '#0F766E']]

const pad = (n) => String(n).padStart(2, '0')
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const monthStart = (shift) => { const d = new Date(); return iso(new Date(d.getFullYear(), d.getMonth() + shift, 1)) }
const monthLabel = (isoDate) => new Date(isoDate + 'T00:00:00').toLocaleString('en-IN', { month: 'long', year: 'numeric' })
const MORE = [['', 'More…'], ['3m', 'Last 3 months'], ['fy', 'This financial year']]

export default function BranchPickerPage() {
  const { user, selectPba, logout } = useAuth()
  const nav = useNavigate()
  const [d, setD] = useState(null)
  const [pick, setPick] = useState(null)
  const [pin, setPin] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [sm, setSm] = useState(null)
  const [lb, setLb] = useState(null)
  const [by, setBy] = useState('sales')          // what the leaderboard is ranked by: sales or test drives
  const [f, setF] = useState({ period: 'month', on: monthStart(0), from: '', to: '' })   // the period filter: day / week / month (any month) / custom range
  const fq = f.period === 'custom' ? { period: 'custom', date_from: f.from, date_to: f.to } : { period: f.period, on: f.on }
  const fkey = JSON.stringify(fq)
  const ready = f.period !== 'custom' || (f.from && f.to && f.to >= f.from)

  useEffect(() => { if (!ready) return; api.get('/branch/summary', { params: fq }).then((r) => setSm(r.data)).catch(() => setSm(false)) }, [fkey])
  useEffect(() => { if (!ready) return; api.get('/branch/leaderboard', { params: fq }).then((r) => setLb(r.data)).catch(() => setLb(false)) }, [fkey])
  useEffect(() => { api.get('/branch/profiles').then((r) => setD(r.data)).catch(() => setD(false)) }, [])

  async function go(e) {
    e.preventDefault(); setErr(''); setBusy(true)
    try { await selectPba(pick.user_id, pin); nav('/dashboard', { replace: true }) }
    catch (ex) { setErr(ex.response?.data?.detail || 'Could not sign in.'); setPin('') }
    finally { setBusy(false) }
  }

  const tiles = sm && sm.has_data ? [
    ['Leads', sm.leads, '', '#DBEAFE', '#1E3A8A'],
    ['Bookings', sm.bookings, sm.target ? `of ${sm.target} target` : (sm.bookings_growth == null ? '' : `${sm.bookings_growth >= 0 ? '▲' : '▼'} ${Math.abs(sm.bookings_growth)}% vs ${sm.previous_label}`), '#D1FAE5', '#065F46'],
    ['Invoiced', sm.invoiced, '', '#EDE9FE', '#4C1D95'],
    ['Delivered', sm.delivered, '', '#FEF3C7', '#78350F'],
  ] : []
  const chips = sm && sm.has_data ? [['Invoice pending', sm.invoice_pending, '#FEF3C7', '#78350F'], ['Insurance pending', sm.ins_pending, '#CCFBF1', '#0F766E'],
    ['RTO pending', sm.rto_pending, '#E0F2FE', '#0369A1'], ['Delivery pending', sm.delivery_pending, '#FFE4E6', '#9F1239']] : []

  const ol = sm && sm.has_data && sm.open_leads ? sm.open_leads : null
  const ranked = lb && lb.rows ? [...lb.rows].sort((a, b) => by === 'sales'
    ? (b.sales - a.sales) || (b.td_done - a.td_done) || a.name.localeCompare(b.name)
    : (b.td_done - a.td_done) || (b.sales - a.sales) || a.name.localeCompare(b.name)) : []
  const pct = (v, t) => (t ? Math.min(100, Math.round((v * 100) / t)) : 0)
  const topSales = Math.max(1, ...ranked.map((r) => r.sales))

  return (
    <div className="bp-page">
      <style>{CSS}</style>
      <div className="bp-in">
        <div className="bp-top">
          <div><h2>Who is working?</h2><small>{d?.branch || user?.full_name}</small></div>
          <button type="button" className="bp-btn" onClick={logout}>Sign out of branch</button>
        </div>
        {d === null && <div className="bp-msg">Loading…</div>}
        {d === false && <div className="bp-hint">Could not load the names.</div>}
        {d && d.pbas.length === 0 && <div className="bp-hint">No PBA has been added to this branch yet. Ask Admin to add PBAs.</div>}
        {!pick && d && d.pbas.length > 0 && (
          <div className="bp-pk">
            <span className="l">Select your name</span>
            {d.pbas.map((p, i) => { const ok = p.has_pin && !p.locked, c = AV[i % AV.length]; return (
              <button key={p.user_id} type="button" className="bp-pc" disabled={!ok} title={!p.has_pin ? 'No PIN set' : p.locked ? 'Locked for a few minutes' : ''}
                onClick={() => { setPick(p); setPin(''); setErr('') }}>
                <span className="bp-av" style={{ background: c[0], color: c[1] }}>{p.full_name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase()}</span>
                {p.full_name}{!p.has_pin && <small>No PIN</small>}{p.locked && <small>Locked</small>}
              </button>) })}
          </div>)}
        {sm && sm.has_data && !pick && (
          <div className="bp-card">
            <div className="bp-ch"><b>{d?.branch || 'This branch'} · {sm.label}<span className="bp-tag">follows filter</span></b>
              <div className="bp-flt">
                <div className="bp-seg">
                  {[['day', 'Today'], ['week', 'This week'], ['m0', 'This month'], ['m1', 'Last month'], ['custom', 'Custom']].map(([k, l]) => {
                    const on = k === 'm0' ? f.period === 'month' && f.on === monthStart(0) : k === 'm1' ? f.period === 'month' && f.on === monthStart(-1) : f.period === k
                    return (<button key={k} type="button" className={on ? 'on' : ''}
                      onClick={() => setF(k === 'm0' ? { ...f, period: 'month', on: monthStart(0) } : k === 'm1' ? { ...f, period: 'month', on: monthStart(-1) }
                        : k === 'custom' ? { ...f, period: 'custom', from: f.from || monthStart(0), to: f.to || iso(new Date()) } : { ...f, period: k })}>{l}</button>) })}
                </div>
                {f.period === 'month' && (
                  <div className="bp-mon">
                    <button type="button" aria-label="Previous month" onClick={() => setF({ ...f, on: iso(new Date(new Date(f.on + 'T00:00:00').getFullYear(), new Date(f.on + 'T00:00:00').getMonth() - 1, 1)) })}>‹</button>
                    <span>{monthLabel(f.on)}</span>
                    <button type="button" aria-label="Next month" disabled={f.on >= monthStart(0)} onClick={() => setF({ ...f, on: iso(new Date(new Date(f.on + 'T00:00:00').getFullYear(), new Date(f.on + 'T00:00:00').getMonth() + 1, 1)) })}>›</button>
                  </div>)}
                {f.period === 'custom' && (<>
                  <input type="date" className="bp-dt" value={f.from} max={iso(new Date())} onChange={(e) => setF({ ...f, from: e.target.value })} />
                  <span style={{ fontSize: 12, color: '#64748b' }}>to</span>
                  <input type="date" className="bp-dt" value={f.to} max={iso(new Date())} onChange={(e) => setF({ ...f, to: e.target.value })} /></>)}
                <select className="bp-sel" value="" onChange={(e) => {
                  const t = new Date(), v = e.target.value
                  if (v === '3m') setF({ ...f, period: 'custom', from: iso(new Date(t.getFullYear(), t.getMonth() - 2, 1)), to: iso(t) })
                  if (v === 'fy') { const y = t.getMonth() >= 3 ? t.getFullYear() : t.getFullYear() - 1; setF({ ...f, period: 'custom', from: `${y}-04-01`, to: iso(t) }) } }}>
                  {MORE.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              </div>
            </div>
            <div className="bp-tiles">
              {tiles.map(([l, v, sub, bg, fg]) => (
                <div key={l} className="bp-tile" style={{ background: bg, color: fg }}>
                  <div className="l">{l}</div>
                  <div><div className="n">{v}</div><div className="s">{sub || ' '}</div></div>
                </div>))}
            </div>
            {sm.target ? <><div className="bp-bar"><i style={{ width: `${Math.min(100, sm.achievement_pct || 0)}%` }} /></div>
              <div className="bp-ach">Target achieved: <b>{sm.achievement_pct ?? 0}%</b></div></> : null}
            <div className="bp-chips">
              {chips.map(([l, v, bg, fg]) => (
                <span key={l} className="bp-chip" style={{ background: bg, color: fg }}>{l}:<b>{v}</b></span>))}
            </div>
          </div>)}
        {!pick && <div className="bp-stk"><StockCard params={{}} size={5} /></div>}
        {ol && !pick && (
          <div className="bp-card">
            <div className="bp-ch"><b>Open leads<span className="bp-tag live">right now</span></b><span>this showroom</span></div>
            <div className="ol-tiles">
              {[['Open leads', ol.total, 'all active', '#DBEAFE', '#1E3A8A'], ['Hot', ol.hot, 'likely to buy soon', '#FFE4E6', '#9F1239'],
                ['Warm', ol.warm, 'following up', '#FEF3C7', '#78350F'], ['Cold', ol.cold, 'low interest', '#E0F2FE', '#0369A1']].map(([l, v, sub, bg, fg]) => (
                <div key={l} className="ol-tile" style={{ background: bg, color: fg }}><div className="l">{l}</div><div><div className="n">{v}</div><div className="s">{sub}</div></div></div>))}
              <div className="ol-tile od span"><div className="l">Follow-ups overdue</div><div><div className="n">{ol.overdue}</div><div className="s">call due, not done</div></div></div>
            </div>
          </div>)}
        {!pick && lb && ranked.length > 0 && (
          <div className="bp-card" style={{ marginTop: 18 }}>
            <div className="bp-ch"><b>PBA leaderboard<span className="bp-tag">follows filter</span></b>
              <div className="bp-seg"><button type="button" className={by === 'sales' ? 'on' : ''} onClick={() => setBy('sales')}>Sales</button>
                <button type="button" className={by === 'td' ? 'on' : ''} onClick={() => setBy('td')}>Test drives</button></div></div>
            <div className="bp-ch" style={{ margin: '-6px 0 8px' }}><span>{d?.branch || ''} · {lb.label} · ranked by {by === 'sales' ? 'sales (bikes delivered)' : 'test drives completed'}</span></div>
            <div className="lb-row lb-head"><div /><div>PBA</div><div>Sales (delivered{ranked.some((r) => r.target) ? ' / target' : ''})</div><div>Test drives (done / due)</div></div>
            {ranked.map((r, i) => { const c = AV[i % AV.length]; return (
              <div key={r.user_id} className="lb-row">
                <div className={'lb-rk' + (i < 3 ? ' g' + (i + 1) : '')}>{i + 1}</div>
                <div className="lb-who"><div className="lb-av" style={{ background: c[0], color: c[1] }}>{r.name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase()}</div><div className="lb-nm" title={r.name}>{r.name}</div></div>
                <div className="lb-st"><div className="t"><span className="hd">Sales</span><span /><span><b>{r.sales}</b>{r.target ? ` / ${r.target}` : ''}</span></div>
                  <div className="b"><i style={{ width: `${r.target ? pct(r.sales, r.target) : pct(r.sales, topSales)}%`, background: '#7C3AED' }} /></div></div>
                <div className="lb-st"><div className="t"><span className="hd">Test drives</span><span /><span><b>{r.td_done}</b> / {r.td_due}</span></div>
                  <div className="b"><i style={{ width: `${pct(r.td_done, r.td_due)}%`, background: '#059669' }} /></div></div>
              </div>) })}
          </div>)}
        {pick && (
          <form className="bp-card bp-pin" onSubmit={go}>
            <h3>{pick.full_name}</h3>
            <label>Enter your PIN</label>
            <input type="password" inputMode="numeric" autoComplete="off" autoFocus maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} />
            {err && <div className="bp-err">{err}</div>}
            <div className="bp-act">
              <button type="button" className="bp-back" onClick={() => { setPick(null); setErr('') }}>Back</button>
              <button className="bp-go" disabled={busy || pin.length < 4}>Continue</button>
            </div>
          </form>)}
      </div>
    </div>
  )
}
