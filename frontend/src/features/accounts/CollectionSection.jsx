// Customer Ledger > Collection: money received from customers, by day, branch and mode.
import { useEffect, useState } from 'react'
import { Empty, Loading, fmtDate } from '../../components/ui'
import api from '../../lib/api'
import { Stat, Stats, rs, rsShort } from './shared'

function Bars({ rows, label, keyName }) {
  const max = Math.max(1, ...rows.map((r) => r.amount))
  return (<div className="ac-tw"><table className="ac-t"><thead><tr><th>{label}</th><th className="r">Receipts</th><th className="r">Amount</th><th style={{ width: '32%' }}></th></tr></thead>
    <tbody>{rows.map((r) => <tr key={keyName(r)}><td><b>{keyName(r)}</b></td><td className="r">{r.count}</td><td className="r">{rs(r.amount)}</td><td><div className="ac-bar"><i style={{ width: `${(r.amount / max) * 100}%` }} /></div></td></tr>)}</tbody></table>
    {!rows.length && <Empty>No collection in this period.</Empty>}</div>)
}

export default function CollectionSection({ bp }) {
  const [d, setD] = useState(null)
  const [f, setF] = useState({ date_from: '', date_to: '' })
  useEffect(() => { setD(null); api.get('/accounts/collection', { params: { ...bp, ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)) } }).then((r) => setD(r.data)).catch(() => setD(false)) }, [bp.branch_id, f])
  if (d === false) return <div className="ac-msg bad">Could not load.</div>
  return (<>
    <div className="ac-glass" style={{ marginBottom: 16 }}><div className="ac-tools" style={{ borderBottom: 0 }}>
      <span className="ac-note">From</span><input className="ac-in" type="date" value={f.date_from || (d ? String(d.date_from) : '')} onChange={(e) => setF({ ...f, date_from: e.target.value })} />
      <span className="ac-note">To</span><input className="ac-in" type="date" value={f.date_to || (d ? String(d.date_to) : '')} onChange={(e) => setF({ ...f, date_to: e.target.value })} />
      <span className="ac-note">Shows this month until you pick dates.</span></div></div>
    {!d ? <Loading /> : (<>
      <Stats>
        <Stat tone="green" label="Collected" value={rsShort(d.total)} sub={`${d.count} receipts`} />
        <Stat tone="sky" label="Cash" value={rsShort(d.cash)} sub="in hand / deposited" />
        <Stat tone="purple" label="Bank, UPI, cheque, card" value={rsShort(d.bank)} />
        <Stat tone="orange" label="Finance received" value={rsShort(d.finance)} />
        <Stat tone="amber" label="Not yet reconciled" value={rsShort(d.unreconciled_amount)} sub={`${rsShort(d.reconciled_amount)} reconciled`} /></Stats>
      <div className="ac-grid2">
        <div className="ac-glass"><div className="ac-pad" style={{ fontWeight: 600 }}>By day</div><Bars rows={[...d.by_day].reverse()} label="Date" keyName={(r) => fmtDate(r.date)} /></div>
        <div style={{ display: 'grid', gap: 16, alignContent: 'start' }}>
          <div className="ac-glass"><div className="ac-pad" style={{ fontWeight: 600 }}>By branch</div><Bars rows={d.by_branch} label="Branch" keyName={(r) => r.branch} /></div>
          <div className="ac-glass"><div className="ac-pad" style={{ fontWeight: 600 }}>By payment mode</div><Bars rows={d.by_mode} label="Mode" keyName={(r) => r.mode} /></div></div></div></>)}
  </>)
}
