// The customer file the Owner / RTO / GM / Admin opens from the worklist or a notification.
// Basic customer details first, then Invoice, Insurance, RTO registration, Booking & Payments and Documents.
// (The approval workflow, owner approval, ATW and delivery-receipt blocks are not shown here.)
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../../lib/auth'
import api from '../../lib/api'
import Layout from '../../components/Layout'
import KV from '../../components/KV'
import { Loading, fmtDate } from '../../components/ui'
import HandoffPanel from './HandoffPanel'
import Tabs, { Tab } from '../../components/Tabs'
import RtoDocsCard from '../rto/RtoDocsCard'
import PaymentSection from '../payments/PaymentSection'
import { FollowupsCard, QuotationCard, TestRideCard, ReviewCard, OppChip } from './SalesFile'

export default function HandoffPage() {
  const { leadId } = useParams()
  const { user } = useAuth()
  const nav = useNavigate()
  const [p, setP] = useState(null)
  const [sf, setSf] = useState(null)      // follow-ups, quotation, test rides, CRE feedback (not for the RTO)
  const home = { OWNER: '/owner', RTO: '/rto', GM: '/gm', ADMIN: '/admin' }[user?.role] || '/'
  useEffect(() => { api.get(`/leads/${leadId}/handoffs`).then((r) => setP(r.data)).catch(() => setP(false)) }, [leadId])
  useEffect(() => { if (user?.role && user.role !== 'RTO') api.get(`/leads/${leadId}/sales-file`).then((r) => setSf(r.data)).catch(() => setSf(false)) }, [leadId, user?.role])
  const c = (p && p.customer) || {}
  const sfNote = (t) => <div className="card"><div className="card-pad muted-note">{sf === false ? 'Could not load this part.' : t}</div></div>
  // one tab = one block; when nothing is recorded yet (and the viewer cannot add it) say so instead of showing an empty card
  const block = (key, title, has, msg) => (has || user?.role === 'ADMIN')
    ? <HandoffPanel leadId={leadId} parts={[key]} title={title} />
    : <div className="card"><div className="card-header"><h3>{title}</h3></div><div className="card-pad muted-note">{msg}</div></div>
  const tabs = [
    { key: 'details', label: 'Details' },
    ...(user?.role !== 'RTO' ? [{ key: 'followups', label: 'Follow-ups', count: sf && sf.calls ? sf.calls.length : undefined }, { key: 'quotation', label: 'Quotation' }, { key: 'ride', label: 'Test ride' }, { key: 'review', label: 'CRE feedback' }] : []),
    { key: 'invoice', label: 'Invoice' },
    { key: 'insurance', label: 'Insurance' },
    { key: 'rto', label: 'RTO' },
    ...(user?.role !== 'RTO' ? [{ key: 'payment', label: 'Payments' }] : []),
    { key: 'documents', label: 'Documents' },
  ]
  return (
    <Layout title={c.name ? `Customer file — ${c.name}` : 'Customer file'} sub={[c.enquiry_no, p && p.booking_no ? `Booking ${p.booking_no}` : null].filter(Boolean).join(' · ') || `Lead ${leadId}`}
            back={{ label: 'Back to list', onClick: () => nav(home) }}>
      {p === null && <Loading />}
      {p === false && <div className="hint">Could not load this customer.</div>}
      {p && (
        <Tabs tabs={tabs} compact>
          <Tab k="details">
            <div className="card">
              <div className="card-header"><h3>Customer details</h3></div>
              <div className="kv-wrap">
                <KV items={[
                  ['Customer name', c.name], ['Mobile', c.phone],
                  ['Alternate mobile', c.alt_phone], ['Email', c.email],
                  ['City', c.city], ['Pincode', c.pincode],
                  ['Enquiry no.', c.enquiry_no], ['Enquiry date', c.enquiry_date ? fmtDate(c.enquiry_date) : null],
                  ['Branch', c.branch], ['PBA', c.pba ? `${c.pba}${c.pba_login ? ` (${c.pba_login})` : ''}` : null],
                  ['Model', c.model], ['Colour', c.color],
                  ['Booking no.', p.booking_no], ['Booking date', c.booking_date ? fmtDate(c.booking_date) : null],
                  ['Stage', c.stage], ...(user?.role !== 'RTO' ? [['Opportunity status', sf && sf.opportunity ? <OppChip name={sf.opportunity} /> : null]] : []),
                ].map(([k, v]) => [k, v || '—'])} />
              </div>
            </div>
          </Tab>
          {user?.role !== 'RTO' && <Tab k="followups">{sf ? <FollowupsCard d={sf} /> : sfNote('Loading…')}</Tab>}
          {user?.role !== 'RTO' && <Tab k="quotation">{sf ? <QuotationCard d={sf} /> : sfNote('Loading…')}</Tab>}
          {user?.role !== 'RTO' && <Tab k="ride">{sf ? <TestRideCard d={sf} /> : sfNote('Loading…')}</Tab>}
          {user?.role !== 'RTO' && <Tab k="review">{sf ? <ReviewCard d={sf} /> : sfNote('Loading…')}</Tab>}
          <Tab k="invoice">{block('invoice', 'Invoice details', p.invoice, 'The invoice details have not been added yet.')}</Tab>
          <Tab k="insurance">{block('insurance', 'Insurance', p.insurance, 'Insurance has not started yet.')}</Tab>
          <Tab k="rto">{block('rto', 'RTO registration', p.rto, 'RTO registration has not started yet. It starts once the insurance is done.')}</Tab>
          {user?.role !== 'RTO' && <Tab k="payment"><PaymentSection leadId={leadId} opportunityStatus={null} /></Tab>}
          <Tab k="documents"><RtoDocsCard leadId={leadId} /></Tab>
        </Tabs>
      )}
    </Layout>
  )
}
