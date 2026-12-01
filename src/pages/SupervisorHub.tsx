import { useState } from 'react'
import Icon, { type IconName } from '../components/Icon'
import { useApp } from '../lib/data'
import Compare from './Compare'
import PrintDocs from './PrintDocs'
import Stock from './Stock'
import Supervisor from './Supervisor'
import Users from './Users'

export type HubTab = 'overview' | 'compare' | 'stock' | 'print' | 'users'
export const HUB_TABS: { id: HubTab; icon: IconName; label: string; short: string; adminOnly?: boolean }[] = [
  { id: 'overview', icon: 'chart', label: 'ภาพรวมและสรุปยอดขาย', short: 'ภาพรวม' },
  { id: 'compare', icon: 'compare', label: 'เปรียบเทียบยอดเบิก', short: 'เปรียบเทียบ' },
  { id: 'stock', icon: 'warehouse', label: 'คลังสินค้า', short: 'คลัง' },
  { id: 'print', icon: 'printer', label: 'พิมพ์เอกสาร', short: 'พิมพ์' },
  { id: 'users', icon: 'users', label: 'ผู้ใช้งาน / สำรองข้อมูล', short: 'ผู้ใช้', adminOnly: true },
]

/** ส่วนของผู้ดูแลทั้งหมดรวมอยู่ที่เดียว แยกเป็นแท็บย่อย — เดสก์ท็อปใช้แถบแท็บ มือถือใช้เมนูล่าง (ควบคุมจาก App ผ่าน tab/onTab) */
export default function SupervisorHub({ tab: tabProp, onTab }: { tab?: HubTab; onTab?: (t: HubTab) => void }) {
  const { profile } = useApp()
  const isAdmin = profile?.role === 'admin'
  const tabs = HUB_TABS.filter((t) => !t.adminOnly || isAdmin)
  const [own, setOwn] = useState<HubTab>('overview')
  const tab = tabProp ?? own
  const setTab = (t: HubTab) => (onTab ? onTab(t) : setOwn(t))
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
