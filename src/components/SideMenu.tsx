import Icon from './Icon'
import { Logo } from './ui'
import { GROUP_LABEL, type NavGroup, type NavPage, type PageId } from '../lib/nav'

/** เมนูด้านซ้าย (เดสก์ท็อป): จัดกลุ่ม งานประจำบาร์ / ผู้ดูแล / ระบบ ตามสิทธิ์ของผู้ใช้ */
export default function SideMenu({ pages, page, onGo, name, roleLabel, initial, onPassword, onLogout }: {
  pages: NavPage[]; page: PageId; onGo: (id: PageId) => void
  name: string; roleLabel: string; initial: string; onPassword: () => void; onLogout: () => void
}) {
  const groups = (['work', 'sup', 'sys'] as NavGroup[]).filter((g) => pages.some((p) => p.group === g))
  return (
    <aside className="nv no-print" aria-label="เมนูหลัก">
      <div className="nv-brand"><Logo size={36} /><div><b>Barcheck</b><span>KATATHANI PHUKET BEACH RESORT</span></div></div>
      <nav className="nv-nav">
        {groups.map((g) => (
          <div className="nv-group" key={g}>
            <div className="nv-label">{GROUP_LABEL[g]}</div>
            {pages.filter((p) => p.group === g).map((p) => (
              <button key={p.id} className={'nv-item' + (p.id === page ? ' on' : '')} onClick={() => onGo(p.id)} aria-current={p.id === page ? 'page' : undefined}>
                <Icon name={p.icon} size={20} /><span>{p.label}</span>
              </button>
            ))}
          </div>
        ))}
      </nav>
      <div className="nv-foot">
        <div className="avatar" aria-hidden>{initial}</div>
        <div className="nv-user"><b>{name}</b><span>{roleLabel}</span></div>
        <button className="icon-btn" title="เปลี่ยนรหัสผ่าน" onClick={onPassword}><Icon name="key" size={17} /></button>
        <button className="icon-btn" title="ออกจากระบบ" onClick={onLogout}><Icon name="logout" size={17} /></button>
      </div>
    </aside>
  )
}
