// Small pieces shared by every Accounts screen (soft pastel, airy - same look as the dashboard and PBA / CRE reports).
import { useEffect } from 'react'

export const rs = (n) => (n == null ? '—' : `₹ ${Math.round(Number(n)).toLocaleString('en-IN')}`)
export const rsShort = (n) => {
  if (n == null) return '—'
  const v = Number(n)
  return v >= 10000000 ? `₹ ${(v / 10000000).toFixed(2)} Cr` : v >= 100000 ? `₹ ${(v / 100000).toFixed(1)} L` : rs(v)
}
export const err = (e) => e.response?.data?.detail || 'Something went wrong.'

export const CSS = `
.ac{--ink:#0f172a;--mut:#64748b;color:var(--ink)}
.ac-back{background:none;border:0;padding:0;margin:0 0 10px;color:#2563EB;font-weight:600;font-size:13px;cursor:pointer}
.ac-h{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:16px}
.ac-h h2{margin:0;font-size:22px;font-weight:700}.ac-h p{margin:3px 0 0;font-size:13.5px;color:var(--mut)}
.ac-glass{background:rgba(255,255,255,.66);border:1px solid rgba(255,255,255,.9);box-shadow:0 8px 28px rgba(15,23,42,.05);border-radius:22px;backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px)}
.ac-pad{padding:18px 20px}
.ac-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:14px;margin-bottom:16px}
.ac-stat{border-radius:20px;padding:14px 16px;min-width:0}
.ac-stat span{display:block;font-size:10.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase}
.ac-stat b{display:block;font-size:24px;font-weight:600;margin-top:9px;line-height:1.1}
.ac-stat small{display:block;font-size:11.5px;margin-top:4px;opacity:.8}
.ac-cards{display:grid;gap:18px}
.ac-card{position:relative;text-align:left;border:1px solid rgba(255,255,255,.9);border-radius:24px;padding:22px;cursor:pointer;box-shadow:0 8px 28px rgba(15,23,42,.05);display:flex;flex-direction:column;min-height:150px;font:inherit;color:inherit;transition:transform .15s,box-shadow .15s}
.ac-card:hover{transform:translateY(-2px);box-shadow:0 14px 34px rgba(15,23,42,.09)}
.ac-card .ic{width:48px;height:48px;border-radius:16px;display:grid;place-items:center;font-size:23px;margin-bottom:14px}
.ac-card h3{margin:0 0 4px;font-size:18px}.ac-card p{margin:0;font-size:13px;color:var(--mut);flex:1}
.ac-card .n{font-size:28px;font-weight:600;margin-top:12px}.ac-card .n small{font-size:12.5px;font-weight:400;color:var(--mut);margin-left:6px}
.ac-mini{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;text-align:center;border:1px solid rgba(255,255,255,.9);border-radius:20px;padding:20px 12px;min-height:120px;cursor:pointer;box-shadow:0 6px 20px rgba(15,23,42,.05);transition:transform .15s,box-shadow .15s}
.ac-mini:hover{transform:translateY(-2px);box-shadow:0 12px 28px rgba(15,23,42,.09)}
.ac-mini .ic{width:42px;height:42px;border-radius:14px;display:grid;place-items:center;font-size:21px}
.ac-mini b{font-size:14.5px;font-weight:600;line-height:1.25}
.ac-minis3{display:grid;grid-template-columns:repeat(3,minmax(0,220px));gap:16px}
.ac-minis5{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:14px}
@media(max-width:900px){.ac-minis3,.ac-minis5{grid-template-columns:repeat(2,minmax(0,1fr))}}
.ac-card .go{font-size:13px;font-weight:700;margin-top:10px}
.ac-chips{display:flex;gap:7px;flex-wrap:wrap;margin-top:16px}.ac-chips span{padding:3px 11px;border-radius:99px;background:#E8ECF2;color:#475569;font-size:11.5px;font-weight:600}
.ac-tools{display:flex;gap:10px;flex-wrap:wrap;align-items:center;padding:14px 16px;border-bottom:1px solid #edf1f7}
.ac-in{padding:9px 13px;border:1px solid #e2e8f0;border-radius:12px;background:#fff;font:inherit;font-size:13px;color:#0f172a;min-width:0}
.ac-btn{padding:9px 16px;border-radius:12px;border:1px solid #e2e8f0;background:#fff;font:inherit;font-size:13px;font-weight:600;cursor:pointer;color:#334155}
.ac-btn.pri{background:#2563EB;border-color:#2563EB;color:#fff}.ac-btn:disabled{opacity:.5;cursor:default}
.ac-tw{overflow-x:auto}
.ac-t{width:100%;border-collapse:collapse;font-size:12.5px}
.ac-t th{background:#f1f5fb;text-align:left;padding:10px 9px;font-size:10px;letter-spacing:.05em;color:#64748b;text-transform:uppercase;white-space:nowrap}
.ac-t td{padding:9px;border-top:1px solid #edf1f7;white-space:nowrap;vertical-align:middle}
.ac-t td small{display:block;color:#94a3b8;font-size:11px}.ac-t .r{text-align:right}
.ac-t tr.on td{background:rgba(219,234,254,.45)}
.ac-pill{display:inline-block;padding:2px 10px;border-radius:99px;font-size:11px;font-weight:600}
.ac-dd{padding:5px 8px;border:1px solid #cbd5e1;border-radius:9px;background:#fff;font:inherit;font-size:12px;color:#0f172a;max-width:170px}
.ac-dd.auto{color:#64748b;font-style:italic}.ac-dd.empty{color:#94a3b8}
.ac-msg{padding:10px 14px;border-radius:12px;font-size:13px;margin-bottom:12px;background:#D1FAE5;color:#065F46}.ac-msg.bad{background:#FEE2E2;color:#991B1B}
.ac-field{display:flex;flex-direction:column;gap:5px;font-size:11.5px;color:#64748b}.ac-field .ac-in{width:100%}
.ac-form{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;padding:16px;border-bottom:1px solid #edf1f7}
.ac-bar{height:7px;border-radius:99px;background:#e8ecf2;overflow:hidden;min-width:90px}.ac-bar i{display:block;height:100%;border-radius:99px;background:#60a5fa}
.ac-sheet-bg{position:fixed;inset:0;background:rgba(15,23,42,.28);z-index:60}
.ac-sheet{position:fixed;top:0;right:0;bottom:0;width:min(440px,100vw);background:#fff;z-index:61;box-shadow:-20px 0 60px rgba(15,23,42,.18);padding:22px;overflow-y:auto}
.ac-sheet h3{margin:0;font-size:19px}
.ac-modal-bg{position:fixed;inset:0;background:rgba(15,23,42,.35);z-index:60;display:flex;align-items:center;justify-content:center;padding:20px}
.ac-modal{scrollbar-width:none;-ms-overflow-style:none;overflow-x:hidden;position:relative;background:#fff;border-radius:20px;box-shadow:0 30px 80px rgba(15,23,42,.3);width:min(620px,100%);max-height:calc(100vh - 40px);overflow-y:auto;padding:26px 30px}
.ac-modal::-webkit-scrollbar{display:none}
.ac-lnk{background:none;border:0;padding:0;margin-top:2px;color:#2563EB;font:inherit;font-size:11.5px;cursor:pointer;text-decoration:underline}
.ac-x{position:absolute;top:12px;right:14px;border:0;background:none;font-size:18px;color:#64748b;cursor:pointer}
.ac-rc-head{text-align:center;margin-bottom:16px}.ac-rc-head .co{font-size:22px;font-weight:700;color:#2a2a6b;letter-spacing:.02em}
.ac-rc-head .br{font-size:15px;font-weight:700;margin-top:2px}.ac-rc-head .ti{font-size:17px;font-weight:700;color:#f97316;margin-top:12px}
.ac-rc{width:100%;border-collapse:collapse;font-size:13.5px;margin-bottom:6px}
.ac-rc th,.ac-rc td{border:1px solid #dfe3ea;padding:9px 12px;text-align:left;vertical-align:middle}
.ac-rc th{background:#f3f4f6;font-weight:700;white-space:nowrap}.ac-rc tbody th{width:36%}
.ac-rc .ac-in{width:100%}
.ac-rc-sub{font-size:13px;font-weight:700;margin:16px 0 8px;color:#334155}
.ac-rc-btns{display:flex;justify-content:flex-end;gap:10px;margin-top:18px}
.ac-note{font-size:12px;color:#94a3b8}
.ac-grid2{display:grid;grid-template-columns:1fr 1fr;gap:16px}
@media(max-width:900px){.ac-grid2{grid-template-columns:1fr}}
`

