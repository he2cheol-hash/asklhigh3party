// 같은 그림 찾기 · 1부터 25까지 — 각자 자기 판을 풀고 먼저 끝낸 순서로 순위
import { useEffect, useMemo, useRef, useState } from 'react'
import { puzzleTotal, puzzleValue } from './engine'
import type { PlayCtx } from './games'
import { keyOf, RankList, teamColor } from './games'
import { BOMB, BOMB_LOCK_MS, MEMORY_PAIRS, MEMORY_THEME_LABEL, memoryLayout, ORDER_COUNT, ORDER_WRONG_LOCK_MS, orderLayout } from './puzzle'
import type { PublicGame } from './types'
import { AwardsBox, CountdownBig, nameOf, Title, vibrate, Waiting } from './ui'

type PG = Extract<PublicGame, { kind: 'memory' | 'order' }>
type MG = Extract<PublicGame, { kind: 'memory' }>
type OG = Extract<PublicGame, { kind: 'order' }>

const unitOf = (g: PG) => (g.kind === 'memory' ? '쌍' : '개')
const secText = (ms: number) => `${(ms / 1000).toFixed(1)}초`

export function PuzzleView({ ctx, g }: { ctx: PlayCtx; g: PG }) {
  const { state, meId } = ctx
  const title = g.kind === 'memory' ? `같은 그림 찾기 · ${MEMORY_THEME_LABEL[g.theme]}` : '1부터 25까지'
  if (g.phase === 'result') {
    const ids = [...new Set([...Object.keys(g.progress), ...Object.keys(g.finish)])].filter((id) => (g.progress[id] ?? 0) > 0 || id in g.finish)
    const rows = ids.map((id) => ({ id, value: puzzleValue(g, id) })).sort((a, b) => b.value - a.value)
    const label = new Map(ids.map((id) => [puzzleValue(g, id), id in g.finish ? secText(g.finish[id]) : `${g.progress[id] ?? 0}/${puzzleTotal(g)}${unitOf(g)}`]))
    return (
      <div>
        <Title>{title} 결과</Title>
        <RankList state={state} rows={rows} meId={meId} fmt={(v) => (v == null ? '-' : (label.get(v) ?? '-'))} />
        <AwardsBox state={state} awards={g.awards} unit={(v) => (v >= 1 ? '평균 완주' : `평균 ${Math.round(v * 100)}%`)} />
      </div>
    )
  }
  if (!meId) return <PuzzleLive ctx={ctx} g={g} title={title} />
  const finished = meId in g.finish || keyOf(g) in ctx.mine
  if (finished) {
    const ms = g.finish[meId] ?? (ctx.mine[keyOf(g)] as number | undefined)
    const rank = ms != null ? Object.values(g.finish).filter((v) => v < ms).length + 1 : null
    return (
      <div className="card burst py-10 text-center">
        <p className="eyebrow">Clear!</p>
        <p className="font-display mt-1 text-5xl">{ms != null ? secText(ms) : '완주!'}</p>
        {rank != null && <p className="font-display mt-2 text-2xl">지금 {rank}등</p>}
        <Waiting state={state} ids={g.submitted} label="완주" />
      </div>
    )
  }
  return g.kind === 'memory' ? (
    <MemoryBoard key={g.id} g={g} onProgress={(n) => ctx.sendTaps(g.id, n)} onFinish={(ms) => ctx.submit(keyOf(g), ms)} />
  ) : (
    <OrderBoard key={g.id} g={g} onProgress={(n) => ctx.sendTaps(g.id, n)} onFinish={(ms) => ctx.submit(keyOf(g), ms)} />
  )
}

