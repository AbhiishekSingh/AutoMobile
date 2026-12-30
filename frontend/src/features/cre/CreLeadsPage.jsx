// CRE "Leads & Follow-ups": the old Walkin, LeadSquare and Follow Ups pages in one place, plus the Delivered customers.
// Tab 1 = lead-wise table, tab 2 = follow-up schedule, tab 3 = delivered customers.
// One Source filter (default Walkin) is shared by all tabs and sits after the branch filter in each tab.
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import Layout from '../../components/Layout'
import CreWorklistPage from './CreWorklistPage'
import CreDeliveredPage from './CreDeliveredPage'
import FollowupsPage from '../leads/FollowupsPage'
import { FutureCustomersTable } from '../leads/FutureCustomers'

const SOURCES = [['WALKIN', 'Walkin'], ['CSV', 'LeadSquare'], ['ALL', 'All sources']]

export default function CreLeadsPage() {
  const [sp, setSp] = useSearchParams()
  const t = sp.get('tab')
  const tab = t === 'schedule' || t === 'future' || t === 'delivered' ? t : 'leads'
  const pick = SOURCES.some(([k]) => k === sp.get('source')) ? sp.get('source') : 'WALKIN'   // default: Walkin
  const source = pick === 'ALL' ? '' : pick
  const [lc, setLc] = useState(null)   // lead counts
  const [fc, setFc] = useState(null)   // follow-up counts
  const [dc, setDc] = useState(null)   // delivered counts
  const [uc, setUc] = useState(null)   // future-customer counts
  const set = (k, v) => { const n = new URLSearchParams(sp); v ? n.set(k, v) : n.delete(k); setSp(n, { replace: true }) }
  const srcSelect = (
    <select className="input" style={{ maxWidth: 150 }} value={pick} onChange={(e) => set('source', e.target.value === 'WALKIN' ? '' : e.target.value)} title="Source">
      {SOURCES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
    </select>)
  const tabBtn = (key, label, n) => (
    <button key={key} onClick={() => set('tab', key === 'leads' ? '' : key)}
            style={{ padding: '8px 16px', borderRadius: 10, fontSize: 13, cursor: 'pointer', border: tab === key ? '1px solid #cfe0fb' : '1px solid transparent',
                     background: tab === key ? '#fff' : '#eaf0f8', color: tab === key ? '#2f6fe4' : '#475569', fontWeight: tab === key ? 700 : 500 }}>
      {label}{n != null ? ` (${n})` : ''}
    </button>)
  return (
    <Layout title="Leads & Follow-ups" sub="Everything the CRE has to call — in one place">
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
        {tabBtn('leads', 'Leads', lc?.total)}
        {tabBtn('schedule', 'Follow-up schedule', fc?.all)}
        {tabBtn('future', 'Future customers', uc?.all)}
        {tabBtn('delivered', 'Delivered', dc?.total)}
      </div>
      {tab === 'leads' && <CreWorklistPage embedded source={source} onCounts={setLc} extraFilter={srcSelect} />}
      {tab === 'schedule' && <FollowupsPage embedded source={source} onCounts={setFc} extraFilter={srcSelect} />}
      {tab === 'future' && <FutureCustomersTable source={source} onCounts={setUc} extraFilter={srcSelect} />}
      {tab === 'delivered' && <CreDeliveredPage source={source} onCounts={setDc} extraFilter={srcSelect} />}
    </Layout>
  )
}
