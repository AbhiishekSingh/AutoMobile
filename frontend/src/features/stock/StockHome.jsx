// Stock: two stocks. Vehicles (per bike, GM maintains) and Accessories (helmets, parking covers; Owner maintains, GM views).
import { useState } from 'react'
import Layout from '../../components/Layout'
import VehicleStockPanel from './VehicleStockPanel'
import AccessoriesPanel from './AccessoriesPanel'

export default function StockHome() {
  const [top, setTop] = useState('vehicles')
  return (
    <Layout title="Stock" sub="Vehicles and accessories">
      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        <button className={'btn ' + (top === 'vehicles' ? 'btn-primary' : 'btn-outline')} onClick={() => setTop('vehicles')}>Vehicles</button>
        <button className={'btn ' + (top === 'accessories' ? 'btn-primary' : 'btn-outline')} onClick={() => setTop('accessories')}>Accessories</button>
      </div>
      {top === 'vehicles' ? <VehicleStockPanel /> : <AccessoriesPanel />}
    </Layout>
  )
}
