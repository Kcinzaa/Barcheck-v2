import { useState } from 'react'
import type { Bar } from '../types'
import Icon from './Icon'
import Sheet from './Sheet'

/** จำนวนรายการที่ทำแล้วของแต่ละบาร์ในวันที่เลือก: เบิกของ / เช็คสต็อก / BAR REPORT */
export interface BarStatus { req: number; chk: number; rep: number }
export type BarKind = 'req' | 'check' | 'report'

const KIND: Record<BarKind, keyof BarStatus> = { req: 'req', check: 'chk', report: 'rep' }

const TASK_LABEL: Record<BarKind, { done: string; todo: string }> = {
  req: { done: 'เบิกแล้ว', todo: 'ยังไม่เบิก' },
  check: { done: 'เช็คแล้ว', todo: 'ยังไม่เช็ค' },
  report: { done: 'กรอกแล้ว', todo: 'ยังไม่กรอก' },
}

/** เลือกบาร์: ปุ่มใหญ่ 12 บาร์ แต่ละปุ่มบอกสถานะของงานในหน้านี้อย่างเดียว (ทำแล้ว / ยังไม่ทำ) */
function StatusList({ bars, value, status, kind, onPick }: { bars: Bar[]; value: string; status: Record<string, BarStatus>; kind: BarKind; onPick: (id: string) => void }) {
  const t = TASK_LABEL[kind]
  return (
    <div className="bp">
      {bars.map((b) => {
        const n = status[b.id]?.[KIND[kind]] || 0
        return (
          <button key={b.id} className={'bp-item' + (n ? ' done' : '') + (b.id === value ? ' on' : '')} onClick={() => onPick(b.id)}>
            <span className="bp-top"><small>{b.code}</small>{b.id === value && <em>เลือกอยู่</em>}</span>
            <b>{b.name}</b>
            <span className="bp-st">{n ? <><Icon name="check" size={13} /> {t.done} {n}</> : <><i />{t.todo}</>}</span>
          </button>
        )
      })}
    </div>
  )
}

const COLS: { kind: BarKind; label: string }[] = [{ kind: 'req', label: 'เบิกของ' }, { kind: 'check', label: 'เช็คสต็อก' }, { kind: 'report', label: 'BAR REPORT' }]

/** ดูสถานะทุกบาร์ (อ่านอย่างเดียว) — แยกจากการเลือกบาร์ */
function StatusOverview({ bars, status, kind }: { bars: Bar[]; status: Record<string, BarStatus>; kind: BarKind }) {
  const [only, setOnly] = useState<'all' | 'todo'>('all')
  const cnt = (id: string, k: BarKind) => status[id]?.[KIND[k]] || 0
  const todo = bars.filter((b) => cnt(b.id, kind) === 0).length
  const list = only === 'todo' ? bars.filter((b) => cnt(b.id, kind) === 0) : bars
  return (
    <div className="bs2">
      <div className="bs2-sum">
        {COLS.map((c) => {
          const d = bars.filter((b) => cnt(b.id, c.kind) > 0).length
          const pct = bars.length ? (d / bars.length) * 100 : 0
          return (
            <div key={c.kind} className={'bs2-stat' + (c.kind === kind ? ' cur' : '') + (d === bars.length && d > 0 ? ' all' : '')}>
              <span>{c.label}</span>
              <b>{d}<small>/{bars.length}</small></b>
              <i><u style={{ width: pct + '%' }} /></i>
            </div>
          )
        })}
      </div>
      <div className="bs2-filter">
        <button className={only === 'all' ? 'on' : ''} onClick={() => setOnly('all')}>ทุกบาร์ {bars.length}</button>
        <button className={only === 'todo' ? 'on' : ''} onClick={() => setOnly('todo')}>ยังไม่ได้{kind === 'req' ? 'เบิก' : kind === 'check' ? 'เช็ค' : 'กรอก'} {todo}</button>
      </div>
      <div className="bs2-head"><span>บาร์</span>{COLS.map((c) => <span key={c.kind} className={c.kind === kind ? 'cur' : ''}>{c.label}</span>)}</div>
      <div className="bs2-list">
        {list.length === 0 && <div className="bs2-empty"><Icon name="check" size={18} /> ทำครบทุกบาร์แล้ว</div>}
        {list.map((b) => (
          <div key={b.id} className="bs2-row static">
            <span className="bs2-name"><b>{b.name}</b><small>{b.code}</small></span>
            {COLS.map((c) => {
              const n = cnt(b.id, c.kind)
              return <span key={c.kind} className={'bs2-badge' + (n ? ' done' : c.kind === kind ? ' wait' : '')}>{n ? <><Icon name="check" size={12} /> {n}</> : c.kind === kind ? 'รอทำ' : '—'}</span>
            })}
          </div>
        ))}
      </div>
    </div>
  )
}

