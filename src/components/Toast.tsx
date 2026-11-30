import { useEffect, useState } from 'react'

let push: (m: string, err?: boolean) => void = () => {}
export const toast = (m: string, err = false) => push(m, err)

export function ToastHost() {
  const [t, setT] = useState<{ m: string; err: boolean } | null>(null)
  useEffect(() => {
    let timer: number
    push = (m, err = false) => { setT({ m, err }); clearTimeout(timer); timer = window.setTimeout(() => setT(null), 3200) }
  }, [])
  return t ? <div className={'toast show' + (t.err ? ' err' : '')}>{t.m}</div> : null
}
