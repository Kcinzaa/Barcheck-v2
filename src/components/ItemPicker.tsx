import { useMemo, useState } from 'react'
import type { Item } from '../types'

interface Props {
  items: Item[]
  onPick: (it: Item) => void
  placeholder?: string
  showStock?: boolean
}

/** ช่องค้นหาสินค้า (ชื่อ / รหัส / หมวด) */
export default function ItemPicker({ items, onPick, placeholder, showStock }: Props) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [hi, setHi] = useState(0)

  const matches = useMemo(() => {
    const s = q.trim().toLowerCase()
    if (!s) return []
    return items.filter((i) => i.active && (i.code.toLowerCase().includes(s) || i.name.toLowerCase().includes(s) || i.grp.toLowerCase().includes(s))).slice(0, 15)
  }, [q, items])

  const pick = (it: Item) => { onPick(it); setQ(''); setOpen(false); setHi(0) }

  return (
    <div className="search-wrap">
      <input
        className="input" value={q} placeholder={placeholder || 'พิมพ์ชื่อสินค้า หรือรหัส...'} autoComplete="off"
        onChange={(e) => { setQ(e.target.value); setOpen(true); setHi(0) }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (!matches.length) return
          if (e.key === 'ArrowDown') { e.preventDefault(); setHi((hi + 1) % matches.length) }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((hi - 1 + matches.length) % matches.length) }
          else if (e.key === 'Enter') { e.preventDefault(); pick(matches[hi]) }
        }}
      />
      {open && q.trim() && (
        <div className="search-results">
          {matches.length === 0 && <div className="search-item muted">ไม่พบรายการสินค้า</div>}
          {matches.map((it, idx) => (
            <div key={it.code} className={'search-item' + (idx === hi ? ' hl' : '')} onMouseDown={() => pick(it)}>
              <div>
                <b>{it.name}</b>
                <div className="muted small">{it.code} · {it.grp} · {it.unit}</div>
              </div>
              {showStock && <span className={'badge ' + (it.soh > 0 ? 'ok' : 'err')}>คลัง: {it.soh}</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
