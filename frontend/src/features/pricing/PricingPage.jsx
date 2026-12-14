// Price master (Owner, GM, Admin): one price per model (optionally per colour), with the date it starts.
// A price is never edited - a new price is added from a date, so old quotations keep their price and the history shows who changed it.
import { Fragment, useEffect, useState } from 'react'
import Layout from '../../components/Layout'
import { confirmDialog } from '../../components/Dialog'
import { Loading, errText, fmtDate } from '../../components/ui'
import api from '../../lib/api'

const inr = (v) => '₹ ' + Number(v || 0).toLocaleString('en-IN')
const todayIso = () => new Date(Date.now() + 330 * 60 * 1000).toISOString().slice(0, 10)
const EMPTY = { model_id: '', color: '', ex_showroom: '', rto: '', insurance: '', other_charges: '', effective_from: todayIso(), note: '' }

const CSS = `
.pm-top{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:14px}
.pm-top p{margin:0;font-size:13px;color:#64748b;max-width:620px}
.pm-card{background:#fff;border:1px solid #e6ebf2;border-radius:18px;padding:16px 18px;margin-bottom:14px;box-shadow:0 6px 22px rgba(15,23,42,.04)}
.pm-card h3{margin:0 0 10px;font-size:15px;font-weight:600}
.pm-form{background:linear-gradient(120deg,#eef3fb,#f8fafc);border:1px solid #dfe7f3;border-radius:18px;padding:16px 18px;margin-bottom:16px}
.pm-g{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px}
.pm-tot{font-size:13px;color:#475569;margin-top:10px}.pm-tot b{font-size:18px;color:#0f172a;margin-left:6px}
.pm-line{display:grid;grid-template-columns:minmax(110px,1.1fr) repeat(4,minmax(80px,1fr)) minmax(100px,1.1fr) auto;gap:10px;align-items:center;padding:10px 0;border-top:1px solid #eef1f6;font-size:13px}
.pm-line.h{border-top:0;padding-top:0;font-size:11px;font-weight:600;color:#94a3b8;text-transform:uppercase;letter-spacing:.5px}
.pm-line .on{font-weight:700;color:#0f172a}
.pm-tag{display:inline-block;font-size:10.5px;font-weight:600;padding:2px 9px;border-radius:99px;margin-left:6px}
.pm-up{background:#FEF3C7;color:#78350F}.pm-cur{background:#D1FAE5;color:#065F46}
.pm-hist{background:#f8fafc;border-radius:12px;padding:8px 12px;margin:2px 0 8px}
.pm-hist .pm-line{padding:7px 0}
.pm-none{color:#94a3b8;font-size:13px;padding:6px 0}
@media(max-width:820px){.pm-line{grid-template-columns:1fr 1fr}.pm-line.h{display:none}}
`

