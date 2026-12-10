import { useEffect, useRef, useState } from 'react'
import { TEAMS } from './content'
import type { PublicGame, PublicState } from './types'
import { AwardsBox, Bar, Confetti, CountdownBig, nameOf, playerOf, TeamChip, Title, useCountdown, vibrate, Waiting } from './ui'

export interface PlayCtx {
  state: PublicState
  meId: string | null
  mine: Record<string, unknown>
  submit(key: string, value: unknown): void
  sendTaps(gameId: string, count: number): void
  /** TV 화면: 대기실에서 QR을 크게 보여 준다 */
  showJoin?: boolean
}

export function keyOf(g: PublicGame): string {
  return g.kind === 'anon' ? `${g.id}:${g.phase}:${g.idx}` : `${g.id}:${g.phase}`
}

type G<K extends PublicGame['kind']> = Extract<PublicGame, { kind: K }>

export function teamColor(state: PublicState, id: string): string | undefined {
  const t = playerOf(state, id)?.team
  return t == null ? undefined : TEAMS[t].color
}

function Spectating({ state, ids, text }: { state: PublicState; ids: string[]; text: string }) {
  return (
    <div className="card py-10 text-center">
      <p className="font-display text-2xl">{text}</p>
      <Waiting state={state} ids={ids} />
    </div>
  )
}

