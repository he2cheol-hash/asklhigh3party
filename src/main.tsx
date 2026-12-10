import { StrictMode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { handleAction, toPublic } from './engine'
import { keyOf, type PlayCtx } from './games'
import { HostPanel } from './HostPanel'
import { gameTitle, MeBar, PartyView } from './PartyView'
import { useLocalMode } from './transport'
import type { Action, PublicState, Role, Room } from './types'
import { loadMe, saveMe, useParty, type Me } from './useParty'
import { useHostRoom } from './useHostRoom'
import { useWakeLock } from './ui'
import { GAMES } from './content'

const params = new URLSearchParams(location.search)

function Shell({ children, wide, tv }: { children: React.ReactNode; wide?: boolean; tv?: boolean }) {
  return <div className={`mx-auto min-h-screen px-4 pt-4 pb-10 ${tv ? 'max-w-5xl' : wide ? 'max-w-2xl' : 'max-w-md'}`}>{children}</div>
}

function LocalBanner() {
  if (!useLocalMode()) return null
  return <p className="mb-3 rounded-xl border-2 border-dashed border-ink/40 px-3 py-2 text-center text-xs font-semibold text-ink/75">로컬 테스트 모드 — 같은 브라우저의 탭끼리만 연결돼요</p>
}

function ConnDot({ ok }: { ok: boolean }) {
  return <span className={`inline-block h-2.5 w-2.5 rounded-full ${ok ? 'bg-neon' : 'bg-[#ff3355] animate-pulse'}`} title={ok ? '연결됨' : '연결 중'} />
}

// ── 시작 화면 ───────────────────────────────────────────

function Home() {
  const [code, setCode] = useState('')
  const [creating, setCreating] = useState(false)
  const last = localStorage.getItem('party-last-host')
  return (
    <Shell>
      <LocalBanner />
      <div className="pt-8 pb-7 text-center">
        <h1 className="font-display text-[3.2rem] leading-[1.05]">
          졸업여행
          <br />
          <span className="grad-text">파티 게임</span>
        </h1>
        <div className="mt-6 flex justify-center gap-2">
          {Object.values(GAMES).map((g, i) => (
            <span key={g.title} className="pop flex h-10 w-10 items-center justify-center rounded-xl border-2 border-ink bg-white text-xl shadow-[3px_3px_0_#17141f]" style={{ rotate: `${i % 2 ? 6 : -6}deg`, animationDelay: `${0.1 + i * 0.07}s` }}>
              {g.emoji}
            </span>
          ))}
        </div>
      </div>
      <form
        className="card space-y-3"
        onSubmit={(e) => {
          e.preventDefault()
          if (code.length === 4) location.search = `?r=${code}`
        }}
      >
        <p className="font-display text-center text-2xl">방 번호를 넣어 주세요</p>
        <input
          className="input text-center text-4xl tracking-[0.3em]"
          inputMode="numeric"
          maxLength={4}
          placeholder="0000"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/D/g, ''))}
        />
        <button className="btn btn-pink w-full text-xl" disabled={code.length !== 4}>
          들어가기
        </button>
        <p className="text-center text-sm text-ink/75">진행자 화면의 QR을 찍어도 바로 들어와요</p>
      </form>

      <div className="mt-8 text-center">
        {!creating ? (
          <>
            <p className="text-sm text-ink/75">게임을 진행할 사람이라면</p>
            <button className="btn btn-ghost mt-2 px-6 text-base" onClick={() => setCreating(true)}>
              새 방 만들기
            </button>
          </>
        ) : (
          <div className="card space-y-3 text-left">
            <p className="font-display text-lg">이 폰이 진행자 폰이 돼요</p>
            <p className="text-sm text-ink/80">게임 시작·결과 공개는 이 폰에서만 할 수 있어요. 진행하는 동안 화면을 켜 두세요.</p>
            <div className="grid grid-cols-2 gap-2">
              <button className="btn btn-ghost" onClick={() => setCreating(false)}>
                취소
              </button>
              <button
                className="btn btn-pink"
                onClick={() => {
                  const c = String(1000 + Math.floor(Math.random() * 9000))
                  location.search = `?host=${c}`
                }}
              >
                방 만들기
              </button>
            </div>
          </div>
        )}
        <div className="mt-4 flex flex-col items-center gap-1.5 text-sm text-ink/75">
          {last && (
            <button className="underline" onClick={() => (location.search = `?host=${last}`)}>
              {last}번 방 이어서 진행
            </button>
          )}
          <button
            className="underline"
            onClick={() => {
              if (code.length === 4) location.search = `?takeover=${code}`
              else window.alert('위 칸에 이어받을 방 번호 4자리를 먼저 넣어 주세요.')
            }}
          >
            진행자 폰이 꺼졌을 때: 다른 폰에서 이어받기
          </button>
        </div>
      </div>
    </Shell>
  )
}

