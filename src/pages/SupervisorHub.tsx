import { useState } from 'react'
import Icon, { type IconName } from '../components/Icon'
import { useApp } from '../lib/data'
import Compare from './Compare'
import PrintDocs from './PrintDocs'
import Stock from './Stock'
import Supervisor from './Supervisor'
import Users from './Users'

type Tab = 'overview' | 'compare' | 'stock' | 'print' | 'users'
const TABS: { id: Tab; icon: IconName; label: string; adminOnly?: boolean }[] = [
  { id: 'overview', icon: 'chart', label: 'ภาพรวมและสรุปยอดขาย' },
  { id: 'compare', icon: 'compare', label: 'เปรียบเทียบยอดเบิก' },
  { id: 'stock', icon: 'warehouse', label: 'คลังสินค้า' },
  { id: 'print', icon: 'printer', label: 'พิมพ์เอกสาร' },
  { id: 'users', icon: 'users', label: 'ผู้ใช้งาน / สำรองข้อมูล', adminOnly: true },
]

/** ส่วนของผู้ดูแลทั้งหมดรวมอยู่ที่เดียว แยกเป็นแท็บย่อย (เหมือนแถบเมนูของระบบเดิม) */
export default function SupervisorHub() {
  const { profile } = useApp()
  const isAdmin = profile?.role === 'admin'
  const tabs = TABS.filter((t) => !t.adminOnly || isAdmin)
  const [tab, setTab] = useState<Tab>('overview')
  return (
    <>
      <nav className="hub-tabs no-print">
        {tabs.map((t) => (
          <button key={t.id} className={t.id === tab ? 'on' : ''} onClick={() => setTab(t.id)}><Icon name={t.icon} size={16} />{t.label}</button>
        ))}
      </nav>
      {tab === 'overview' && <Supervisor />}
      {tab === 'compare' && <Compare />}
      {tab === 'stock' && <Stock editable={isAdmin} />}
      {tab === 'print' && <PrintDocs />}
      {tab === 'users' && isAdmin && <Users />}
    </>
  )
}
