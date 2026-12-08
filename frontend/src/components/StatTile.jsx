// The rounded colour tile used on the GM / Owner report pages: group label, title, big number, optional bar,
// a small line of text, avatars of the people behind it, and a round arrow in the corner.
const LEVEL = { red: { bg: '#e5484d', fg: '#fff' }, orange: { bg: '#f08c00', fg: '#fff' }, green: { bg: '#1f9d55', fg: '#fff' }, grey: { bg: '#eef1f6', fg: '#64748b' } }
const AVA = ['#fde68a', '#bfdbfe', '#fbcfe8', '#bbf7d0', '#fed7aa']
const initials = (n) => String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase()

export default function StatTile({ group, title, value, unit, pct, sub, level = 'green', people = [], onClick, active }) {
  const c = LEVEL[level] || LEVEL.green
  const grey = level === 'grey'
  const click = onClick ? { onClick, role: 'button', tabIndex: 0, onKeyDown: (e) => e.key === 'Enter' && onClick() } : {}
  return (
    <div {...click}
      style={{ background: c.bg, color: c.fg, borderRadius: 26, padding: '16px 18px', minHeight: 158, cursor: onClick ? 'pointer' : 'default', position: 'relative',
               display: 'flex', flexDirection: 'column', justifyContent: 'space-between', boxShadow: active ? '0 0 0 3px #0f2a5c' : grey ? 'none' : '0 4px 14px rgba(15,23,42,.10)', transition: 'transform .12s' }}
      onMouseEnter={(e) => { if (onClick) e.currentTarget.style.transform = 'translateY(-3px)' }} onMouseLeave={(e) => { e.currentTarget.style.transform = 'none' }}>
      <div>
        <div style={{ fontSize: 12, opacity: .75 }}>{group}</div>
        <div style={{ fontSize: 15, fontWeight: 600, marginTop: 4, paddingRight: 44, lineHeight: 1.25 }}>{title}</div>
      </div>
      <span style={{ position: 'absolute', top: 14, right: 14, width: 40, height: 40, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16,
                     background: grey ? 'rgba(0,0,0,.06)' : 'rgba(255,255,255,.22)', border: '1px solid rgba(255,255,255,.35)' }}>↗</span>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 8 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 28, fontWeight: 700, lineHeight: 1.1 }}>{value} <span style={{ fontSize: 12, fontWeight: 500, opacity: .8 }}>{unit}</span></div>
          {pct != null && <div style={{ background: 'rgba(255,255,255,.3)', borderRadius: 4, height: 5, margin: '5px 0 2px', width: 110 }}><div style={{ width: `${Math.min(100, Math.max(3, pct))}%`, background: c.fg, height: 5, borderRadius: 4 }} /></div>}
          <div style={{ fontSize: 11.5, opacity: .85, marginTop: 2, lineHeight: 1.35 }}>{sub}</div>
        </div>
        <div style={{ display: 'flex' }}>{people.slice(0, 3).map((n, i) => (<span key={n + i} title={n} style={{ width: 30, height: 30, borderRadius: '50%', background: AVA[i % AVA.length], color: '#334155', fontSize: 11, fontWeight: 700,
          display: 'flex', alignItems: 'center', justifyContent: 'center', border: '2px solid #fff', marginLeft: i ? -10 : 0 }}>{initials(n)}</span>))}</div>
      </div>
    </div>)
}