// ── 참가자 공통: 제출 기억 + 재전송 ──────────────────────

function usePlayCtx(storeKey: string, state: PublicState | null, meId: string | null, send: (a: Action) => Promise<boolean>): PlayCtx | null {
  const [mine, setMine] = useState<Record<string, unknown>>(() => {
    try {
      return JSON.parse(localStorage.getItem(`party-mine-${storeKey}`) ?? '{}')
    } catch {
      return {}
    }
  })
  const stateRef = useRef(state)
  stateRef.current = state
  const pending = useRef<{ key: string; action: Action; edit: boolean } | null>(null)

  useEffect(() => {
    const id = window.setInterval(() => {
      const p = pending.current
      const s = stateRef.current
      if (!p || !s?.game || !meId) return
      if (keyOf(s.game) !== p.key && !(s.game.kind === 'anon' && p.key.includes(':write:') && s.game.phase === 'write')) {
        pending.current = null
        return
      }
      if ('submitted' in s.game && s.game.submitted.includes(meId)) {
        // 처음 제출은 반영된 게 확실하지만, 수정은 반영됐는지 알 수 없으니 한 번 더 보낸다
        if (p.edit) {
          p.edit = false
          void send(p.action)
        } else pending.current = null
        return
      }
      void send(p.action)
    }, 2500)
    return () => window.clearInterval(id)
  }, [meId, send])

  const submit = useCallback(
    (key: string, value: unknown) => {
      const s = stateRef.current
      if (!s?.game || !meId) return
      setMine((m) => {
        const next = { ...m, [key]: value }
        try {
          localStorage.setItem(`party-mine-${storeKey}`, JSON.stringify(next))
        } catch {
          /* 무시 */
        }
        return next
      })
      const action: Action = { t: 'submit', id: meId, gameId: s.game.id, key, value }
      pending.current = { key, action, edit: 'submitted' in s.game && s.game.submitted.includes(meId) }
      void send(action)
    },
    [meId, send, storeKey],
  )

  const sendTaps = useCallback((gameId: string, count: number) => meId && void send({ t: 'taps', id: meId, gameId, count }), [meId, send])

  if (!state) return null
  return { state, meId, mine, submit, sendTaps }
}

// ── 참가자 ──────────────────────────────────────────────

