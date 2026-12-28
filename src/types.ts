export type Role = 'staff' | 'supervisor' | 'admin'

export interface Bar { id: string; code: string; name: string; sort: number }
export interface Profile { id: string; username: string; full_name: string; role: Role; bar_id: string | null; active: boolean }
export interface Item {
  code: string; grp: string; name: string; unit: string
  size: number; cost: number; price: number; soh: number; active: boolean
}
export interface Requisition {
  id: string; req_date: string; bar_id: string; item_code: string; qty: number
  batch_id: string; doc_no: string; approver: string; issuer: string
  created_by: string; created_at: string
}
export interface Barcheck {
  id: string; check_date: string; bar_id: string; item_code: string
  open_qty: number; req_qty: number; spoil_qty: number; sale_qty: number
  phys_qty: number | null; close_qty: number; spoil_reason?: string | null; created_by: string; created_at: string
}
export interface StockMovement { id: string; item_code: string; kind: 'receive' | 'writeoff' | 'adjust'; qty: number; note: string; created_by: string; created_at: string }

/** Book / ใบเบิกรอเซ็นรับ (Booked Transfer) — lines.rep = ชื่อรายการใน BAR REPORT ที่ใช้เทียบ Par Stock (Max) */
export interface BookLine { code: string; name: string; qty: number; unit: string; rep?: string }
export interface TransferBook {
  id: string; bar_id: string; book_date: string; ref_no: string; source: string; requisition_batch: string | null
  lines: BookLine[]; status: 'booked' | 'received'; received_by: string | null; received_at: string | null
  signature?: string | null; received_lines?: { code: string; name: string; sent: number; recv: number }[] | null; receive_note?: string | null
  created_by: string; created_at: string
}
