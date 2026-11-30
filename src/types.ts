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
  phys_qty: number | null; close_qty: number; created_by: string; created_at: string
}
export interface StockMovement { id: string; item_code: string; kind: 'receive' | 'writeoff' | 'adjust'; qty: number; note: string; created_by: string; created_at: string }