function JoinForm({ me, onJoin }: { me: Me; onJoin: (name: string, role: Role) => void }) {
  const [name, setName] = useState(me.name)
  const [role, setRole] = useState<Role>(me.role)
  return (
    <form
      className="card space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (name.trim()) onJoin(name.trim(), role)
      }}
    >
      <p className="font-display text-2xl">이름을 알려 주세요</p>
      <p className="-mt-2 text-sm text-ink/75">서로 이름을 보고 고르는 게임이 있어서, 별명 말고 실명으로 써 주세요.</p>
      <input className="input text-center text-2xl" maxLength={10} placeholder="실명 (예: 김민준)" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      <div className="grid grid-cols-2 gap-2">
        {(['student', 'teacher'] as Role[]).map((r) => (
          <button type="button" key={r} className={`btn ${role === r ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setRole(r)}>
            {r === 'student' ? '학생' : '선생님'}
          </button>
        ))}
      </div>
      <p className="text-center text-xs text-ink/75">전도사님·총무님은 선생님으로 골라 주세요</p>
      <button className="btn btn-pink w-full" disabled={!name.trim()}>
        입장!
      </button>
    </form>
  )
}

function PlayerApp({ code }: { code: string }) {
  const { state, connected, send } = useParty(code)
  const [me, setMe] = useState<Me>(loadMe)
  const [editing, setEditing] = useState(!me.name)
  const joined = !!state?.players.some((p) => p.id === me.id)
  const kicked = !!state?.kicked?.includes(me.id)
  const joinedRef = useRef(joined)
  joinedRef.current = joined
  useWakeLock(!editing)

  // 들어올 때까지 3초마다 참가 신청, 들어온 뒤에는 10초마다 접속 알림
  useEffect(() => {
    if (editing || !me.name) return
    const join = () => void send({ t: 'join', id: me.id, name: me.name, role: me.role })
    join()
    const id = window.setInterval(() => {
      if (!joinedRef.current) join()
    }, 3000)
    return () => window.clearInterval(id)
  }, [editing, me, send])

  useEffect(() => {
    if (editing) return
    const ping = () => joinedRef.current && void send({ t: 'ping', id: me.id })
    const id = window.setInterval(ping, 10_000)
    const onVis = () => document.visibilityState === 'visible' && ping()
    document.addEventListener('visibilitychange', onVis)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [editing, me.id, send])

  const ctx = usePlayCtx(code, state, joined ? me.id : null, send)

  return (
    <Shell>
      <LocalBanner />
      <div className="mb-3 flex items-center gap-2 text-sm text-ink/75">
        <ConnDot ok={connected && !!state} />
        <span>방 {code}</span>
        {state && <span className="font-display ml-1 text-base text-ink/80">{gameTitle(state)}</span>}
        {!editing && (
          <button className="ml-auto underline" onClick={() => setEditing(true)}>
            이름 바꾸기
          </button>
        )}
      </div>
      {editing ? (
        <JoinForm
          me={me}
          onJoin={(name, role) => {
            const next = { ...me, name, role }
            saveMe(next)
            setMe(next)
            setEditing(false)
            void send({ t: 'join', id: next.id, name, role })
          }}
        />
      ) : kicked ? (
        <div className="card py-12 text-center">
          <p className="font-display text-2xl">진행자가 이 폰을 내보냈어요</p>
          <p className="mt-2 text-sm text-ink/75">잘못된 거라면 진행자에게 말해 주세요</p>
        </div>
      ) : !state ? (
        <div className="card py-12 text-center">
          <p className="font-display text-2xl">진행자와 연결하는 중…</p>
          <p className="mt-2 text-sm text-ink/75">방 번호가 맞는지, 진행자 화면이 켜져 있는지 확인해 주세요</p>
        </div>
      ) : !joined || !ctx ? (
        <div className="card py-12 text-center">
          <p className="font-display text-2xl">입장하는 중…</p>
        </div>
      ) : (
        <>
          <MeBar state={state} meId={me.id} />
          <PartyView ctx={ctx} />
        </>
      )}
    </Shell>
  )
}

// ── TV (보기 전용) ───────────────────────────────────────

function TvApp({ code }: { code: string }) {
  const { state, connected } = useParty(code)
  const noop = useCallback(async () => false, [])
  const ctx = usePlayCtx(`tv-${code}`, state, null, noop)
  useWakeLock()
  // TV·빔프로젝터: 화면 폭에 맞춰 글자를 키운다
  useEffect(() => {
    document.documentElement.classList.add('tv')
    return () => document.documentElement.classList.remove('tv')
  }, [])
  return (
    <Shell tv>
      <div className="mb-3 flex items-center gap-2 text-ink/75">
        <ConnDot ok={connected && !!state} />
        <span className="font-display text-xl">방 번호 {code}</span>
      </div>
      {ctx ? <PartyView ctx={{ ...ctx, showJoin: true }} /> : <p className="font-display py-20 text-center text-3xl">진행자 화면을 기다리는 중…</p>}
    </Shell>
  )
}

// ── 진행자 ──────────────────────────────────────────────

// 결과 화면에서 진행 버튼이 화면 아래에 있을 때만 보이는 바로가기
function JumpToControls() {
  const [hidden, setHidden] = useState(false)
  useEffect(() => {
    const el = document.getElementById('host-controls')
    if (!el) return
    const io = new IntersectionObserver(([e]) => setHidden(e.isIntersecting || e.boundingClientRect.top < 0))
    io.observe(el)
    return () => io.disconnect()
  }, [])
  if (hidden) return null
  return (
    <button
      className="btn btn-primary fixed right-4 bottom-4 z-40 px-4 py-2 text-base"
      onClick={() => document.getElementById('host-controls')?.scrollIntoView()}
    >
      진행 버튼 ↓
    </button>
  )
}

function HostApp({ code }: { code: string }) {
  const allowBots = useLocalMode() || params.has('bots')
  const { room, mutate, connected, superseded, addBots } = useHostRoom(code, allowBots)
  const pub = useMemo(() => toPublic(room), [room])
  const sendLocal = useCallback(
    async (a: Action) => {
      mutate((r) => handleAction(r, a))
      return true
    },
    [mutate],
  )
  const ctx = usePlayCtx(`host-${code}`, pub, room.hostPlayerId, sendLocal)
  useWakeLock()
  // 진행자도 참가 중이면, 직접 플레이하는 동안에는 내 게임 화면을 위로 올리고 진행 버튼은 아래로 내린다.
  // (연타 중에 "끝내기" 버튼을 잘못 누르거나, 게임 버튼이 화면 밖에 있는 일을 막기 위해)
  const g = room.game
  const phase = g ? ('phase' in g ? g.phase : '') : ''
  const playing =
    !!room.hostPlayerId && room.view === 'game' && !!g && !g.intro && phase !== 'review'
  const showJump = playing && ['result', 'reveal', 'done'].includes(phase)
  const playKey = playing ? `${g?.id}:${phase}` : ''
  useEffect(() => {
    if (playKey) window.scrollTo({ top: 0 })
  }, [playKey])
  if (superseded) {
    return (
      <Shell>
        <div className="card mt-10 py-12 text-center">
          <p className="font-display text-2xl">다른 폰이 진행을 이어받았어요</p>
          <p className="mt-2 text-sm text-ink/75">이 폰에서는 더 이상 진행되지 않아요. 참가하려면 참가자로 들어가 주세요.</p>
          <a className="btn btn-primary mt-5 inline-block" href={`?r=${code}`}>
            참가자로 들어가기
          </a>
        </div>
      </Shell>
    )
  }
  return (
    <Shell wide>
      <LocalBanner />
      <div className="mb-3 flex items-center gap-2 text-sm text-ink/75">
        <ConnDot ok={connected} />
        <span>진행자 · 방 {code}</span>
        <span className="ml-auto">{connected ? '연결됨' : '연결 중…'}</span>
      </div>
      {playing ? (
        <>
          <MeBar state={pub} meId={room.hostPlayerId!} />
          {ctx && <PartyView ctx={ctx} />}
          <div className="my-5 flex items-center gap-3 text-sm text-ink/70">
            <span className="h-0.5 flex-1 bg-ink/20" />
            진행 버튼
            <span className="h-0.5 flex-1 bg-ink/20" />
          </div>
          <div id="host-controls" className="scroll-mt-4" />
          {showJump && <JumpToControls />}
          <HostPanel room={room} pub={pub} mutate={mutate} addBots={allowBots ? addBots : undefined} />
        </>
      ) : (
        <HostPanel room={room} pub={pub} mutate={mutate} addBots={allowBots ? addBots : undefined} />
      )}
      {!playing && room.view !== 'lobby' && (
        <>
          <div className="my-5 flex items-center gap-3 text-sm text-ink/70">
            <span className="h-0.5 flex-1 bg-ink/20" />
            {room.hostPlayerId ? '내 화면 (참가자와 같아요)' : '참가자들이 보는 화면'}
            <span className="h-0.5 flex-1 bg-ink/20" />
          </div>
          {room.hostPlayerId && <MeBar state={pub} meId={room.hostPlayerId} />}
          {ctx && <PartyView ctx={ctx} />}
        </>
      )}
    </Shell>
  )
}

// ── 진행자 이어받기 ─────────────────────────────────────

function TakeoverApp({ code }: { code: string }) {
  const { state, requestState } = useParty(code)
  useEffect(() => {
    if (state) return
    requestState()
    const id = window.setInterval(requestState, 3000)
    return () => window.clearInterval(id)
  }, [state, requestState])
  const take = () => {
    if (!state) return
    if (!window.confirm('이 폰이 새 진행자가 됩니다. 원래 진행자 폰은 더 이상 진행할 수 없어요. 계속할까요?')) return
    const now = Date.now()
    const room: Room = {
      code,
      rev: state.rev + 1,
      epoch: Math.max(now, (state.epoch ?? 0) + 1),
      banned: state.kicked ?? [],
      teamCount: state.teamCount,
      players: state.players.map((p) => ({ id: p.id, name: p.name, role: p.role, team: p.team, score: p.score, lastSeen: p.online ? now : 0 })),
      teamScores: [...state.teamScores],
      view: 'lobby',
      game: null,
      hostPlayerId: null,
      used: {},
    }
    // 원래 진행자 폰이 결과 화면에서 꺼졌다면, 아직 안 더해진 그 판 점수를 더해 준다
    const g = state.game
    const awards = g && 'awards' in g ? g.awards : undefined
    if (awards && !state.gameCommitted) {
      for (const [pid, pts] of Object.entries(awards.ind)) {
        const p = room.players.find((x) => x.id === pid)
        if (p) p.score += pts
      }
      awards.team.forEach((pts, i) => {
        if (i < room.teamScores.length) room.teamScores[i] += pts
      })
    }
    localStorage.setItem(`party-room-${code}`, JSON.stringify(room))
    location.search = `?host=${code}`
  }
  const pg = state?.game
  const pend = pg && 'awards' in pg && pg.awards && !state?.gameCommitted ? pg.awards.ind : {}
  const top = state ? state.players.map((p) => ({ ...p, score: p.score + (pend[p.id] ?? 0) })).sort((a, b) => b.score - a.score).slice(0, 5) : []
  return (
    <Shell>
      <LocalBanner />
      <div className="card mt-6 space-y-3 text-center">
        <p className="font-display text-2xl">{code}번 방 진행 이어받기</p>
        {!state ? (
          <p className="text-ink/75">방의 마지막 상태를 받는 중… 참가자 폰이 하나라도 방에 들어가 있으면 몇 초 안에 받아져요.</p>
        ) : (
          <>
            <p className="text-ink/80">
              참가자 {state.players.length}명{state.teamCount ? ` · ${state.teamCount}팀 (${state.teamScores.join(' / ')}점)` : ''}
            </p>
            <p className="text-sm text-ink/75">상위: {top.map((p) => `${p.name} ${p.score}점`).join(', ')}</p>
            <p className="text-sm text-hot">점수·팀·참가자는 그대로 이어지고, 진행 중이던 판은 다시 해야 해요.</p>
            <button className="btn btn-pink w-full" onClick={take}>
              이 폰으로 진행 이어받기
            </button>
          </>
        )}
      </div>
    </Shell>
  )
}

function App() {
  const host = params.get('host')
  const join = params.get('r')
  const tv = params.get('tv')
  if (host && /^\d{4}$/.test(host)) return <HostApp code={host} />
  if (tv && /^\d{4}$/.test(tv)) return <TvApp code={tv} />
  const takeover = params.get('takeover')
  if (takeover && /^\d{4}$/.test(takeover)) return <TakeoverApp code={takeover} />
  if (join && /^\d{4}$/.test(join)) return <PlayerApp code={join} />
  return <Home />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