/** 결과 목록: 위에서부터 순위 */
export function RankList({ state, rows, meId, fmt }: { state: PublicState; rows: { id: string; value: number | null }[]; meId: string | null; fmt: (v: number | null) => string }) {
  return (
    <ol className="space-y-1.5">
      {rows.map((r) => {
        const mine = r.id === meId
        const rank = rows.filter((o) => o.value != null && (r.value == null || o.value !== r.value) && rows.indexOf(o) < rows.indexOf(r)).length + 1
        return (
          <li
            key={r.id}
            className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 ${mine ? 'border-ink bg-neon/15' : 'border-ink bg-white'}`}
          >
            <RankBadge rank={rank} />
            <span className="font-display truncate text-lg" style={{ color: teamColor(state, r.id) }}>
              {nameOf(state, r.id)}
            </span>
            <span className="font-display ml-auto text-lg">{fmt(r.value)}</span>
          </li>
        )
      })}
    </ol>
  )
}

// ── 순발력 대결 ──────────────────────────────────────────

export function SpeedView({ ctx, g }: { ctx: PlayCtx; g: G<'speed'> }) {
  const { state, meId } = ctx
  const isTap = g.sub === 'tap'
  if (g.phase === 'result') {
    const rows = Object.entries(g.results ?? {})
      .map(([id, value]) => ({ id, value }))
      .sort((a, b) => {
        if (a.value == null) return 1
        if (b.value == null) return -1
        return isTap ? b.value - a.value : a.value - b.value
      })
    return (
      <div>
        <Title>{isTap ? `${g.seconds}초 연타 결과` : '반응속도 결과'}</Title>
        <RankList state={state} rows={rows} meId={meId} fmt={(v) => (v == null ? (isTap ? '-' : '부정 출발') : isTap ? `${v}번` : `${(v / 1000).toFixed(3)}초`)} />
        <AwardsBox state={state} awards={g.awards} unit={(v) => (isTap ? `평균 ${v.toFixed(1)}번` : `평균 ${(v / 1000).toFixed(3)}초`)} />
      </div>
    )
  }
  if (!meId) return <Spectating state={state} ids={g.submitted} text={isTap ? `${g.seconds}초 동안 최대한 많이 터치!` : '화면이 번쩍이는 순간 터치!'} />
  const done = g.submitted.includes(meId) || keyOf(g) in ctx.mine
  if (done) {
    const v = ctx.mine[keyOf(g)] as number | null | undefined
    return (
      <div className="card py-10 text-center">
        <p className="font-display text-4xl text-neon">
          {v === undefined ? '기록 완료!' : v == null ? (isTap ? '기록 완료!' : '😱 부정 출발!') : isTap ? `${v}번!` : `${(v / 1000).toFixed(3)}초!`}
        </p>
        <Waiting state={state} ids={g.submitted} />
      </div>
    )
  }
  return isTap ? <TapRound key={g.id} seconds={g.seconds} onDone={(n) => ctx.submit(keyOf(g), n)} /> : <ReactionRound key={g.id} delayMs={g.delayMs} onDone={(ms) => ctx.submit(keyOf(g), ms)} />
}

function TapRound({ seconds, onDone }: { seconds: number; onDone: (n: number) => void }) {
  const [startAt] = useState(() => Date.now() + 3000)
  const left = useCountdown(startAt)
  const [count, setCount] = useState(0)
  const countRef = useRef(0)
  const [now, setNow] = useState(() => Date.now())
  const ended = useRef(false)
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 50)
    return () => window.clearInterval(id)
  }, [])
  const remain = Math.max(0, startAt + seconds * 1000 - now)
  useEffect(() => {
    if (left === 0 && remain === 0 && !ended.current) {
      ended.current = true
      vibrate(200)
      onDone(countRef.current)
    }
  }, [left, remain, onDone])
  if (left) return <CountdownBig n={left} />
  return (
    <div className="flex flex-col items-center gap-4">
      <p className={`font-display text-4xl ${remain < 3000 ? 'wobble text-pink' : 'text-ink'}`}>{(remain / 1000).toFixed(1)}초</p>
      <button
        className="press font-display flex h-[55vh] w-full items-center justify-center rounded-3xl bg-pink text-8xl text-white"
        onPointerDown={() => {
          if (remain <= 0) return
          countRef.current += 1
          setCount(countRef.current)
        }}
      >
        <span key={count} className="pop comic-num text-[7rem] leading-none">{count}</span>
      </button>
      <p className="font-bold text-ink/75">한 손가락으로만! ☝️</p>
    </div>
  )
}

function ReactionRound({ delayMs, onDone }: { delayMs: number; onDone: (ms: number | null) => void }) {
  const [startAt] = useState(() => Date.now() + 3000)
  const left = useCountdown(startAt)
  const [stage, setStage] = useState<'wait' | 'go' | 'done'>('wait')
  const greenAt = useRef(0)
  const finished = useRef(false)
  const finish = (v: number | null) => {
    if (finished.current) return
    finished.current = true
    setStage('done')
    onDone(v)
  }
  useEffect(() => {
    if (left !== 0) return
    const t1 = window.setTimeout(() => {
      greenAt.current = performance.now()
      setStage('go')
      vibrate(80)
    }, delayMs)
    return () => window.clearTimeout(t1)
  }, [left, delayMs])
  useEffect(() => {
    if (stage !== 'go') return
    const t = window.setTimeout(() => finish(2000), 2000)
    return () => window.clearTimeout(t)
  })
  if (left) return <CountdownBig n={left} />
  return (
    <button
      className={`press font-display flex h-[70vh] w-full flex-col items-center justify-center rounded-3xl text-6xl ${stage === 'go' ? 'burst text-ink' : 'bg-pink text-white'}`}
      onPointerDown={() => {
        if (stage === 'wait') finish(null)
        else if (stage === 'go') finish(performance.now() - greenAt.current)
      }}
    >
      <span className={stage === 'go' ? 'stamp comic-num text-[6rem]' : ''}>{stage === 'go' ? '지금!!' : '기다려…'}</span>
      <span className="mt-4 font-sans text-xl font-bold opacity-80">{stage === 'go' ? '빨리 터치!' : '노랗게 번쩍이면 터치'}</span>
    </button>
  )
}

// ── 이심전심 ────────────────────────────────────────────

export function TelepathyView({ ctx, g }: { ctx: PlayCtx; g: G<'telepathy'> }) {
  const { state, meId } = ctx
  const [text, setText] = useState('')
  const [editing, setEditing] = useState(false)
  if (g.phase === 'result') {
    const groups = g.groups ?? []
    const max = groups[0]?.members.length ?? 1
    return (
      <div>
        <Title sub={g.question}>이심전심 결과</Title>
        <div className="space-y-2">
          {groups.map((grp, i) => {
            const mineIn = meId != null && grp.members.includes(meId)
            return (
              <div key={grp.key} className={i === 0 ? 'pop' : ''}>
                <Bar value={grp.members.length} max={max} color={i === 0 ? '#2f6bff' : '#ff4f2e'} label={`${mineIn ? '👉 ' : ''}${grp.label}`} right={`${grp.members.length}명`} />
                <p className="mt-0.5 px-2 text-sm text-ink/75">
                  {grp.members.map((m, j) => (
                    <span key={m} style={{ color: teamColor(state, m) }}>
                      {j ? ', ' : ''}
                      {nameOf(state, m)}
                    </span>
                  ))}
                </p>
              </div>
            )
          })}
        </div>
        <AwardsBox state={state} awards={g.awards} unit={(v) => `팀 일치율 ${Math.round(v * 100)}%`} />
      </div>
    )
  }
  const key = keyOf(g)
  const myAnswer = ctx.mine[key] as string | undefined
  const sent = meId != null && (g.submitted.includes(meId) || myAnswer != null)
  return (
    <div>
      <Title sub={g.team && state.teamCount ? '같은 팀과 같은 답을 쓰면 점수!' : '가장 많은 사람과 같은 답을 쓰면 점수!'}>{g.question}</Title>
      {!meId ? (
        <Spectating state={state} ids={g.submitted} text="모두 답을 쓰는 중…" />
      ) : sent && !editing ? (
        <div className="card text-center">
          <p className="text-ink/75">내 답</p>
          <p className="font-display my-2 text-4xl text-neon">{myAnswer ?? '제출 완료'}</p>
          <button className="btn btn-ghost mt-2 text-base" onClick={() => { setText(myAnswer ?? ''); setEditing(true) }}>
            고치기
          </button>
          <Waiting state={state} ids={g.submitted} />
        </div>
      ) : (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            if (!text.trim()) return
            ctx.submit(key, text.trim())
            setEditing(false)
          }}
        >
          <input className="input text-center text-2xl" maxLength={20} value={text} onChange={(e) => setText(e.target.value)} placeholder="한 단어로!" autoFocus />
          <button className="btn btn-primary w-full" disabled={!text.trim()}>
            제출
          </button>
        </form>
      )}
    </div>
  )
}

// ── 눈치게임 ────────────────────────────────────────────

export function NunchiView({ ctx, g }: { ctx: PlayCtx; g: G<'nunchi'> }) {
  const { state, meId } = ctx
  const [sel, setSel] = useState<number | null>(null)
  const nums = Array.from({ length: g.max }, (_, i) => i + 1)
  if (g.phase === 'result') {
    const by = new Map<number, string[]>()
    for (const [id, n] of Object.entries(g.picks ?? {})) by.set(n, [...(by.get(n) ?? []), id])
    const winnerNum = g.winner ? g.picks?.[g.winner] : null
    return (
      <div>
        {g.winner && <Confetti />}
        <div className={`pop card mb-4 text-center ${g.winner ? 'burst' : ''}`}>
          <p className="font-bold text-ink/80">혼자 고른 가장 작은 숫자</p>
          {g.winner ? (
            <>
              <p className="comic-num font-display text-8xl">{winnerNum}</p>
              <p className="font-display mt-1 text-3xl" style={{ color: teamColor(state, g.winner) }}>
                {nameOf(state, g.winner)}
              </p>
            </>
          ) : (
            <p className="font-display my-3 text-3xl">전부 겹쳤어요! 승자 없음 😂</p>
          )}
        </div>
        <div className="grid grid-cols-4 gap-2">
          {nums.map((n) => {
            const ids = by.get(n) ?? []
            const unique = ids.length === 1
            return (
              <div
                key={n}
                className={`rounded-xl border p-2 text-center ${n === winnerNum ? 'border-ink bg-gold shadow-[3px_3px_0_#17141f]' : unique ? 'border-ink bg-neon/15' : ids.length ? 'border-ink bg-ink/[0.06] text-ink/40' : 'border-dashed border-ink/30 text-ink/25'}`}
              >
                <p className="font-display text-2xl">{n}</p>
                <p className="text-xs leading-tight text-ink/80">
                  {ids.map((id) => (
                    <span key={id} className={`block truncate ${!unique ? 'line-through' : ''} ${id === meId ? 'font-bold text-neon' : ''}`}>
                      {nameOf(state, id)}
                    </span>
                  ))}
                </p>
              </div>
            )
          })}
        </div>
        <AwardsBox state={state} awards={g.awards} unit={(v) => `안 겹친 비율 ${Math.round(v * 100)}%`} />
      </div>
    )
  }
  const key = keyOf(g)
  const mine = ctx.mine[key] as number | undefined
  const sent = meId != null && (g.submitted.includes(meId) || mine != null)
  return (
    <div>
      <Title sub="다른 사람과 겹치면 탈락! 혼자 고른 숫자 중 가장 작은 사람이 승리">숫자를 고르세요</Title>
      {!meId ? (
        <Spectating state={state} ids={g.submitted} text="눈치 보는 중…" />
      ) : sent ? (
        <div className="card text-center">
          <p className="text-ink/75">내 숫자</p>
          <p className="pop comic-num font-display my-2 text-8xl">{mine ?? '?'}</p>
          <Waiting state={state} ids={g.submitted} />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2">
            {nums.map((n) => (
              <button key={n} className={`btn py-3 font-display text-3xl ${sel === n ? 'btn-primary translate-x-[3px] translate-y-[3px] shadow-none' : 'btn-ghost'}`} onClick={() => setSel(n)}>
                {n}
              </button>
            ))}
          </div>
          <button className="btn btn-pink mt-4 w-full" disabled={sel == null} onClick={() => sel != null && ctx.submit(key, sel)}>
            {sel == null ? '숫자를 눌러 주세요' : `${sel}번으로 확정!`}
          </button>
        </>
      )}
    </div>
  )
}

// ── 우리 중에 누구? ──────────────────────────────────────

export function WhoView({ ctx, g }: { ctx: PlayCtx; g: G<'who'> }) {
  const { state, meId } = ctx
  if (g.phase === 'result') {
    const tally = g.tally ?? []
    const top = tally[0]?.count ?? 0
    const winners = tally.filter((t) => t.count === top)
    return (
      <div>
        <Confetti />
        <Title>{g.question}</Title>
        <div className="pop burst card mb-4 text-center">
          <p className="eyebrow">1위</p>
          <p className="font-display mt-2 text-5xl">{winners.map((w) => nameOf(state, w.id)).join(', ')}</p>
          <p className="mt-1 text-ink/75">{top}표</p>
        </div>
        <div className="space-y-1.5">
          {tally.slice(winners.length, winners.length + 7).map((t) => (
            <Bar key={t.id} value={t.count} max={top} color="#ff4f2e" label={nameOf(state, t.id)} right={`${t.count}표`} />
          ))}
        </div>
      </div>
    )
  }
  const key = keyOf(g)
  const mine = ctx.mine[key] as string | undefined
  const sent = meId != null && (g.submitted.includes(meId) || mine != null)
  return (
    <div>
      <Title sub="익명 투표 · 점수 없이 재미로! 누가 누굴 골랐는지는 안 보여요">{g.question}</Title>
      {!meId ? (
        <Spectating state={state} ids={g.submitted} text="투표 중…" />
      ) : sent ? (
        <div className="card text-center">
          <p className="text-ink/75">내 선택</p>
          <p className="font-display my-2 text-4xl text-neon">{mine ? nameOf(state, mine) : '투표 완료'}</p>
          <Waiting state={state} ids={g.submitted} label="투표" />
        </div>
      ) : (
        <PlayerPicker state={state} exclude={[]} onPick={(id) => ctx.submit(key, id)} />
      )}
    </div>
  )
}

function PlayerPicker({ state, exclude, onPick }: { state: PublicState; exclude: string[]; onPick: (id: string) => void }) {
  const [sel, setSel] = useState<string | null>(null)
  const list = state.players.filter((p) => !exclude.includes(p.id)).sort((a, b) => a.name.localeCompare(b.name, 'ko'))
  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        {list.map((p) => (
          <button
            key={p.id}
            className={`btn truncate px-2 py-3 text-lg ${sel === p.id ? 'btn-primary translate-x-[3px] translate-y-[3px] shadow-none' : 'btn-ghost'}`}
            onClick={() => setSel(p.id)}
          >
            {p.name}
          </button>
        ))}
      </div>
      <button className="btn btn-pink sticky bottom-3 mt-4 w-full" disabled={!sel} onClick={() => sel && onPick(sel)}>
        {sel ? `${nameOf(state, sel)}(으)로 결정!` : '한 명을 골라 주세요'}
      </button>
    </>
  )
}

// ── 익명 답변 맞히기 ─────────────────────────────────────

export function AnonView({ ctx, g }: { ctx: PlayCtx; g: G<'anon'> }) {
  const { state, meId } = ctx
  const [text, setText] = useState('')
  const [editing, setEditing] = useState(false)
  const writeKey = `${g.id}:write:0`
  const myAnswer = ctx.mine[writeKey] as string | undefined

  if (g.phase === 'write') {
    const sent = meId != null && (g.submitted.includes(meId) || myAnswer != null)
    return (
      <div>
        <Title sub="다른 사람은 내가 쓴 줄 몰라요. 나중에 누가 썼는지 맞혀요!">{g.question}</Title>
        {!meId ? (
          <Spectating state={state} ids={g.submitted} text="모두 답변을 쓰는 중…" />
        ) : sent && !editing ? (
          <div className="card text-center">
            <p className="text-ink/75">내 답변</p>
            <p className="font-display my-2 text-2xl text-neon">{myAnswer ?? '제출 완료'}</p>
            <button className="btn btn-ghost mt-2 text-base" onClick={() => { setText(myAnswer ?? ''); setEditing(true) }}>
              고치기
            </button>
            <Waiting state={state} ids={g.submitted} />
          </div>
        ) : (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault()
              if (!text.trim()) return
              ctx.submit(writeKey, text.trim())
              setEditing(false)
            }}
          >
            <textarea className="input h-32 resize-none" maxLength={60} value={text} onChange={(e) => setText(e.target.value)} placeholder="60자 이내로 써 주세요" autoFocus />
            <button className="btn btn-primary w-full" disabled={!text.trim()}>
              제출
            </button>
          </form>
        )}
      </div>
    )
  }
  if (g.phase === 'review') {
    return (
      <div className="card py-10 text-center">
        <p className="eyebrow">Ready</p>
        <p className="font-display mt-2 text-2xl">답변 {g.answerCount}개가 모였어요</p>
        <p className="mt-1 text-ink/75">곧 하나씩 공개됩니다!</p>
      </div>
    )
  }
  if (g.phase === 'done') {
    const rows = state.players.map((p) => ({ id: p.id, value: g.correct?.[p.id] ?? 0 })).sort((a, b) => (b.value ?? 0) - (a.value ?? 0))
    return (
      <div>
        <Title sub={g.question}>누가 제일 잘 맞혔을까?</Title>
        <RankList state={state} rows={rows} meId={meId} fmt={(v) => `${v ?? 0}개`} />
        <AwardsBox state={state} awards={g.awards} unit={(v) => `평균 ${v.toFixed(1)}개`} />
      </div>
    )
  }
  const isMine = myAnswer != null && g.current?.trim() === myAnswer.trim()
  const key = keyOf(g)
  const guess = ctx.mine[key] as string | undefined
  return (
    <div>
      <p className="font-display mb-2 text-center text-ink/75">
        {g.question} · {g.idx + 1}/{g.total}
      </p>
      <div key={g.idx} className="pop card mb-4 bg-gold/40 py-8 text-center">
        <p className="font-display text-3xl leading-snug">“{g.current}”</p>
      </div>
      {g.phase === 'reveal' ? (
        <div className="pop card text-center">
          <p className="text-ink/75">이 답변의 주인공은…</p>
          <p className="font-display my-2 text-5xl text-hot" style={{ color: g.author ? teamColor(state, g.author) : undefined }}>
            {nameOf(state, g.author)}
          </p>
          {meId && guess && guess === g.author && <p className="font-display text-2xl text-neon">정답!</p>}
          {meId && guess && guess !== g.author && <p className="font-display text-xl text-ink/75">아쉽다! 나는 {nameOf(state, guess)}을(를) 골랐어요</p>}
          <p className="mt-3 text-ink/80">
            맞힌 사람 {g.lastCorrect?.length ?? 0}명{g.lastCorrect?.length ? `: ${g.lastCorrect.map((id) => nameOf(state, id)).join(', ')}` : ''}
          </p>
        </div>
      ) : !meId ? (
        <Spectating state={state} ids={g.submitted} text="누가 썼을까?" />
      ) : isMine ? (
        <div className="card text-center">
          <p className="font-display text-3xl">내 답변이에요! 🤫</p>
          <p className="mt-1 text-ink/75">표정 관리!</p>
          <Waiting state={state} ids={g.submitted} label="투표" exclude={meId} />
        </div>
      ) : guess || g.submitted.includes(meId) ? (
        <div className="card text-center">
          <p className="text-ink/75">내 추리</p>
          <p className="font-display my-2 text-4xl text-neon">{guess ? nameOf(state, guess) : '투표 완료'}</p>
          <Waiting state={state} ids={g.submitted} label="투표" />
        </div>
      ) : (
        <PlayerPicker key={g.idx} state={state} exclude={[meId]} onPick={(id) => ctx.submit(key, id)} />
      )}
    </div>
  )
}

// ── 달리기 경주 ──────────────────────────────────────────

export function RaceView({ ctx, g }: { ctx: PlayCtx; g: G<'race'> }) {
  const { state, meId } = ctx
  const track = <RaceTrack state={state} g={g} meId={meId} />
  if (g.phase === 'result') {
    const teamOn = g.team && state.teamCount > 0
    const winnerName = teamOn ? TEAMS[Number(g.winner)]?.name : nameOf(state, g.winner)
    return (
      <div>
        <Confetti />
        <div className="pop burst card mb-4 text-center">
          <p className="eyebrow">Finish</p>
          <p className="font-display mt-1 text-4xl" style={{ color: teamOn && g.winner != null ? TEAMS[Number(g.winner)]?.color : '#e5531a' }}>
            {g.winner != null ? `${winnerName} 우승!` : '경기 종료'}
          </p>
        </div>
        {track}
        <AwardsBox state={state} awards={g.awards} unit={(v) => `${Math.min(100, Math.round(v * 100))}%`} />
      </div>
    )
  }
  return (
    <div>
      {track}
      {meId ? <RaceTapper key={g.id} gameId={g.id} send={ctx.sendTaps} initial={g.taps[meId] ?? 0} /> : <p className="font-display mt-6 text-center text-2xl text-ink/80">달리는 중!</p>}
    </div>
  )
}

function RaceTapper({ gameId, send, initial }: { gameId: string; send: (id: string, n: number) => void; initial: number }) {
  // 중간에 새로고침한 경우: 이미 달린 만큼부터 이어서, 카운트다운 없이
  const [startAt] = useState(() => (initial > 0 ? 0 : Date.now() + 3000))
  const left = useCountdown(startAt)
  const [count, setCount] = useState(initial)
  const countRef = useRef(initial)
  const sentRef = useRef(initial)
  useEffect(() => {
    const id = window.setInterval(() => {
      if (countRef.current !== sentRef.current) {
        sentRef.current = countRef.current
        send(gameId, countRef.current)
      }
    }, 700)
    return () => window.clearInterval(id)
  }, [gameId, send])
  if (left) return <CountdownBig n={left} />
  return (
    <button
      className="press font-display mt-4 flex h-[42vh] w-full flex-col items-center justify-center rounded-3xl bg-neon text-6xl text-white"
      onPointerDown={() => {
        countRef.current += 1
        setCount(countRef.current)
      }}
    >
      달려!
      <span key={count} className="pop mt-2 text-3xl">{count}</span>
    </button>
  )
}

function RaceTrack({ state, g, meId }: { state: PublicState; g: G<'race'>; meId: string | null }) {
  const cap = (key: string, v: number) => (g.phase === 'result' && key !== g.winner ? Math.min(v, 0.99) : v)
  const lanes: { key: string; label: string; color: string; runner: string; value: number }[] = []
  if (g.team && state.teamCount) {
    for (let t = 0; t < state.teamCount; t++) {
      const members = state.players.filter((p) => p.team === t && (p.online || (g.taps[p.id] ?? 0) > 0))
      const sum = members.reduce((a, p) => a + (g.taps[p.id] ?? 0), 0)
      lanes.push({ key: String(t), label: TEAMS[t].name, color: TEAMS[t].color, runner: TEAMS[t].runner, value: cap(String(t), members.length ? sum / members.length / g.goal : 0) })
    }
  } else {
    const all = state.players.map((p) => ({ key: p.id, label: p.name, color: p.id === meId ? '#2f6bff' : '#ff4f2e', runner: '🏃', value: cap(p.id, (g.taps[p.id] ?? 0) / g.goal) }))
    all.sort((a, b) => b.value - a.value)
    const top = all.slice(0, 6)
    const me = all.find((l) => l.key === meId)
    if (me && !top.includes(me)) top.push(me)
    lanes.push(...top)
  }
  const pct = (v: number) => Math.min(100, v * 100)
  const bar = (l: (typeof lanes)[number], h: string, emoji: string) => (
    <div className={`relative ${h} min-w-0 flex-1 overflow-hidden rounded-xl border border-ink bg-white`} style={{ backgroundImage: 'repeating-conic-gradient(#17141f 0 25%, #fff 0 50%)', backgroundSize: '10px 10px', backgroundRepeat: 'repeat-y', backgroundPosition: 'right' }}>
      <div className="absolute inset-y-0 left-0 transition-all duration-500" style={{ width: `${pct(l.value)}%`, background: l.color, opacity: 0.85, borderRight: '2px solid #17141f' }} />
      <span className={`absolute top-1/2 ${emoji} transition-all duration-500`} style={{ left: `calc(${pct(l.value)}% - ${pct(l.value) * 0.3}px)`, transform: 'translateY(-50%) scaleX(-1)' }}>
        {l.runner}
      </span>
    </div>
  )
  // 달리는 중에는 한 줄짜리 얇은 레인으로: 아래 "달려!" 버튼이 화면 안에 들어오게
  if (g.phase !== 'result') {
    return (
      <div className="card space-y-1.5 p-3">
        {lanes.map((l) => (
          <div key={l.key} className="flex items-center gap-2">
            <span className="font-display w-14 shrink-0 truncate text-sm" style={{ color: l.color }}>
              {l.label}
            </span>
            {bar(l, 'h-7', 'text-xl')}
          </div>
        ))}
      </div>
    )
  }
  return (
    <div className="card space-y-2">
      {lanes.map((l) => (
        <div key={l.key}>
          <div className="flex items-center justify-between text-sm">
            <span className="font-display" style={{ color: l.color }}>
              {l.label}
            </span>
            <span className="font-bold text-ink/75">{Math.min(100, Math.round(l.value * 100))}%</span>
          </div>
          <div className="relative h-10 overflow-hidden rounded-xl border border-ink bg-white" style={{ backgroundImage: 'repeating-conic-gradient(#17141f 0 25%, #fff 0 50%)', backgroundSize: '10px 10px', backgroundRepeat: 'repeat-y', backgroundPosition: 'right' }}>
            <div className="absolute inset-y-0 left-0 transition-all duration-500" style={{ width: `${Math.min(100, l.value * 100)}%`, background: l.color, opacity: 0.85, borderRight: '2px solid #17141f' }} />
            <span className="absolute top-1/2 -translate-y-1/2 text-3xl transition-all duration-500" style={{ left: `calc(${Math.min(100, l.value * 100)}% - ${Math.min(100, l.value * 100) * 0.36}px)`, transform: 'translateY(-50%) scaleX(-1)' }}>
              {l.runner}
            </span>
          </div>
        </div>
      ))}
    </div>
  )
}

export function RankBadge({ rank }: { rank: number }) {
  const bg = rank === 1 ? 'bg-gold' : rank === 2 ? 'bg-[#d9dde6]' : rank === 3 ? 'bg-[#f0a46b]' : 'bg-white'
  return <span className={`font-display inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-ink text-base ${bg}`}>{rank}</span>
}

export { TeamChip }
