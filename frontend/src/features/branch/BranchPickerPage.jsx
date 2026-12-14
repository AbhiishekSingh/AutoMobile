// Shown after a branch login: who is working? Pick your name, enter your PIN.
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '../../lib/api'
import { useAuth } from '../../lib/auth'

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
`
const AV = [['#DBEAFE', '#1E3A8A'], ['#D1FAE5', '#065F46'], ['#EDE9FE', '#4C1D95'], ['#FEF3C7', '#78350F'], ['#FFE4E6', '#9F1239'], ['#CCFBF1', '#0F766E']]

export default function BranchPickerPage() {
  const { user, selectPba, logout } = useAuth()
  const nav = useNavigate()
  const [d, setD] = useState(null)
  const [pick, setPick] = useState(null)
  const [pin, setPin] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [sm, setSm] = useState(null)

  useEffect(() => { api.get('/branch/summary').then((r) => setSm(r.data)).catch(() => setSm(false)) }, [])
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

  return (
    <div className="bp-page">
      <style>{CSS}</style>
      <div className="bp-in">
        <div className="bp-top">
          <div><h2>Who is working?</h2><small>{d?.branch || user?.full_name}</small></div>
          <button type="button" className="bp-btn" onClick={logout}>Sign out of branch</button>
        </div>
        {sm && sm.has_data && !pick && (
          <div className="bp-card">
            <div className="bp-ch"><b>{d?.branch || 'This branch'} · {sm.label}</b><span>updates every time you open this screen</span></div>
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
        {d === null && <div className="bp-msg">Loading…</div>}
        {d === false && <div className="bp-hint">Could not load the names.</div>}
        {d && d.pbas.length === 0 && <div className="bp-hint">No PBA has been added to this branch yet. Ask Admin to add PBAs.</div>}
        {!pick && d && d.pbas.length > 0 && (<>
          <div className="bp-h">Select your name</div>
          <div className="bp-grid">
            {d.pbas.map((p, i) => { const ok = p.has_pin && !p.locked, c = AV[i % AV.length]; return (
              <button key={p.user_id} type="button" className="bp-p" disabled={!ok}
                style={{ cursor: ok ? 'pointer' : 'not-allowed', opacity: ok ? 1 : 0.55 }}
                onClick={() => { setPick(p); setPin(''); setErr('') }}>
                <div className="bp-av" style={{ background: c[0], color: c[1] }}>{p.full_name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase()}</div>
                <div className="bp-nm" title={p.full_name}>{p.full_name}</div>
                {!p.has_pin && <div className="bp-note">No PIN set</div>}
                {p.locked && <div className="bp-note">Locked for a few minutes</div>}
              </button>) })}
          </div></>)}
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