/**
 * เลือกบาร์จาก "ในหน้า": การ์ดบาร์ปัจจุบัน + ปุ่มดูสถานะทุกบาร์ (ทำแล้ว x/12) เปิดตารางสถานะให้เลือกบาร์
 * ยังไม่เลือกบาร์ → แสดงตารางสถานะในหน้าเลย
 */
export default function BarSwitcher({ bars, value, status, kind, onChange }: { bars: Bar[]; value: string; status: Record<string, BarStatus>; kind: BarKind; onChange: (id: string) => void }) {
  const [open, setOpen] = useState(false)
  const [stat, setStat] = useState(false)
  const bar = bars.find((b) => b.id === value)
  const key = KIND[kind]
  const doneCount = bars.filter((b) => (status[b.id]?.[key] || 0) > 0).length
  const label = kind === 'req' ? 'เบิกของ' : kind === 'check' ? 'เช็คสต็อก' : 'กรอก REPORT '

  if (!bar) {
    return (
      <section className="pick-first no-print">
        <div className="pick-first-head">
          <span className="chip-ico"><Icon name="pin" size={18} /></span>
          <div><h2>เลือกบาร์ที่ปฏิบัติงาน</h2><p>แตะบาร์ที่คุณประจำอยู่ · {label} แล้ว {doneCount}/{bars.length} บาร์</p></div>
        </div>
        <StatusList bars={bars} value="" status={status} kind={kind} onPick={onChange} />
      </section>
    )
  }

  const s = status[bar.id] || { req: 0, chk: 0, rep: 0 }
  const tasks: { kind: BarKind; label: string; icon: 'box' | 'clipboard' | 'file'; n: number }[] = [
    { kind: 'req', label: 'เบิกของ', icon: 'box', n: s.req },
    { kind: 'check', label: 'เช็คสต็อก', icon: 'clipboard', n: s.chk },
    { kind: 'report', label: 'BAR REPORT', icon: 'file', n: s.rep },
  ]
  const pct = bars.length ? Math.round((doneCount / bars.length) * 100) : 0
  return (
    <>
      <div className="bh no-print">
        <button className="bh-id" onClick={() => setOpen(true)} aria-label="เปลี่ยนบาร์">
          <span className="bh-code"><Icon name="pin" size={13} /> {bar.code}</span>
          <b>{bar.name}</b>
          <span className="bh-change">เปลี่ยนบาร์ <Icon name="chevron" size={14} /></span>
        </button>
        <div className="bh-tasks">
          {tasks.map((t) => (
            <div key={t.kind} className={'bh-task' + (t.n ? ' done' : '') + (t.kind === kind ? ' cur' : '')}>
              <span className="bh-ti">{t.n ? <Icon name="check" size={16} /> : <Icon name={t.icon} size={16} />}</span>
              <span className="bh-tt"><small>{t.label}</small><b>{t.n ? `${t.n} รายการ` : 'ยังไม่ได้ทำ'}</b></span>
            </div>
          ))}
        </div>
        <button className={'bh-all' + (doneCount === bars.length ? ' all' : '')} onClick={() => setStat(true)} aria-label="ดูสถานะทุกบาร์">
          <span className="bh-ring" style={{ ['--p' as string]: pct + '%' }}><i>{doneCount}<small>/{bars.length}</small></i></span>
          <span className="bh-at"><b>{label}แล้ว</b><small>ดูสถานะทุกบาร์ <Icon name="chevron" size={13} /></small></span>
        </button>
      </div>
      <Sheet open={stat} title="สถานะทุกบาร์ (วันที่เลือก)" onClose={() => setStat(false)}>
        <StatusOverview bars={bars} status={status} kind={kind} />
      </Sheet>
      <Sheet open={open} title={`เลือกบาร์ · ${label}แล้ว ${doneCount}/${bars.length}`} onClose={() => setOpen(false)}>
        <StatusList bars={bars} value={value} status={status} kind={kind} onPick={(id) => { onChange(id); setOpen(false) }} />
      </Sheet>
    </>
  )
}
