// Page controls for long lists: "Showing 1–50 of 1,234", Prev / numbered pages / Next, rows per page.
// page is 1-based. Works for both server-side and in-browser paging.
export default function Pager({ page, size, total, onPage, onSize, sizes = [25, 50, 100] }) {
  const pages = Math.max(1, Math.ceil((total || 0) / size))
  const cur = Math.min(page, pages)
  if (!total) return null
  const from = (cur - 1) * size + 1, to = Math.min(cur * size, total)
  // numbered buttons: first, last, and two either side of the current page, with … between gaps
  const nums = []
  for (let p = 1; p <= pages; p++) if (p === 1 || p === pages || Math.abs(p - cur) <= 2) nums.push(p)
  const items = []
  nums.forEach((p, i) => { if (i && p - nums[i - 1] > 1) items.push('gap' + p); items.push(p) })
  const btn = (active, disabled) => ({ minWidth: 32, height: 32, padding: '0 8px', borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: disabled ? 'not-allowed' : 'pointer',
    border: '1px solid ' + (active ? '#1f6b4a' : '#dfe5ee'), background: active ? '#1f6b4a' : '#fff', color: active ? '#fff' : '#334155', opacity: disabled ? .45 : 1 })
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '12px 4px 2px' }}>
      <div className="muted-note">Showing <b>{from.toLocaleString('en-IN')}–{to.toLocaleString('en-IN')}</b> of <b>{total.toLocaleString('en-IN')}</b></div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <button type="button" style={btn(false, cur <= 1)} disabled={cur <= 1} onClick={() => onPage(cur - 1)}>‹ Prev</button>
        {items.map((p) => typeof p === 'string' ? <span key={p} className="muted-note">…</span>
          : <button type="button" key={p} style={btn(p === cur, false)} onClick={() => onPage(p)}>{p}</button>)}
        <button type="button" style={btn(false, cur >= pages)} disabled={cur >= pages} onClick={() => onPage(cur + 1)}>Next ›</button>
        {onSize && <select className="input" style={{ width: 'auto', height: 32, padding: '0 8px', marginLeft: 6 }} value={size} onChange={(e) => onSize(Number(e.target.value))}>
          {sizes.map((n) => <option key={n} value={n}>{n} / page</option>)}</select>}
      </div>
    </div>)
}
