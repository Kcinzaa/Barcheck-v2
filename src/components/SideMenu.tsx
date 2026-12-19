import Icon from './Icon'
import { ResortArt } from './Art'
import { GROUP_LABEL, type NavGroup, type NavPage, type PageId } from '../lib/nav'

/** เมนูด้านซ้าย (เดสก์ท็อป): จัดกลุ่ม งานประจำบาร์ / ผู้ดูแล / ระบบ ตามสิทธิ์ของผู้ใช้ */
export default function SideMenu({ pages, page, onGo }: { pages: NavPage[]; page: PageId; onGo: (id: PageId) => void }) {
  const groups = (['work', 'sup', 'sys'] as NavGroup[]).filter((g) => pages.some((p) => p.group === g))
  return (
    <aside className="nv no-print" aria-label="เมนูหลัก">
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
      <div className="nv-foot" aria-hidden>
        <ResortArt />
        <b>Katathani</b><span>Collection of Resorts</span>
      </div>
    </aside>
  )
}
