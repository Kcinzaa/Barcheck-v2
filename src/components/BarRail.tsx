import type { Bar } from '../types'
import Icon from './Icon'

export interface BarStatus { req: number; chk: number }

/** รายชื่อ 12 บาร์แบบแถบข้าง (เห็นตลอด ไม่ต้องเลื่อนหา) — มือถือเป็นแถวเลื่อนแนวนอน */
export default function BarRail({ bars, value, onChange, status }: { bars: Bar[]; value: string; onChange: (id: string) => void; status: Record<string, BarStatus> }) {
  return (
    <aside className="rail no-print">
      <div className="rail-title"><Icon name="pin" size={14} /> เลือกบาร์</div>
      <div className="rail-list">
        {bars.map((b) => {
          const s = status[b.id] || { req: 0, chk: 0 }
          return (
            <button key={b.id} className={'rail-item' + (b.id === value ? ' on' : '')} onClick={() => onChange(b.id)}>
              <span className="rail-code">{b.code.replace('BAR-', '')}</span>
              <span className="rail-name">{b.name}</span>
              <span className="rail-dots">
                <i className={s.req ? 'on' : ''} title={s.req ? `เบิกแล้ว ${s.req} รายการ` : 'ยังไม่เบิก'} />
                <i className={s.chk ? 'on chk' : ''} title={s.chk ? 'เช็คสต็อกแล้ว' : 'ยังไม่เช็คสต็อก'} />
              </span>
            </button>
          )
        })}
      </div>
      <div className="rail-legend"><span><i className="on" /> เบิกแล้ว</span><span><i className="on chk" /> เช็คแล้ว</span></div>
    </aside>
  )
}
