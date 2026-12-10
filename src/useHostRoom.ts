import { useCallback, useEffect, useRef, useState } from 'react'
import { BOT_NAMES, BOT_WORDS } from './content'
import { addPlayer, autoAdvance, handleAction, newRoom, submitKey, toPublic, uid } from './engine'
import { createTransport, type Transport } from './transport'
import type { Action, Room } from './types'

const storeKey = (code: string) => `party-room-${code}`

function load(code: string): Room | null {
  try {
    const raw = localStorage.getItem(storeKey(code))
    return raw ? (JSON.parse(raw) as Room) : null
  } catch {
    return null
  }
}

export function useHostRoom(code: string, allowBots: boolean) {
  const roomRef = useRef<Room>(load(code) ?? newRoom(code))
  const [room, setRoom] = useState<Room>(roomRef.current)
  const [connected, setConnected] = useState(false)
  /** 다른 폰이 이 방의 진행을 이어받음 → 이 폰은 더 이상 상태를 보내지 않는다 */
  const [superseded, setSuperseded] = useState(false)
  const supersededRef = useRef(false)
  const transport = useRef<Transport | null>(null)
  const lastSent = useRef(0)
  const timer = useRef<number | null>(null)

  const flush = useCallback(() => {
    if (timer.current != null) window.clearTimeout(timer.current)
    timer.current = null
    if (supersededRef.current) return
    lastSent.current = Date.now()
    transport.current?.sendState(toPublic(roomRef.current))
  }, [])

  const schedule = useCallback(() => {
    if (timer.current != null) return
    const g = roomRef.current.game
    const gap = g?.kind === 'race' && g.phase === 'play' ? 500 : 300
    timer.current = window.setTimeout(flush, Math.max(0, lastSent.current + gap - Date.now()))
  }, [flush])

  /** 방 상태를 바꾸는 유일한 통로. fn이 false를 돌려주면 변경 없음 */
  const mutate = useCallback(
    (fn: (r: Room) => void | boolean) => {
      if (supersededRef.current) return
      const draft = structuredClone(roomRef.current)
      if (fn(draft) === false) return
      draft.rev += 1
      roomRef.current = draft
      try {
        localStorage.setItem(storeKey(code), JSON.stringify(draft))
      } catch {
        /* 저장 공간 부족 등은 무시 */
      }
      setRoom(draft)
      schedule()
    },
    [code, schedule],
  )

  useEffect(() => {
    const t = createTransport(code, 'host')
    transport.current = t
    t.onStatus((c) => {
      setConnected(c)
      if (c) flush()
    })
    t.onAction((a: Action) => {
      if (!supersededRef.current) mutate((r) => handleAction(r, a))
    })
    t.onState((s) => {
      if ((s.epoch ?? 0) > (roomRef.current.epoch ?? 0)) {
        supersededRef.current = true
        setSuperseded(true)
      }
    })
    localStorage.setItem('party-last-host', code)
    return () => {
      t.close()
      transport.current = null
    }
  }, [code, mutate, flush])

  // 3초마다: 접속 상태 갱신 + 늦게 들어온 사람을 위해 전체 상태 다시 보내기
  useEffect(() => {
    const id = window.setInterval(() => {
      // mutate가 전송을 예약하므로 여기서 따로 flush하지 않는다 (예전엔 3초마다 두 번씩 나갔음)
      mutate((r) => {
        autoAdvance(r)
      })
    }, 3000)
    return () => window.clearInterval(id)
  }, [mutate, flush])

  // 테스트용 봇
  useEffect(() => {
    if (!allowBots) return
    const id = window.setInterval(() => {
      const r0 = roomRef.current
      if (!r0.game || !r0.players.some((p) => p.bot)) return
      mutate((r) => botStep(r))
    }, 500)
    return () => window.clearInterval(id)
  }, [allowBots, mutate])

  const addBots = useCallback(
    (n: number) =>
      mutate((r) => {
        const taken = new Set(r.players.map((p) => p.name))
        const names = BOT_NAMES.filter((b) => !taken.has(b)).slice(0, n)
        names.forEach((name, i) => addPlayer(r, { id: `bot-${uid()}`, name, role: i % 4 === 0 ? 'teacher' : 'student', bot: true }))
      }),
    [mutate],
  )

  return { room, mutate, connected, superseded, addBots }
}

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]
}

function botStep(r: Room): boolean {
  const g = r.game
  if (!g || g.intro) return false
  const now = Date.now()
  let changed = false
  for (const b of r.players.filter((p) => p.bot)) {
    if (g.kind === 'race') {
      if (g.phase === 'play' && now - g.startedAt > 3500) {
        changed = handleAction(r, { t: 'taps', id: b.id, gameId: g.id, count: (g.taps[b.id] ?? 0) + 2 + Math.floor(Math.random() * 3) }, now) || changed
      }
      continue
    }
    if (g.kind === 'memory' || g.kind === 'order') {
      const playAt = g.startedAt + (3 + (g.kind === 'memory' ? g.peekSec : 0)) * 1000
      if (g.phase !== 'play' || now < playAt || b.id in g.finish) continue
      const total = g.kind === 'memory' ? 12 : 25
      const cur = g.progress[b.id] ?? 0
      const speed = g.kind === 'memory' ? 0.15 : 0.45
      if (Math.random() > speed) continue
      const next = Math.min(total, cur + 1)
      if (next >= total) {
        changed = handleAction(r, { t: 'submit', id: b.id, gameId: g.id, key: submitKey(g), value: now - playAt }, now) || changed
      } else {
        changed = handleAction(r, { t: 'taps', id: b.id, gameId: g.id, count: next }, now) || changed
      }
      continue
    }
    if (Math.random() > 0.25) continue
    const others = r.players.filter((p) => p.id !== b.id)
    let value: unknown = undefined
    if (g.kind === 'speed' && g.phase === 'play' && !(b.id in g.results)) {
      value = g.sub === 'tap' ? 20 + Math.floor(Math.random() * 25) : Math.random() < 0.1 ? null : 180 + Math.floor(Math.random() * 300)
    } else if (g.kind === 'telepathy' && g.phase === 'answer' && !(b.id in g.answers)) {
      value = pick(BOT_WORDS)
    } else if (g.kind === 'nunchi' && g.phase === 'pick' && !(b.id in g.picks)) {
      value = 1 + Math.floor(Math.random() * Math.min(g.max, 8))
    } else if (g.kind === 'who' && g.phase === 'vote' && !(b.id in g.votes)) {
      value = pick(r.players).id
    } else if (g.kind === 'anon' && g.phase === 'write' && !(b.id in g.answers)) {
      value = `${b.name}의 비밀 답변 ${Math.floor(Math.random() * 100)}`
    } else if (g.kind === 'anon' && g.phase === 'guess' && g.queue[g.idx] !== b.id && !(b.id in g.guesses) && others.length) {
      value = Math.random() < 0.4 ? g.queue[g.idx] : pick(others).id
      if (value === b.id) value = g.queue[g.idx]
    }
    if (value === undefined) continue
    changed = handleAction(r, { t: 'submit', id: b.id, gameId: g.id, key: submitKey(g), value }, now) || changed
  }
  return changed
}
