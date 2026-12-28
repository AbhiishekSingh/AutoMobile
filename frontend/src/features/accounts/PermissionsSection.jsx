// Customer Ledger > Permission: who may change things in Accounts (Owner / Admin only).
import { useEffect, useState } from 'react'
import { Loading } from '../../components/ui'
import api from '../../lib/api'
import { Msg, err } from './shared'

export default function PermissionsSection({ perm, onSaved }) {
  const [draft, setDraft] = useState(null)
  const [m, setM] = useState(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (perm?.matrix) setDraft(JSON.parse(JSON.stringify(perm.matrix))) }, [perm])
  if (perm?.error) return <div className="ac-msg bad">Could not load permissions: {perm.error}.</div>
  if (!perm || !draft) return <Loading />
  const roles = perm.roles
  const changed = []
  perm.actions.forEach((a) => roles.filter((r) => r !== 'OWNER').forEach((r) => { if (draft[a.key][r] !== perm.matrix[a.key][r]) changed.push({ action: a.key, role: r, allowed: draft[a.key][r] }) }))
  async function save() {
    setBusy(true); setM(null)
    try { await api.put('/accounts/permissions', changed); setM({ ok: true, text: 'Permissions saved.' }); onSaved() }
    catch (e) { setM({ ok: false, text: err(e) }) } finally { setBusy(false) }
  }
  return (
    <div className="ac-glass ac-pad">
      <Msg m={m} />
      <div className="ac-note" style={{ marginBottom: 12 }}>Owner, GM and Admin can always <b>see</b> Accounts. Tick the roles that may also <b>change</b> things. The Owner always has every permission. Every change is written to the audit log.</div>
      <div className="ac-tw"><table className="ac-t">
        <thead><tr><th>Action</th>{roles.map((r) => <th key={r} style={{ textAlign: 'center' }}>{r === 'OWNER' ? 'Owner' : r === 'GM' ? 'GM' : 'Admin'}</th>)}</tr></thead>
        <tbody>{perm.actions.map((a) => (
          <tr key={a.key}><td><b>{a.label}</b></td>
            {roles.map((r) => (<td key={r} style={{ textAlign: 'center' }}>
              <input type="checkbox" checked={!!draft[a.key][r]} disabled={r === 'OWNER'}
                     onChange={(e) => setDraft({ ...draft, [a.key]: { ...draft[a.key], [r]: e.target.checked } })} /></td>))}</tr>))}</tbody>
      </table></div>
      <div style={{ marginTop: 14, display: 'flex', gap: 8 }}>
        <button className="ac-btn pri" disabled={busy || changed.length === 0} onClick={save}>{busy ? 'Saving…' : `Save changes${changed.length ? ` (${changed.length})` : ''}`}</button>
        <button className="ac-btn" disabled={changed.length === 0} onClick={() => setDraft(JSON.parse(JSON.stringify(perm.matrix)))}>Cancel</button>
      </div>
    </div>)
}
