import { Area, CartesianGrid, ComposedChart, LabelList, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

// Bikes booked each month against the monthly target (last 6 months). A month with no target set shows no target point.
export default function SalesOverviewChart({ data = [] }) {
  const hasTarget = data.some((p) => p.target != null)
  return (
    <div className="card" style={{ marginBottom: 0, display: 'flex', flexDirection: 'column' }}>
      <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <h3 style={{ margin: 0 }}>Total Sales Overview</h3>
        <div style={{ display: 'flex', gap: 12, fontSize: 12, color: '#475569', fontWeight: 600 }}>
          {[['Achieved', '#2E9E6B'], ['Target', '#2563EB']].map(([n, c]) => (
            <span key={n} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <i style={{ width: 9, height: 9, borderRadius: '50%', background: c, display: 'inline-block' }} />{n}
            </span>
          ))}
        </div>
      </div>
      <div className="card-pad" style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', minHeight: 200 }}>
        <ResponsiveContainer width="100%" height={200}>
          <ComposedChart data={data} margin={{ top: 18, right: 14, left: -14, bottom: 0 }}>
            <defs>
              <linearGradient id="so-ach" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#2E9E6B" stopOpacity={0.2} /><stop offset="1" stopColor="#2E9E6B" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="#EEF2F7" strokeDasharray="3 5" vertical={false} />
            <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#8796AA' }} tickLine={false} axisLine={false} />
            <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#8796AA' }} tickLine={false} axisLine={false} />
            <Tooltip contentStyle={{ borderRadius: 10, border: '1px solid #D9E2EC', fontSize: 13 }} />
            <Area type="monotone" dataKey="achieved" name="Achieved" stroke="#2E9E6B" strokeWidth={2.4} fill="url(#so-ach)"
                  dot={{ r: 3.5, fill: '#fff', stroke: '#2E9E6B', strokeWidth: 2 }}>
              <LabelList dataKey="achieved" position="top" formatter={(v) => (v ? v : '')} style={{ fontSize: 11, fontWeight: 700, fill: '#2E9E6B' }} />
            </Area>
            <Line type="monotone" dataKey="target" name="Target" stroke="#2563EB" strokeWidth={2.2} strokeDasharray="6 5"
                  dot={{ r: 3, fill: '#fff', stroke: '#2563EB', strokeWidth: 1.8 }} connectNulls={false} />
          </ComposedChart>
        </ResponsiveContainer>
        {!hasTarget && <div className="muted-note" style={{ textAlign: 'center' }}>No monthly target has been set yet.</div>}
      </div>
    </div>
  )
}
