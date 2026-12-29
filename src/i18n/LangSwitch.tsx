import { useSyncExternalStore } from 'react'
import { getLang, onLang, setLang } from './core'

export const useLang = () => useSyncExternalStore(onLang, getLang)

export default function LangSwitch() {
  const lang = useLang()
  return (
    <div className="lang-switch" role="group" aria-label="Language">
      {(['th', 'en'] as const).map((l) => <button key={l} type="button" aria-pressed={lang === l} onClick={() => setLang(l)}>{l.toUpperCase()}</button>)}
    </div>
  )
}
