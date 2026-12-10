import { useCallback, useEffect, useRef, useState } from 'react'
import { uid } from './engine'
import { createTransport, type Transport } from './transport'
import type { Action, PublicState, Role } from './types'

export interface Me {
  id: string
  name: string
  role: Role
}

const ME_KEY = 'party-me'

export function loadMe(): Me {
  try {
    const raw = localStorage.getItem(ME_KEY)
    if (raw) return JSON.parse(raw) as Me
  } catch {
    /* 무시 */
  }
  const me: Me = { id: uid(), name: '', role: 'student' }
  localStorage.setItem(ME_KEY, JSON.stringify(me))
  return me
}

export function saveMe(me: Me) {
  localStorage.setItem(ME_KEY, JSON.stringify(me))
}

/** 참가자·TV 화면: 진행자가 보내는 상태를 받고, 액션을 보낸다 */
export function useParty(code: string) {
  const [state, setState] = useState<PublicState | null>(null)
  const [connected, setConnected] = useState(false)
  const t = useRef<Transport | null>(null)
  const latest = useRef<PublicState | null>(null)

  useEffect(() => {
    const tr = createTransport(code, 'player')
    t.current = tr
    tr.onStatus(setConnected)
    // 새 진행자 폰이 상태를 요청하면, 받아 둔 마지막 상태를 대신 전해 준다 (몰리지 않게 조금씩 늦춰서)
    tr.onNeedState(() => {
      window.setTimeout(() => {
        if (latest.current) tr.sendState(latest.current)
      }, Math.random() * 1500)
    })
    tr.onState((s) =>
      setState((prev) => {
        if (!prev) {
          latest.current = s
          return s
        }
        // 진행자가 바뀌면(epoch가 커지면) 새 진행자만 따른다
        const next =
          (s.epoch ?? 0) !== (prev.epoch ?? 0) ? ((s.epoch ?? 0) > (prev.epoch ?? 0) ? s : prev) : s.rev >= prev.rev ? s : prev
        latest.current = next
        return next
      }),
    )
    return () => {
      tr.close()
      t.current = null
    }
  }, [code])

  const send = useCallback(async (a: Action) => (await t.current?.sendAction(a)) ?? false, [])
  const requestState = useCallback(() => t.current?.requestState(), [])

  return { state, connected, send, requestState }
}
