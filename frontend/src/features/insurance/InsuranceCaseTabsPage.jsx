// One insurance customer on its own page: Details | Documents | Policy | History (opened by "View / Update" in the Insurance table).
import { useNavigate, useParams } from 'react-router-dom'
import Layout from '../../components/Layout'
import InsuranceCaseModal from './InsuranceCaseModal'

export default function InsuranceCaseTabsPage() {
  const { leadId } = useParams()
  const nav = useNavigate()
  return (
    <Layout title="Insurance" sub="Customer insurance details" back={{ label: 'Insurance', onClick: () => nav('/insurance') }}>
      <InsuranceCaseModal key={leadId} leadId={leadId} page onClose={() => nav('/insurance')} />
    </Layout>
  )
}
