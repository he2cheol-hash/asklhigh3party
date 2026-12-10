import { useEffect, useMemo, useState, type ReactNode } from 'react'
import QRCode from 'qrcode'
import { TEAMS } from './content'
import type { Awards, PublicPlayer, PublicState } from './types'

export function TeamChip({ team, small }: { team: number | null; small?: boolean }) {
  if (team == null) return null
  const t = TEAMS[team]
  return (
    <span
      className={`font-display inline-flex shrink-0 items-center rounded-full border-2 border-ink ${small ? 'px-2 py-0 text-sm' : 'px-3 py-0.5 text-base'}`}
      style={{ background: team === 2 ? '#ffd23f' : t.color, color: team === 2 ? '#17141f' : '#fff' }}
    >
      {t.name}
    </span>
  )
}

export function Title({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="mb-4 text-center">
      <h2 className="font-display text-3xl leading-tight text-balance text-ink">{children}</h2>
      {sub && <p className="mt-2 text-sm leading-relaxed text-balance text-ink/75">{sub}</p>}
    </div>
  )
}

export function Waiting({ state, ids, label = '제출', exclude }: { state: PublicState; ids: string[]; label?: string; exclude?: string }) {
  const online = state.players.filter((p) => p.online && p.id !== exclude)
  const done = online.filter((p) => ids.includes(p.id)).length
  if (online.length > 0 && done >= online.length) {
    return <p className="font-display wobble mt-4 text-center text-lg text-pink">모두 {label} 완료! 공개를 기다려요</p>
  }
  return (
    <p className="font-display mt-4 text-center text-lg text-ink/80">
      {label} {done} / {online.length}명
    </p>
  )
}

export function nameOf(state: PublicState, id: string | null | undefined): string {
  return state.players.find((p) => p.id === id)?.name ?? '?'
}

export function playerOf(state: PublicState, id: string): PublicPlayer | undefined {
  return state.players.find((p) => p.id === id)
}

/** 결과 화면 아래 "이번 판 점수" */
export function AwardsBox({ state, awards, unit }: { state: PublicState; awards?: Awards; unit?: (v: number) => string }) {
  if (!awards) return null
  const ind = Object.entries(awards.ind).sort((a, b) => b[1] - a[1])
  const hasTeam = state.teamCount > 0 && awards.team.length > 0
  return (
    <div className="card mt-4 space-y-3">
      {hasTeam && (
        <div className="space-y-1.5">
          {awards.team.map((pts, i) => (
            <div key={i} className="flex items-center gap-2">
              <TeamChip team={i} small />
              {awards.teamValues?.[i] != null && unit && <span className="text-sm text-ink/75">{unit(awards.teamValues[i]!)}</span>}
              <span className="font-display ml-auto text-xl" style={{ color: pts ? '#ff4f2e' : '#a09cab' }}>
                +{pts}
              </span>
            </div>
          ))}
        </div>
      )}
      {ind.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {ind
            .filter(([, pts]) => pts > 20)
            .map(([id, pts]) => (
              <span key={id} className="pop rounded-full border-2 border-ink bg-gold px-3 py-0.5 text-sm font-extrabold text-ink">
                {nameOf(state, id)} +{pts}
              </span>
            ))}
          {ind.some(([, pts]) => pts <= 20) && (
            <span className="rounded-full border-2 border-ink/20 px-3 py-0.5 text-sm font-semibold text-ink/80">
              참여 +20 · {ind.filter(([, pts]) => pts <= 20).length}명
            </span>
          )}
        </div>
      )}
    </div>
  )
}

/** 첫 렌더 시점 기준 카운트다운 (3, 2, 1, 0=시작) */
export function useCountdown(startAt: number | null): number | null {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (startAt == null) return
    const id = window.setInterval(() => setNow(Date.now()), 100)
    return () => window.clearInterval(id)
  }, [startAt])
  if (startAt == null) return null
  const left = Math.ceil((startAt - now) / 1000)
  return left > 0 ? left : 0
}

export function CountdownBig({ n }: { n: number }) {
  return (
    <div className="flex h-[60vh] items-center justify-center">
      <div key={n} className="stamp comic-num font-display text-[11rem] leading-none">
        {n}
      </div>
    </div>
  )
}

export function Confetti() {
  const pieces = useMemo(
    () =>
      Array.from({ length: 40 }, (_, i) => ({
        left: Math.random() * 100,
        delay: Math.random() * 3,
        dur: 2.5 + Math.random() * 2.5,
        color: ['#ff4f2e', '#ffd23f', '#2f6bff', '#22c55e', '#ffffff'][i % 5],
      })),
    [],
  )
  return (
    <>
      {pieces.map((p, i) => (
        <span
          key={i}
          className="confetti"
          style={{ left: `${p.left}%`, background: p.color, animationDelay: `-${p.delay}s`, animationDuration: `${p.dur}s` }}
        />
      ))}
    </>
  )
}

export function vibrate(ms: number | number[]) {
  try {
    navigator.vibrate?.(ms)
  } catch {
    /* 지원 안 하는 폰 */
  }
}

/** 화면 꺼짐 방지 (지원하는 브라우저만) */
export function useWakeLock(on = true) {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let dead = false
    const acquire = async () => {
      try {
        lock = await navigator.wakeLock.request('screen')
      } catch {
        /* 무시 */
      }
    }
    const onVis = () => {
      if (document.visibilityState === 'visible' && !dead) void acquire()
    }
    void acquire()
    document.addEventListener('visibilitychange', onVis)
    return () => {
      dead = true
      document.removeEventListener('visibilitychange', onVis)
      void lock?.release()
    }
  }, [on])
}

export function Bar({ value, max, color, label, right }: { value: number; max: number; color: string; label: ReactNode; right: ReactNode }) {
  const pct = max > 0 ? Math.max(4, (value / max) * 100) : 4
  return (
    <div className="relative overflow-hidden rounded-xl border border-ink bg-white">
      <div className="absolute inset-y-0 left-0 transition-all duration-700" style={{ width: `${pct}%`, background: color, opacity: 0.3, borderRight: '2px solid #17141f' }} />
      <div className="relative flex items-center gap-2 px-3 py-2">
        <span className="font-display truncate text-lg">{label}</span>
        <span className="font-display ml-auto text-lg">{right}</span>
      </div>
    </div>
  )
}

export function joinUrl(code: string): string {
  return `${location.origin}${location.pathname}?r=${code}`
}

export function useQr(text: string): string | null {
  const [qr, setQr] = useState<string | null>(null)
  useEffect(() => {
    void QRCode.toDataURL(text, { margin: 1, width: 600, color: { dark: '#000000', light: '#ffffff' } }).then(setQr)
  }, [text])
  return qr
}

/** TV 대기실: 방 번호와 QR을 크게 */
export function JoinBig({ code }: { code: string }) {
  const qr = useQr(joinUrl(code))
  return (
    <div className="card mb-4 flex flex-col items-center gap-4 py-6 sm:flex-row sm:justify-center sm:gap-10">
      {qr && <img src={qr} alt="참가 QR" className="w-56 rounded-2xl sm:w-72" />}
      <div className="text-center">
        <p className="text-xl text-ink/75">카메라로 QR을 찍거나</p>
        <p className="mt-1 text-lg break-all text-ink/75">{joinUrl(code)}</p>
        <p className="mt-3 text-xl text-ink/75">방 번호</p>
        <p className="comic-num font-display text-8xl tracking-[0.15em]">{code}</p>
      </div>
    </div>
  )
}
