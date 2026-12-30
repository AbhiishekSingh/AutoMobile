import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

const LINES = [['booked', 'Booked', '#2E9E6B'], ['delivered', 'Delivered', '#7C3AED'], ['invoiced', 'Invoiced', '#D97706'], ['open_bookings', 'Open bookings', '#2563EB']]

// The four tracker numbers over the period (by the day the enquiry came in), drawn as soft filled lines.
export default function PerformanceOverviewChart({ data = [] }) {
  const empty = !data.length || data.every((p) => LINES.every(([k]) => !p[k]))
  return (
    <div className="card" style={{ marginBottom: 0, display: 'flex', flexDirection: 'column' }}>
      <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <h3 style={{ margin: 0 }}>Performance Overview</h3>
        <div style={{ display: 'flex', gap: 12, fontSize: 12, color: '#475569', fontWeight: 600, flexWrap: 'wrap' }}>
          {LINES.map(([k, n, c]) => (
            <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <i style={{ width: 9, height: 9, borderRadius: '50%', background: c, display: 'inline-block' }} />{n}
            </span>
          ))}
        </div>
      </div>
      <div className="card-pad" style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', minHeight: 200 }}>
        <ResponsiveContainer width="100%" height={200}>
          <AreaChart data={data} margin={{ top: 10, right: 14, left: -14, bottom: 0 }}>
            <defs>
              {LINES.map(([k, , c]) => (
                <linearGradient key={k} id={`po-${k}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor={c} stopOpacity={0.18} /><stop offset="1" stopColor={c} stopOpacity={0} />
                </linearGradient>
              ))}
            </defs>
            <CartesianGrid stroke="#EEF2F7" strokeDasharray="3 5" vertical={false} />
            <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#8796AA' }} tickLine={false} axisLine={false} />
            <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#8796AA' }} tickLine={false} axisLine={false} />
            <Tooltip contentStyle={{ borderRadius: 10, border: '1px solid #D9E2EC', fontSize: 13 }} />
            {LINES.map(([k, n, c]) => (
              <Area key={k} type="monotone" dataKey={k} name={n} stroke={c} strokeWidth={2.2}
                    fill={`url(#po-${k})`} dot={false} activeDot={{ r: 4, fill: '#fff', stroke: c, strokeWidth: 2 }} />
            ))}
          </AreaChart>
        </ResponsiveContainer>
        {empty && <div className="muted-note" style={{ textAlign: 'center' }}>No activity in this period yet.</div>}
      </div>
    </div>
  )
}
