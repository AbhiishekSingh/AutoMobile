// Key-value table used on every customer-details card: key | value | key | value (4 columns).
// items = [[key, value], ...]; a value may be text or any element (badge, button).
// An item with a third entry 'wide' takes the whole row (long text such as remarks).
import { Children, Fragment, isValidElement } from 'react'

const CSS = '.kv{width:100%;border-collapse:collapse;table-layout:fixed;margin-bottom:12px}' +
  '.kv td{padding:10px 14px;border:1px solid #e5e9f0;font-size:13.5px;vertical-align:middle;word-break:break-word}' +
  '.kv td.k{background:#f6f8fb;color:#5b6b82;font-weight:500}.kv td.v{font-weight:600;color:#14213d;background:#fff}' +
  '.kv td.v.green{color:#17673a}.kv td.v.red{color:#b3261e}.kv td.v.link{color:var(--sky,#2563eb)}' +
  '.kv .input{font-weight:400;padding:6px 10px}' +
  '.kv-wrap{padding:16px 20px 20px}' +
  '@media(max-width:760px){.kv td{padding:8px 9px;font-size:12.5px}}'
let injected = false
function injectCss() {
  if (injected || typeof document === 'undefined') return
  injected = true
  const el = document.createElement('style'); el.setAttribute('data-kv', '1'); el.textContent = CSS; document.head.appendChild(el)
}

export default function KV({ items }) {
  injectCss()
  const list = (items || []).filter(Boolean), rows = []
  for (let i = 0; i < list.length;) {
    if (list[i][2] === 'wide') { rows.push([list[i]]); i += 1; continue }
    const next = list[i + 1]
    if (next && next[2] !== 'wide') { rows.push([list[i], next]); i += 2 } else { rows.push([list[i]]); i += 1 }
  }
  return (
    <table className="kv">
      <colgroup><col style={{ width: '20%' }} /><col style={{ width: '30%' }} /><col style={{ width: '20%' }} /><col style={{ width: '30%' }} /></colgroup>
      <tbody>{rows.map((r, i) => (
        <tr key={i}>
          <td className="k">{r[0][0]}</td>
          {r[0][2] === 'wide' ? <td className="v" colSpan={3}>{r[0][1] ?? '—'}</td> : <td className="v">{r[0][1] ?? '—'}</td>}
          {r[0][2] !== 'wide' && (r[1] ? (<><td className="k">{r[1][0]}</td><td className="v">{r[1][1] ?? '—'}</td></>) : (<><td className="k" /><td className="v" /></>))}
        </tr>))}
      </tbody>
    </table>)
}

// Flatten fragments / arrays of children to a plain list of elements.
export function flat(children) {
  const out = []
  Children.toArray(children).forEach((c) => {
    if (isValidElement(c) && c.type === Fragment) out.push(...flat(c.props.children)); else out.push(c)
  })
  return out
}

injectCss()   // load the styles as soon as this file is imported
