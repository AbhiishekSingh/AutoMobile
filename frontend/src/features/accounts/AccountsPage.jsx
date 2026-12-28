// Accounts. Two books, so nobody mixes them up:
//   Customer Ledger  (money coming in)  -> Payments & Reconciliation | Collection | Refund
//   Stock Payables   (money going out)  -> Vehicles (model wise) | Helmets | Parking covers | Gloves | Jackets
// The place the user is in lives in the address (?book=customer&card=payments), so the browser Back button works.
// Owner / GM / Admin. All customer money is read live from the PBA payment records.
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import Layout from '../../components/Layout'
import api from '../../lib/api'
import CollectionSection from './CollectionSection'
import LedgerPayments from './LedgerPayments'
import RefundsSection from './RefundsSection'
import StockSection from './StockSection'
import { BigCard, CSS, MiniCard, err } from './shared'

const STOCK_ICON = { VEHICLES: ['🏍', 'orange', 'Vehicles'], HELMETS: ['⛑', 'blue', 'Helmets'], PARKING_COVERS: ['🛡', 'green', 'Parking covers'], GLOVES: ['🧤', 'purple', 'Gloves'], JACKETS: ['🧥', 'amber', 'Jackets'] }
const CUSTOMER_CARDS = { payments: 'Payments & Reconciliation', collection: 'Collection', refund: 'Refund' }

export default function AccountsPage() {
  const [sp, setSp] = useSearchParams()
  const book = sp.get('book') || ''            // '' | customer | stock
  const card = sp.get('card') || ''
  const go = (b, c) => setSp(b ? (c ? { book: b, card: c } : { book: b }) : {})
  const [branch, setBranch] = useState('')
  const [branches, setBranches] = useState([])
  const [perm, setPerm] = useState(null)
  useEffect(() => { api.get('/accounts/permissions').then((r) => setPerm(r.data)).catch((e) => setPerm({ mine: {}, error: err(e) })) }, [])
  const can = perm?.mine || {}
  const bp = branch ? { branch_id: branch } : {}
  useEffect(() => { api.get('/accounts/summary').then((r) => setBranches(r.data.branches)).catch(() => {}) }, [])

  const BranchPick = (
    <select className="ac-in" value={branch} onChange={(e) => setBranch(e.target.value)} aria-label="Branch">
      <option value="">All branches</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>)
  const head = ({ title, sub, back, onBack, hideBranch }) => (<>
    {back && <button type="button" className="ac-back" onClick={onBack}>‹ {back}</button>}
    <div className="ac-h"><div><h2>{title}</h2>{sub && <p>{sub}</p>}</div>{!hideBranch && BranchPick}</div></>)

  let body
  if (!book) {            // ---- the two books ----
    body = (<div className="ac-cards" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(300px,420px))' }}>
      <BigCard tone="blue" icon="👤" title="Customer Ledger" text="Money coming in from customers" onClick={() => go('customer')} />
      <BigCard tone="orange" icon="📦" title="Stock Payables" text="Money going out for stock" onClick={() => go('stock')} /></div>)
  } else if (book === 'customer' && !card) {   // ---- Customer Ledger: three small cards ----
    body = (<>
      {head({ title: 'Customer Ledger', back: 'Accounts', onBack: () => go('') })}
      <div className="ac-minis3">
        <MiniCard tone="amber" icon="🏦" title="Payments & Reconciliation" onClick={() => go('customer', 'payments')} />
        <MiniCard tone="green" icon="💰" title="Collection" onClick={() => go('customer', 'collection')} />
        <MiniCard tone="red" icon="↩️" title="Refund" onClick={() => go('customer', 'refund')} /></div></>)
  } else if (book === 'customer') {            // ---- inside one of them ----
    const title = CUSTOMER_CARDS[card] || 'Customer Ledger'
    body = (<>
      {head({ title, sub: 'Customer Ledger', back: 'Customer Ledger', onBack: () => go('customer') })}
      {card === 'payments' && <LedgerPayments bp={bp} can={can} />}
      {card === 'collection' && <CollectionSection bp={bp} />}
      {card === 'refund' && <RefundsSection bp={bp} can={can} />}</>)
  } else if (book === 'stock' && !card) {      // ---- Stock Payables: five small cards in a row ----
    body = (<>
      {head({ title: 'Stock Payables', back: 'Accounts', onBack: () => go('') })}
      <div className="ac-minis5">
        {Object.entries(STOCK_ICON).map(([key, [icon, tone, label]]) => <MiniCard key={key} tone={tone} icon={icon} title={label} onClick={() => go('stock', key)} />)}</div></>)
  } else {                                      // ---- inside one stock card ----
    const label = STOCK_ICON[card]?.[2] || 'Stock Payables'
    body = (<>
      {head({ title: card === 'VEHICLES' ? 'Vehicles – model wise' : label, sub: 'Stock Payables', back: 'Stock Payables', onBack: () => go('stock') })}
      <StockSection key={card} cardKey={card} bp={bp} can={can} /></>)
  }
  return (
    <Layout title="Accounts" sub="Two books: what customers pay us, and what we pay for stock">
      <style>{CSS}</style>
      <div className="ac">{body}</div>
    </Layout>)
}
