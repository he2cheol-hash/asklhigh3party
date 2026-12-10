import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js'
import type { Action, PublicState } from './types'

/**
 * 실시간 연결.
 * - 진행자: "down" 채널로 상태를 뿌리고, "up" 채널에서 참가자 액션을 받는다.
 * - 참가자: "down" 채널을 구독하고, 액션은 "up" 채널로 REST 전송 (다른 참가자에게는 가지 않음).
 * - 진행자 이어받기: 새 폰이 "need"를 보내면, 참가자 폰들이 마지막으로 받은 상태를 다시 뿌려 준다.
 * Supabase 설정이 없으면 같은 브라우저 탭끼리만 통하는 로컬 모드(BroadcastChannel)로 돈다.
 */
export interface Transport {
  mode: 'supabase' | 'local'
  sendState(s: PublicState): void
  sendAction(a: Action): Promise<boolean>
  requestState(): void
  onState(cb: (s: PublicState) => void): void
  onNeedState(cb: () => void): void
  onAction(cb: (a: Action) => void): void
  onStatus(cb: (connected: boolean) => void): void
  close(): void
}

const URL_ = import.meta.env.VITE_SUPABASE_URL as string | undefined
const KEY = import.meta.env.VITE_SUPABASE_KEY as string | undefined

export function useLocalMode(): boolean {
  return !URL_ || !KEY || new URLSearchParams(location.search).has('local')
}

let client: SupabaseClient | null = null
function supa(): SupabaseClient {
  if (!client) client = createClient(URL_!, KEY!, { realtime: { params: { eventsPerSecond: 20 } } })
  return client
}

export function createTransport(code: string, role: 'host' | 'player'): Transport {
  return useLocalMode() ? localTransport(code, role) : supabaseTransport(code, role)
}

function supabaseTransport(code: string, role: 'host' | 'player'): Transport {
  const sb = supa()
  let stateCb: ((s: PublicState) => void) | null = null
  let needCb: (() => void) | null = null
  let actionCb: ((a: Action) => void) | null = null
  let statusCb: ((c: boolean) => void) | null = null

  const down: RealtimeChannel = sb.channel(`party-${code}`, { config: { broadcast: { self: false } } })
  const up: RealtimeChannel = sb.channel(`party-${code}-up`, { config: { broadcast: { self: false } } })

  // 진행자도 듣는다: 다른 폰이 진행을 이어받았는지 알기 위해
  down.on('broadcast', { event: 'state' }, (m) => stateCb?.(m.payload as PublicState))
  down.on('broadcast', { event: 'need' }, () => needCb?.())
  down.subscribe((status) => statusCb?.(status === 'SUBSCRIBED'))
  if (role === 'host') {
    up.on('broadcast', { event: 'action' }, (m) => actionCb?.(m.payload as Action))
    up.subscribe((status) => statusCb?.(status === 'SUBSCRIBED'))
  }

  return {
    mode: 'supabase',
    sendState(s) {
      void down.send({ type: 'broadcast', event: 'state', payload: s })
    },
    async sendAction(a) {
      try {
        await up.httpSend('action', a)
        return true
      } catch {
        return false
      }
    },
    requestState() {
      void down.send({ type: 'broadcast', event: 'need', payload: {} })
    },
    onState(cb) {
      stateCb = cb
    },
    onNeedState(cb) {
      needCb = cb
    },
    onAction(cb) {
      actionCb = cb
    },
    onStatus(cb) {
      statusCb = cb
    },
    close() {
      void sb.removeChannel(down)
      void sb.removeChannel(up)
    },
  }
}

function localTransport(code: string, role: 'host' | 'player'): Transport {
  const down = new BroadcastChannel(`party-${code}`)
  const up = new BroadcastChannel(`party-${code}-up`)
  let stateCb: ((s: PublicState) => void) | null = null
  let needCb: (() => void) | null = null
  down.onmessage = (e) => {
    if (e.data && e.data.__need) needCb?.()
    else stateCb?.(e.data as PublicState)
  }
  return {
    mode: 'local',
    sendState(s) {
      down.postMessage(s)
    },
    async sendAction(a) {
      up.postMessage(a)
      return true
    },
    requestState() {
      down.postMessage({ __need: true })
    },
    onState(cb) {
      stateCb = cb
    },
    onNeedState(cb) {
      needCb = cb
    },
    onAction(cb) {
      if (role === 'host') up.onmessage = (e) => cb(e.data as Action)
    },
    onStatus(cb) {
      setTimeout(() => cb(true), 0)
    },
    close() {
      down.close()
      up.close()
    },
  }
}