export default function PricingPage() {
  const [d, setD] = useState(null)
  const [form, setForm] = useState(null)
  const [open, setOpen] = useState({})
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const load = () => api.get('/pricing').then((r) => setD(r.data)).catch(() => setD(false))
  useEffect(() => { load() }, [])
  if (d === null) return <Layout title="PRICE MASTER"><Loading /></Layout>
  if (d === false) return <Layout title="PRICE MASTER"><div className="hint">Could not load the prices.</div></Layout>

  const total = form ? ['ex_showroom', 'rto', 'insurance', 'other_charges'].reduce((a, k) => a + Number(form[k] || 0), 0) : 0
  const save = async (e) => {
    e.preventDefault(); setMsg(null); setBusy(true)
    try {
      await api.post('/pricing', { ...form, model_id: Number(form.model_id), ex_showroom: Number(form.ex_showroom || 0), rto: Number(form.rto || 0),
        insurance: Number(form.insurance || 0), other_charges: Number(form.other_charges || 0) })
      setForm(null); setMsg({ ok: true, text: 'Price saved.' }); await load()
    } catch (er) { setMsg({ ok: false, text: errText(er) }) } finally { setBusy(false) }
  }
  const remove = async (p) => {
    if (!(await confirmDialog({ title: 'Remove this price?', message: `${p.model}${p.color ? ' · ' + p.color : ''} from ${fmtDate(p.effective_from)} will be removed. Older prices stay.`, confirmText: 'Remove', tone: 'danger' }))) return
    try { await api.post(`/pricing/${p.id}/remove`); setMsg({ ok: true, text: 'Price removed.' }); await load() } catch (er) { setMsg({ ok: false, text: errText(er) }) }
  }
  const F = (k, label, type = 'number', extra = {}) => (
    <div className="field" style={{ marginBottom: 0 }}><label>{label}</label>
      <input className="input" type={type} min={type === 'number' ? 0 : undefined} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} {...extra} /></div>)

  return (
    <Layout title="PRICE MASTER" sub="Quotations take their price from here">
      <style>{CSS}</style>
      <div className="pm-top">
        <p>Set the on-road price of each model. A new price starts from the date you choose; earlier quotations and bookings keep the price they were made at. A colour-specific price beats the “all colours” price.</p>
        {!form && <button type="button" className="btn btn-primary" onClick={() => { setMsg(null); setForm({ ...EMPTY, effective_from: todayIso() }) }}>+ Set a price</button>}
      </div>
      {msg && <div className="hint" style={{ marginBottom: 12, background: msg.ok ? '#e3f6ec' : 'var(--red-light)', color: msg.ok ? '#0f6b3a' : '#7a2318' }}>{msg.ok ? '✓ ' : '✕ '}{msg.text}</div>}

      {form && (
        <form className="pm-form" onSubmit={save}>
          <div style={{ fontWeight: 700, marginBottom: 10 }}>Set a price</div>
          <div className="pm-g">
            <div className="field" style={{ marginBottom: 0 }}><label>Model *</label>
              <select className="input" required value={form.model_id} onChange={(e) => setForm({ ...form, model_id: e.target.value })}>
                <option value="">Select model</option>{d.all_models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></div>
            {F('color', 'Colour (leave empty for all colours)', 'text')}
            {F('ex_showroom', 'Ex-showroom price (₹) *', 'number', { required: true })}
            {F('rto', 'RTO / road tax (₹)')}
            {F('insurance', 'Insurance (₹)')}
            {F('other_charges', 'Handling / other charges (₹)')}
            {F('effective_from', 'Starts from *', 'date', { required: true })}
            {F('note', 'Note (optional)', 'text')}
          </div>
          <div className="pm-tot">On-road price<b>{inr(total)}</b></div>
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <button className="btn btn-primary btn-sm" disabled={busy || !form.model_id || !form.ex_showroom}>Save price</button>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setForm(null)}>Cancel</button>
          </div>
        </form>)}

      {d.models.map((m) => (
        <div className="pm-card" key={m.model_id}>
          <h3>{m.model}</h3>
          {!m.lines.length ? (
            <div className="pm-none">No price set yet. <button type="button" className="hd-link btn btn-outline btn-sm" onClick={() => setForm({ ...EMPTY, model_id: String(m.model_id), effective_from: todayIso() })}>Set price</button></div>
          ) : (<>
            <div className="pm-line h"><span>Colour</span><span>Ex-showroom</span><span>RTO</span><span>Insurance</span><span>Other</span><span>On-road · from</span><span /></div>
            {m.lines.map((ln) => {
              const key = m.model_id + '|' + ln.color
              const cur = ln.current
              return (<Fragment key={key}>
                <div className="pm-line">
                  <span style={{ fontWeight: 600 }}>{ln.color || 'All colours'}</span>
                  {cur ? (<><span>{inr(cur.ex_showroom)}</span><span>{inr(cur.rto)}</span><span>{inr(cur.insurance)}</span><span>{inr(cur.other_charges)}</span>
                    <span><span className="on">{inr(cur.on_road)}</span><br /><span className="muted-note">from {fmtDate(cur.effective_from)}</span></span></>)
                    : (<><span className="muted-note" style={{ gridColumn: 'span 4' }}>Not started yet</span><span /></>)}
                  <span style={{ display: 'flex', gap: 6 }}>
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => setForm({ ...EMPTY, model_id: String(m.model_id), color: ln.color, effective_from: todayIso(),
                      ex_showroom: cur?.ex_showroom ?? '', rto: cur?.rto ?? '', insurance: cur?.insurance ?? '', other_charges: cur?.other_charges ?? '' })}>New price</button>
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => setOpen({ ...open, [key]: !open[key] })}>{open[key] ? 'Hide history' : `History (${ln.history.length})`}</button>
                  </span>
                </div>
                {ln.upcoming.map((u) => (
                  <div key={u.id} className="muted-note" style={{ padding: '0 0 6px' }}>
                    <span className="pm-tag pm-up">Upcoming</span> {inr(u.on_road)} from {fmtDate(u.effective_from)}
                    <button type="button" className="btn btn-outline btn-sm" style={{ marginLeft: 8 }} onClick={() => remove(u)}>Remove</button></div>))}
                {open[key] && (
                  <div className="pm-hist">
                    {ln.history.map((h) => (
                      <div key={h.id} className="pm-line">
                        <span>{fmtDate(h.effective_from)}{h.is_current && <span className="pm-tag pm-cur">In force</span>}{h.upcoming && <span className="pm-tag pm-up">Upcoming</span>}</span>
                        <span>{inr(h.ex_showroom)}</span><span>{inr(h.rto)}</span><span>{inr(h.insurance)}</span><span>{inr(h.other_charges)}</span>
                        <span><b>{inr(h.on_road)}</b><br /><span className="muted-note">{h.by || '—'}{h.note ? ' · ' + h.note : ''}</span></span>
                        <span><button type="button" className="btn btn-outline btn-sm" onClick={() => remove(h)}>Remove</button></span>
                      </div>))}
                  </div>)}
              </Fragment>)
            })}
          </>)}
        </div>))}
    </Layout>)
}
