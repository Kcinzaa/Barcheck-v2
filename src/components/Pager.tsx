import Select from './Select'
import Icon from './Icon'

interface Props { total: number; page: number; size: number; onPage: (p: number) => void; onSize: (s: number) => void; sizes?: number[] }

/** แบ่งหน้าตาราง: แสดงช่วงที่เห็น เลือกจำนวนต่อหน้า และเลขหน้า */
export default function Pager({ total, page, size, onPage, onSize, sizes = [25, 50, 100] }: Props) {
  const pages = Math.max(1, Math.ceil(total / size))
  const cur = Math.min(page, pages)
  const from = total === 0 ? 0 : (cur - 1) * size + 1
  const to = Math.min(total, cur * size)

  // เลขหน้าแบบย่อ: 1 … 4 5 6 … 12
  const nums: (number | '…')[] = []
  for (let p = 1; p <= pages; p++) {
    if (p === 1 || p === pages || Math.abs(p - cur) <= 1) nums.push(p)
    else if (nums[nums.length - 1] !== '…') nums.push('…')
  }

  return (
    <div className="pager no-print">
      <span className="muted small">แสดง {from}–{to} จาก {total} รายการ</span>
      <label className="sel-label">ต่อหน้า
        <Select value={size} onChange={(v) => { onSize(v); onPage(1) }} minWidth={90} options={sizes.map((x) => ({ value: x, label: String(x) }))} />
      </label>
      <div className="pager-nav">
        <button disabled={cur <= 1} onClick={() => onPage(cur - 1)} aria-label="หน้าก่อนหน้า"><Icon name="left" size={15} /></button>
        {nums.map((n, i) => n === '…' ? <span key={'e' + i} className="pager-gap">…</span>
          : <button key={n} className={n === cur ? 'on' : ''} onClick={() => onPage(n)}>{n}</button>)}
        <button disabled={cur >= pages} onClick={() => onPage(cur + 1)} aria-label="หน้าถัดไป"><Icon name="right" size={15} /></button>
      </div>
    </div>
  )
}