/** TV·구경하는 진행자 화면: 실시간 진행 상황 */
function PuzzleLive({ ctx, g, title }: { ctx: PlayCtx; g: PG; title: string }) {
  const { state } = ctx
  const total = puzzleTotal(g)
  const rows = state.players.map((p) => ({ id: p.id, value: puzzleValue(g, p.id) })).sort((a, b) => b.value - a.value)
  return (
    <div>
      <Title sub={`완주 ${g.submitted.length}명 · 먼저 다 끝낸 사람이 1등!`}>{title}</Title>
      <div className="card space-y-1.5 p-3">
        {rows.slice(0, 20).map((r) => {
          const done = r.id in g.finish
          const n = done ? total : (g.progress[r.id] ?? 0)
          return (
            <div key={r.id} className="flex items-center gap-2">
              <span className="font-display w-16 shrink-0 truncate text-sm sm:w-24 sm:text-xl" style={{ color: teamColor(state, r.id) }}>
                {nameOf(state, r.id)}
              </span>
              <div className="relative h-7 min-w-0 flex-1 overflow-hidden rounded-xl border border-ink bg-white sm:h-9">
                <div className="absolute inset-y-0 left-0 transition-all duration-500" style={{ width: `${(n / total) * 100}%`, background: done ? '#ffd23f' : '#2f6bff', opacity: 0.85, borderRight: n ? '2px solid #17141f' : undefined }} />
              </div>
              <span className="font-display w-14 shrink-0 text-right text-sm sm:w-20 sm:text-xl">{done ? secText(g.finish[r.id]) : `${n}/${total}`}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ── 타이머·새로고침 대비 저장 ─────────────────────────────

interface Saved {
  /** 실제로 누를 수 있게 되는 시각 (카운트다운·외우기 끝) */
  playAt: number
  done: number[]
}

function useSaved(gameId: string, delayMs: number): [Saved, (s: Saved) => void] {
  const key = `party-pz-${gameId}`
  const [saved, setSaved] = useState<Saved>(() => {
    try {
      const s = JSON.parse(localStorage.getItem(key) ?? 'null') as Saved | null
      if (s && typeof s.playAt === 'number') return s
    } catch {
      /* 무시 */
    }
    const fresh = { playAt: Date.now() + delayMs, done: [] }
    localStorage.setItem(key, JSON.stringify(fresh))
    return fresh
  })
  const save = (s: Saved) => {
    setSaved(s)
    try {
      localStorage.setItem(key, JSON.stringify(s))
    } catch {
      /* 무시 */
    }
  }
  return [saved, save]
}

function useNow(ms = 100) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), ms)
    return () => window.clearInterval(id)
  }, [ms])
  return now
}

function TopBar({ left, right, warn }: { left: string; right: string; warn?: boolean }) {
  return (
    <div className="mb-3 flex items-center justify-between">
      <span className={`font-display text-3xl ${warn ? 'wobble text-pink' : ''}`}>⏱ {left}</span>
      <span className="font-display rounded-full border-2 border-ink bg-gold px-3 py-0.5 text-xl">{right}</span>
    </div>
  )
}

/** 못 누르는 동안 판 위에 덮는 안내 */
function LockCover({ text, sub }: { text: string; sub?: string }) {
  return (
    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center rounded-2xl bg-ink/55">
      <p className="stamp comic-num font-display text-[min(16vw,5rem)] leading-none whitespace-nowrap">{text}</p>
      {sub && <p className="font-display mt-2 text-xl text-white">{sub}</p>}
    </div>
  )
}

// ── 같은 그림 찾기 ────────────────────────────────────────

function MemoryBoard({ g, onProgress, onFinish }: { g: MG; onProgress: (n: number) => void; onFinish: (ms: number) => void }) {
  const layout = useMemo(() => memoryLayout(g.seed, g.theme), [g.seed, g.theme])
  const [saved, save] = useSaved(g.id, 3000 + g.peekSec * 1000)
  const now = useNow()
  const [open, setOpen] = useState<number[]>([])
  const [lockUntil, setLockUntil] = useState(0)
  const [bombHit, setBombHit] = useState(0)
  const finishedRef = useRef(false)
  const matched = saved.done
  const countdown = Math.ceil((saved.playAt - g.peekSec * 1000 - now) / 1000)
  const peekLeft = Math.ceil((saved.playAt - now) / 1000)
  const remain = saved.playAt + g.limitSec * 1000 - now
  const pairs = matched.length / 2
  const timeUp = remain <= 0
  const locked = now < lockUntil
  const bombLocked = locked && bombHit > 0 && now - bombHit < BOMB_LOCK_MS

  // 진행 상황 보내기 (새로고침 후에도 한 번)
  useEffect(() => {
    if (pairs > 0) onProgress(pairs)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pairs])

  if (countdown > 0) return <CountdownBig n={countdown} />
  const peeking = peekLeft > 0

  const tap = (i: number) => {
    if (peeking || timeUp || Date.now() < lockUntil || matched.includes(i) || open.includes(i)) return
    if (layout[i] === BOMB) {
      vibrate([80, 60, 80])
      setOpen([i])
      setBombHit(Date.now())
      setLockUntil(Date.now() + BOMB_LOCK_MS)
      window.setTimeout(() => setOpen([]), BOMB_LOCK_MS)
      return
    }
    if (open.length === 0) {
      setOpen([i])
      return
    }
    const a = open[0]
    if (layout[a] === layout[i]) {
      const done = [...matched, a, i]
      save({ ...saved, done })
      setOpen([])
      vibrate(30)
      if (done.length === MEMORY_PAIRS * 2 && !finishedRef.current) {
        finishedRef.current = true
        vibrate(200)
        onFinish(Date.now() - saved.playAt)
      }
    } else {
      setOpen([a, i])
      setLockUntil(Date.now() + 700)
      window.setTimeout(() => setOpen([]), 700)
    }
  }

  return (
    <div>
      {peeking ? (
        <div className="mb-3 flex items-center justify-center gap-3">
          <span className="font-display text-3xl">외워요!</span>
          <span key={peekLeft} className="stamp comic-num font-display text-5xl leading-none">
            {peekLeft}
          </span>
        </div>
      ) : (
        <TopBar left={`${Math.max(0, Math.ceil(remain / 1000))}초`} right={`${pairs} / ${MEMORY_PAIRS}쌍`} warn={remain < 10_000} />
      )}
      <div className={`relative ${bombLocked ? 'shake' : ''}`}>
        <div className="grid grid-cols-5 gap-1.5">
          {layout.map((icon, i) => {
            const up = peeking || matched.includes(i) || open.includes(i)
            const isBomb = icon === BOMB
            const faceBg = matched.includes(i) ? 'bg-[#cdf3d8]' : isBomb ? 'bg-[#ffd0c4]' : 'bg-white'
            return (
              <button key={i} className="mcard aspect-square" onPointerDown={() => tap(i)} aria-label={up ? icon : '카드'}>
                <div className={`mcard-inner ${up ? '' : 'down'}`}>
                  <div className={`mcard-face ${faceBg} ${matched.includes(i) ? 'opacity-60' : ''}`}>
                    <span className="text-[min(12vw,3.6rem)] leading-none">{icon}</span>
                  </div>
                  <div className="mcard-back">
                    <span className="font-display text-[min(7vw,2rem)] text-white/90">?</span>
                  </div>
                </div>
              </button>
            )
          })}
        </div>
        {bombLocked && <LockCover text="💣 펑!" sub={`${Math.max(1, Math.ceil((lockUntil - now) / 1000))}초 동안 못 눌러요`} />}
        {timeUp && <LockCover text="시간 종료!" sub={`${pairs}쌍 맞혔어요`} />}
      </div>
      {peeking && <p className="mt-3 text-center font-bold text-ink/75">💣 함정 카드 위치도 기억하세요!</p>}
    </div>
  )
}

// ── 1부터 25까지 ─────────────────────────────────────────

function OrderBoard({ g, onProgress, onFinish }: { g: OG; onProgress: (n: number) => void; onFinish: (ms: number) => void }) {
  const layout = useMemo(() => orderLayout(g.seed), [g.seed])
  const [saved, save] = useSaved(g.id, 3000)
  const now = useNow()
  const [lockUntil, setLockUntil] = useState(0)
  const [wrong, setWrong] = useState<number | null>(null)
  const finishedRef = useRef(false)
  const next = saved.done.length + 1
  const countdown = Math.ceil((saved.playAt - now) / 1000)
  const remain = saved.playAt + g.limitSec * 1000 - now
  const timeUp = remain <= 0
  const locked = now < lockUntil

  useEffect(() => {
    if (saved.done.length > 0) onProgress(saved.done.length)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved.done.length])

  if (countdown > 0) return <CountdownBig n={countdown} />

  const tap = (n: number) => {
    if (timeUp || Date.now() < lockUntil || saved.done.includes(n)) return
    if (n === next) {
      const done = [...saved.done, n]
      save({ ...saved, done })
      if (done.length === ORDER_COUNT && !finishedRef.current) {
        finishedRef.current = true
        vibrate(200)
        onFinish(Date.now() - saved.playAt)
      }
    } else {
      vibrate([60, 40, 60])
      setWrong(n)
      setLockUntil(Date.now() + ORDER_WRONG_LOCK_MS)
      window.setTimeout(() => setWrong(null), ORDER_WRONG_LOCK_MS)
    }
  }

  return (
    <div>
      <TopBar left={`${Math.max(0, Math.ceil(remain / 1000))}초`} right={`다음 ${Math.min(next, ORDER_COUNT)}`} warn={remain < 10_000} />
      <div className={`relative ${locked ? 'shake' : ''}`}>
        <div className="grid grid-cols-5 gap-1.5">
          {layout.map((n) => {
            const gone = saved.done.includes(n)
            return gone ? (
              <div key={n} className="aspect-square rounded-xl border-2 border-dashed border-ink/25" />
            ) : (
              <button
                key={n}
                className={`font-display aspect-square rounded-xl border-[2.5px] border-ink text-[min(9vw,2.6rem)] leading-none shadow-[3px_3px_0_#17141f] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none ${wrong === n ? 'bg-pink text-white' : 'bg-white'}`}
                onPointerDown={() => tap(n)}
              >
                {n}
              </button>
            )
          })}
        </div>
        {locked && <LockCover text="땡!" sub={`${next}부터 눌러요`} />}
        {timeUp && <LockCover text="시간 종료!" sub={`${saved.done.length}개 없앴어요`} />}
      </div>
    </div>
  )
}
