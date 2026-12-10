import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { PublicGame, PublicState } from './types'
import { vibrate } from './ui'

/**
 * 결과 연출: 결과가 처음 뜰 때 "두구두구"를 잠깐 보여 준 뒤 공개하고,
 * 내 결과에 맞는 도장("1등!", "탈락!" 등)을 쾅 찍는다.
 * 새로고침·재접속으로 이미 결과 화면이면 연출 없이 바로 보여 준다.
 */
type Tone = 'win' | 'good' | 'lose'
interface Outcome {
  text: string
  tone: Tone
}

const DRUM_MS = 1600
const STAMP_MS = 1900

function revealKey(g: PublicGame): string | null {
  if (g.kind === 'anon') return g.phase === 'reveal' ? `${g.id}:r:${g.idx}` : g.phase === 'done' ? `${g.id}:done` : null
  return g.phase === 'result' ? `${g.id}:result` : null
}

/** 두구두구가 어울리는 공개(다 같이 결과를 기다리는 게임) */
function wantsDrum(g: PublicGame): boolean {
  return g.kind === 'telepathy' || g.kind === 'nunchi' || g.kind === 'who' || g.kind === 'anon'
}

function outcomeOf(g: PublicGame, state: PublicState, meId: string | null): Outcome | null {
  if (!meId) return null
  switch (g.kind) {
    case 'speed': {
      const res = g.results ?? {}
      if (!(meId in res)) return null
      const mine = res[meId]
      if (mine == null) return g.sub === 'reaction' ? { text: '부정출발!', tone: 'lose' } : null
      const better = Object.values(res).filter((v) => v != null && (g.sub === 'tap' ? v > mine : v < mine)).length
      const rank = better + 1
      return rank === 1 ? { text: '1등!', tone: 'win' } : rank <= 3 ? { text: `${rank}등!`, tone: 'good' } : null
    }
    case 'memory':
    case 'order': {
      if (!(meId in g.finish)) return (g.progress[meId] ?? 0) > 0 ? { text: '시간 종료!', tone: 'lose' } : null
      const rank = Object.values(g.finish).filter((v) => v < g.finish[meId]).length + 1
      return rank === 1 ? { text: '1등!', tone: 'win' } : rank <= 3 ? { text: `${rank}등!`, tone: 'good' } : { text: '완주!', tone: 'good' }
    }
    case 'nunchi': {
      const picks = g.picks ?? {}
      if (!(meId in picks)) return null
      if (g.winner === meId) return { text: '1등!', tone: 'win' }
      const same = Object.values(picks).filter((n) => n === picks[meId]).length
      return same > 1 ? { text: '탈락!', tone: 'lose' } : { text: '생존!', tone: 'good' }
    }
    case 'telepathy': {
      const groups = g.groups ?? []
      const mine = groups.find((x) => x.members.includes(meId))
      if (!mine) return null
      const top = groups[0]?.members.length ?? 0
      return mine.members.length === top && top > 1 ? { text: '통했다!', tone: 'win' } : { text: '땡!', tone: 'lose' }
    }
    case 'who': {
      const tally = g.tally ?? []
      const top = tally[0]?.count ?? 0
      return top > 0 && tally.some((t) => t.id === meId && t.count === top) ? { text: '바로 너!', tone: 'win' } : null
    }
    case 'anon': {
      if (g.phase === 'done') {
        const c = g.correct ?? {}
        const best = Math.max(0, ...Object.values(c))
        return best > 0 && c[meId] === best ? { text: '추리왕!', tone: 'win' } : null
      }
      if (g.author === meId) return (g.lastCorrect?.length ?? 0) > 0 ? { text: '들켰다!', tone: 'lose' } : { text: '완전범죄!', tone: 'win' }
      if (g.lastCorrect?.includes(meId)) return { text: '정답!', tone: 'win' }
      return { text: '땡!', tone: 'lose' }
    }
    case 'race': {
      if (g.winner == null) return null
      const me = state.players.find((p) => p.id === meId)
      const won = g.team && state.teamCount ? me?.team != null && String(me.team) === g.winner : g.winner === meId
      return won ? { text: '우승!', tone: 'win' } : null
    }
  }
}

export function Reveal({ g, state, meId, children }: { g: PublicGame; state: PublicState; meId: string | null; children: ReactNode }) {
  const key = revealKey(g)
  const seen = useRef<string | null>(key) // 처음 켤 때 이미 결과면 연출 생략
  const [drum, setDrum] = useState(false)
  const [stamp, setStamp] = useState<Outcome | null>(null)
  const outcomeRef = useRef<Outcome | null>(null)
  outcomeRef.current = key ? outcomeOf(g, state, meId) : null

  useEffect(() => {
    if (!key || key === seen.current) return
    seen.current = key
    const timers: number[] = []
    const showStamp = () => {
      const o = outcomeRef.current
      if (!o) return
      setStamp(o)
      vibrate(o.tone === 'lose' ? [80, 60, 80] : 150)
      timers.push(window.setTimeout(() => setStamp(null), STAMP_MS))
    }
    if (wantsDrum(g)) {
      setDrum(true)
      vibrate([40, 60, 40, 60, 40, 60, 40])
      timers.push(
        window.setTimeout(() => {
          setDrum(false)
          showStamp()
        }, DRUM_MS),
      )
    } else {
      showStamp()
    }
    return () => timers.forEach((t) => window.clearTimeout(t))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  return (
    <>
      {drum ? <DrumRoll /> : <div className={stamp?.tone === 'lose' ? 'shake' : ''}>{children}</div>}
      {stamp && <Stamp o={stamp} />}
    </>
  )
}

function DrumRoll() {
  return (
    <div className="burst card flex h-[60vh] flex-col items-center justify-center gap-4 overflow-hidden text-center">
      <p className="wobble font-display text-6xl">🥁</p>
      <p className="comic-num font-display text-6xl">두구두구…</p>
      <p className="font-bold">결과 공개 직전!</p>
    </div>
  )
}

function Stamp({ o }: { o: Outcome }) {
  const style = o.tone === 'win' ? 'bg-gold text-ink' : o.tone === 'good' ? 'bg-neon text-white' : 'bg-ink text-white'
  return (
    <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center">
      <div className={`stamp font-display rounded-2xl border-4 border-ink px-6 py-2 text-[min(17vw,6rem)] whitespace-nowrap shadow-[8px_8px_0_#17141f] ${style}`}>{o.text}</div>
    </div>
  )
}

/** 점수가 오를 때 숫자가 촤라락 올라가고 "+N"이 튄다 */
export function CountUp({ value }: { value: number }) {
  const [shown, setShown] = useState(value)
  const [bump, setBump] = useState<{ n: number; k: number } | null>(null)
  const prev = useRef(value)
  useEffect(() => {
    const from = prev.current
    prev.current = value
    if (value === from) return
    if (value > from) setBump({ n: value - from, k: Date.now() })
    const start = performance.now()
    let raf = 0
    const step = (t: number) => {
      const p = Math.min(1, (t - start) / 900)
      setShown(Math.round(from + (value - from) * (1 - (1 - p) ** 3)))
      if (p < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    const hide = window.setTimeout(() => setBump(null), 1600)
    return () => {
      cancelAnimationFrame(raf)
      window.clearTimeout(hide)
    }
  }, [value])
  return (
    <span className="relative inline-block">
      {shown}
      {bump && (
        <span key={bump.k} className="pop absolute -top-5 right-0 rounded-full border-2 border-ink bg-gold px-1.5 text-sm whitespace-nowrap text-ink">
          +{bump.n}
        </span>
      )}
    </span>
  )
}
