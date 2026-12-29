import type { IconName } from '../components/Icon'
import type { Role } from '../types'

export type PageId = 'dashboard' | 'req' | 'check' | 'report' | 'produce' | 'compare' | 'soh' | 'par' | 'cost' | 'history' | 'stock' | 'print' | 'users'
export type NavGroup = 'work' | 'sup' | 'sys'

export interface NavPage {
  id: PageId
  label: string
  /** ชื่อสั้นสำหรับเมนูล่างบนมือถือ */
  short: string
  /** คำอธิบายใต้หัวข้อหน้า (เว้นว่างถ้าหน้านั้นมีคำอธิบายของตัวเอง) */
  sub: string
  icon: IconName
  group: NavGroup
  roles: Role[]
  /** หน้าที่ต้องเลือกบาร์ก่อน — เลือกจากในหน้าเอง */
  needsBar?: boolean
}

export const GROUP_LABEL: Record<NavGroup, string> = { work: 'งานประจำบาร์', sup: 'ผู้ดูแล', sys: 'ระบบ' }

/** เมนูทั้งหมดของระบบ เรียงตามลำดับที่แสดงในแถบเมนูด้านซ้าย */
export const PAGES: NavPage[] = [
  { id: 'req', label: 'เบิกของบาร์', short: 'เบิกของ', sub: 'เลือกสินค้าจากคลังเข้าบาร์ แล้วส่งใบเบิก', icon: 'box', group: 'work', roles: ['staff', 'admin'], needsBar: true },
  { id: 'check', label: 'เช็คสต็อก', short: 'เช็คสต็อก', sub: 'นับของจริงเทียบกับยอดในระบบ แล้วส่งผลประจำวัน', icon: 'clipboard', group: 'work', roles: ['staff', 'admin'], needsBar: true },
  { id: 'report', label: 'BAR REPORT', short: 'Bar Report', sub: 'รายงานบาร์ประจำวันตามแบบฟอร์มกระดาษ พิมพ์ได้', icon: 'file', group: 'work', roles: ['staff', 'supervisor', 'admin'], needsBar: true },
  { id: 'produce', label: 'ผลไม้และวัตถุดิบสด', short: 'ผลไม้', sub: 'รายงานผลไม้ น้ำผลไม้ ผัก วัตถุดิบสด พร้อม Par Stock ของแต่ละเอาท์เล็ต', icon: 'layers', group: 'work', roles: ['staff', 'supervisor', 'admin'], needsBar: true },
  { id: 'dashboard', label: 'แดชบอร์ดภาพรวม', short: 'แดชบอร์ด', sub: 'ข้อมูลทั้งระบบทุกบาร์ในหน้าเดียว — เบิกของ เช็คสต็อก BAR REPORT Book และคลัง', icon: 'dashboard', group: 'sup', roles: ['supervisor', 'admin'] },
  { id: 'compare', label: 'เปรียบเทียบยอดเบิก', short: 'เปรียบเทียบ', sub: '', icon: 'compare', group: 'sup', roles: ['supervisor', 'admin'] },
  { id: 'cost', label: 'ต้นทุนรายเดือน', short: 'ต้นทุน', sub: 'เทียบต้นทุน ยอดขาย ของเสีย และส่วนต่างของแต่ละบาร์', icon: 'chart', group: 'sup', roles: ['supervisor', 'admin'] },
  { id: 'soh', label: 'ยอดคงเหลือบาร์ (SOH)', short: 'SOH', sub: 'ยอดคงเหลือทางบัญชีจากรายงาน SOH Control แยกตามบาร์', icon: 'file', group: 'sup', roles: ['supervisor', 'admin'] },
  { id: 'stock', label: 'คลังสินค้า', short: 'คลัง', sub: '', icon: 'warehouse', group: 'sup', roles: ['supervisor', 'admin'] },
  { id: 'print', label: 'พิมพ์เอกสาร', short: 'พิมพ์', sub: '', icon: 'printer', group: 'sup', roles: ['supervisor', 'admin'] },
  { id: 'par', label: 'ตั้งค่า Par', short: 'Par', sub: 'จำนวนที่แต่ละบาร์ควรมี ใช้กับ "เติมตาม Par" และการแจ้งเตือน', icon: 'layers', group: 'sys', roles: ['admin'] },
  { id: 'history', label: 'ประวัติการแก้ไข', short: 'ประวัติ', sub: 'ใครแก้อะไร เมื่อไหร่', icon: 'clock', group: 'sys', roles: ['supervisor', 'admin'] },
  { id: 'users', label: 'ผู้ใช้งาน / สำรองข้อมูล', short: 'ผู้ใช้', sub: '', icon: 'users', group: 'sys', roles: ['admin'] },
]

/** เมนูล่างบนมือถือ: ปุ่มหลักของแต่ละบทบาท (ที่เหลืออยู่ใน "เพิ่มเติม") */
export const MOBILE_PRIMARY: Record<Role, PageId[]> = {
  staff: ['req', 'check', 'report', 'produce'],
  supervisor: ['dashboard', 'stock', 'report', 'compare'],
  admin: ['req', 'check', 'report', 'dashboard'],
}

export const DEFAULT_PAGE: Record<Role, PageId> = { staff: 'req', supervisor: 'dashboard', admin: 'req' }

export const pagesFor = (role: Role | undefined) => (role ? PAGES.filter((p) => p.roles.includes(role)) : [])