export const TONES = {
  blue: ['#DBEAFE', '#1E3A8A'], green: ['#D1FAE5', '#065F46'], amber: ['#FEF3C7', '#78350F'], purple: ['#EDE9FE', '#4C1D95'],
  red: ['#FEE2E2', '#991B1B'], teal: ['#CCFBF1', '#0F766E'], orange: ['#FFEDD5', '#9A3412'], sky: ['#E0F2FE', '#075985'], grey: ['#E8ECF2', '#475569'], rose: ['#FFE4E6', '#9F1239'],
}
export const Pill = ({ tone = 'grey', children }) => <span className="ac-pill" style={{ background: TONES[tone][0], color: TONES[tone][1] }}>{children}</span>
export const Stat = ({ tone = 'blue', label, value, sub }) => (
  <div className="ac-stat" style={{ background: TONES[tone][0], color: TONES[tone][1] }}><span>{label}</span><b>{value}</b>{sub && <small>{sub}</small>}</div>)
export const Stats = ({ children }) => <div className="ac-stats">{children}</div>
export const Msg = ({ m }) => (m ? <div className={'ac-msg' + (m.ok ? '' : ' bad')}>{m.text}</div> : null)

// kept so the older section code (Refunds) reads the same
export const Tile = ({ label, value, sub, tone = 'blue' }) => <Stat tone={tone} label={label} value={value} sub={sub} />
export const Grid = Stats

// One big clickable card. `tone` picks the pastel; `icon` is an emoji.
export function BigCard({ tone, icon, title, text, big, small, onClick, children }) {
  const [bg, fg] = TONES[tone]
  return (
    <div role="button" tabIndex={0} className="ac-card" style={{ background: `linear-gradient(160deg,${bg}cc,rgba(255,255,255,.75))` }} onClick={onClick}
         onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick() } }}>
      <div className="ic" style={{ background: bg }}>{icon}</div>
      <h3>{title}</h3><p>{text}</p>
      {big != null && <div className="n" style={{ color: fg }}>{big}{small && <small>{small}</small>}</div>}
      {children}
      <div className="go" style={{ color: fg }}>Open →</div>
    </div>)
}

// A small card: icon + name only.
export function MiniCard({ tone, icon, title, onClick }) {
  const [bg, fg] = TONES[tone]
  return (
    <div role="button" tabIndex={0} className="ac-mini" style={{ background: `linear-gradient(160deg,${bg}cc,rgba(255,255,255,.75))`, color: fg }} onClick={onClick}
         onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick() } }}>
      <div className="ic" style={{ background: bg }}>{icon}</div><b>{title}</b></div>)
}

export function useTitle() { useEffect(() => { window.scrollTo?.(0, 0) }, []) }
