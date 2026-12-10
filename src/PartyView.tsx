import { TEAMS, GAMES } from './content'
import { PuzzleView } from './puzzles'
import { AnonView, NunchiView, RaceView, SpeedView, TelepathyView, WhoView, type PlayCtx } from './games'
import type { PublicState } from './types'
import { RuleCard, ScoreGuide } from './rules'
import { Confetti, JoinBig, TeamChip, Title } from './ui'
import { CountUp, Reveal } from './fx'

/** 참가자 폰·진행자 폰·TV가 함께 쓰는 본 화면 */
export function PartyView({ ctx }: { ctx: PlayCtx }) {
  const { state } = ctx
  if (state.view === 'scores') return <Scoreboard state={state} meId={ctx.meId} />
  if (state.view === 'awards') return <Ceremony state={state} />
  const g = state.game
  if (state.view === 'game' && g) return (
    <>
      {g.intro ? (
        <RuleCard g={g} state={state} />
      ) : (
        <>
          <ModeBadge state={state} />
          <Reveal g={g} state={state} meId={ctx.meId}>
            <GameSwitch ctx={ctx} />
          </Reveal>
        </>
      )}
    </>
  )
  return <Lobby state={state} meId={ctx.meId} showJoin={ctx.showJoin} />
}

function ModeBadge({ state }: { state: PublicState }) {
  const g = state.game!
  const label = g.kind === 'who' ? '점수 없음 · 재미로!' : g.team && state.teamCount ? '팀전' : '개인전'
  return (
    <div className="mb-3 text-center">
      <span className="inline-block -rotate-2 rounded-full border-2 border-ink bg-white px-3 py-0.5 text-xs font-extrabold tracking-wide">{label}</span>
    </div>
  )
}

function GameSwitch({ ctx }: { ctx: PlayCtx }) {
  const g = ctx.state.game
  if (g) {
    switch (g.kind) {
      case 'speed':
        return <SpeedView ctx={ctx} g={g} />
      case 'telepathy':
        return <TelepathyView ctx={ctx} g={g} />
      case 'nunchi':
        return <NunchiView ctx={ctx} g={g} />
      case 'who':
        return <WhoView ctx={ctx} g={g} />
      case 'anon':
        return <AnonView ctx={ctx} g={g} />
      case 'race':
        return <RaceView ctx={ctx} g={g} />
      case 'memory':
      case 'order':
        return <PuzzleView ctx={ctx} g={g} />
    }
  }
  return null
}

export function MeBar({ state, meId }: { state: PublicState; meId: string }) {
  const me = state.players.find((p) => p.id === meId)
  if (!me) return null
  return (
    <div className="mb-4 flex items-center gap-2 rounded-xl border-[2.5px] border-ink bg-white px-3 py-2 shadow-[3px_3px_0_#17141f]">
      <span className="font-display truncate text-xl">{me.name}</span>
      <TeamChip team={me.team} small />
      <span className="font-display ml-auto rounded-lg border-2 border-ink bg-gold px-2 text-xl"><CountUp value={me.score} />점</span>
    </div>
  )
}

function Lobby({ state, meId, showJoin }: { state: PublicState; meId: string | null; showJoin?: boolean }) {
  const me = state.players.find((p) => p.id === meId)
  if (showJoin) {
    return (
      <div>
        <JoinBig code={state.code} />
        <PlayerGrid state={state} meId={null} />
      </div>
    )
  }
  return (
    <div>
      <div className="card mb-4 py-8 text-center">
        <p className="eyebrow">Waiting</p>
        <p className="font-display mt-2 text-3xl">곧 게임이 시작돼요</p>
        {me?.team != null && (
          <p className="font-display mt-3 text-2xl" style={{ color: TEAMS[me.team].color }}>
            나는 {TEAMS[me.team].name}
          </p>
        )}
        <p className="mt-2 text-ink/75">진행자 화면을 봐 주세요</p>
      </div>
      <PlayerGrid state={state} meId={meId} />
    </div>
  )
}

export function PlayerGrid({ state, meId, onTap, onRemove }: { state: PublicState; meId: string | null; onTap?: (id: string) => void; onRemove?: (id: string) => void }) {
  const groups = state.teamCount ? Array.from({ length: state.teamCount }, (_, t) => t) : [null]
  return (
    <div className={`grid gap-3 ${state.teamCount === 3 ? 'grid-cols-1 sm:grid-cols-3' : state.teamCount === 2 ? 'grid-cols-2' : 'grid-cols-1'}`}>
      {groups.map((t) => {
        const list = state.players.filter((p) => (t == null ? true : p.team === t))
        return (
          <div key={String(t)} className="card p-3" style={t != null ? { background: TEAMS[t].soft } : undefined}>
            <p className="font-display mb-2 text-lg" style={{ color: t != null ? TEAMS[t].color : undefined }}>
              {t != null ? TEAMS[t].name : '참가자'} {list.length}명
            </p>
            <div className="flex flex-wrap gap-1.5">
              {list.map((p) => (
                <span
                  key={p.id}
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-sm ${p.id === meId ? 'border-ink bg-neon font-bold text-white' : 'border-ink bg-white'} ${p.online ? '' : 'opacity-40'} ${onTap ? 'cursor-pointer' : ''}`}
                  onClick={() => onTap?.(p.id)}
                >
                                    {p.name}
                  {onRemove && (
                    <button
                      className="ml-0.5 text-ink/70"
                      onClick={(e) => {
                        e.stopPropagation()
                        onRemove(p.id)
                      }}
                    >
                      ✕
                    </button>
                  )}
                </span>
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}

function Scoreboard({ state, meId }: { state: PublicState; meId: string | null }) {
  const rows = [...state.players].sort((a, b) => b.score - a.score)
  return (
    <div>
      <Title>점수판</Title>
      {state.teamCount > 0 && (
        <div className={`mb-4 grid gap-2 ${state.teamCount === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
          {state.teamScores.map((s, i) => (
            <div key={i} className="card p-3 text-center" style={{ background: TEAMS[i].soft }}>
              <p className="font-display text-lg" style={{ color: TEAMS[i].color }}>
                {TEAMS[i].name}
              </p>
              <p className="font-display text-4xl">{s}</p>
            </div>
          ))}
        </div>
      )}
      <ol className="space-y-1.5">
        {rows.map((p) => {
          const rank = rows.filter((o) => o.score > p.score).length + 1
          return (
            <li key={p.id} className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 ${p.id === meId ? 'border-ink bg-neon/15' : 'border-ink bg-white'}`}>
              <span className={`font-display inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-ink text-base ${rank === 1 ? 'bg-gold' : rank === 2 ? 'bg-[#d9dde6]' : rank === 3 ? 'bg-[#f0a46b]' : 'bg-white'}`}>{rank}</span>
              <span className="font-display truncate text-lg">{p.name}</span>
              <TeamChip team={p.team} small />
              <span className="font-display ml-auto text-lg">{p.score}점</span>
            </li>
          )
        })}
      </ol>
      <ScoreGuide teamCount={state.teamCount} />
    </div>
  )
}

function Ceremony({ state }: { state: PublicState }) {
  const rows = [...state.players].sort((a, b) => b.score - a.score)
  const scores = [...new Set(rows.map((r) => r.score))].filter((s) => s > 0).slice(0, 3)
  const podium = scores.map((s) => rows.filter((r) => r.score === s))
  const bestTeam = state.teamCount ? Math.max(...state.teamScores) : 0
  const winTeams = state.teamCount && bestTeam > 0 ? state.teamScores.flatMap((s, i) => (s === bestTeam ? [i] : [])) : []
  const medalColor = ['#e5a100', '#7c8594', '#b8642f']
  return (
    <div className="text-center">
      <Confetti />
      <Title>시상식</Title>
      {winTeams.length > 0 && (
        <div className="pop burst card mb-4 py-6">
          <p className="eyebrow">Champion</p>
          <p className="font-display mt-1 text-5xl">
            {winTeams.map((t) => (
              <span key={t} className="mx-1 inline-block -rotate-2 border-[3px] border-ink px-3 shadow-[4px_4px_0_#17141f]" style={{ background: t === 2 ? '#ffd23f' : TEAMS[t].color, color: t === 2 ? '#17141f' : '#fff' }}>
                {TEAMS[t].name}{' '}
              </span>
            ))}
          </p>
          <p className="font-display mt-1 text-xl text-ink/80">{bestTeam}점</p>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-3 sm:items-end">
        {podium.map((ps, i) => (
          <div
            key={i}
            className={`pop card ${i === 0 ? 'bg-gold sm:order-2 sm:py-12' : i === 1 ? 'sm:order-1 sm:py-8' : 'sm:order-3 sm:py-5'}`}
            style={{ animationDelay: `${0.3 + (2 - i) * 0.4}s` }}
          >
            <p className="comic-num font-display text-5xl" style={i ? { color: medalColor[i] } : undefined}>{i + 1}<span className="text-xl">{i === 0 ? 'st' : i === 1 ? 'nd' : 'rd'}</span></p>
            <p className={`font-display text-balance ${ps.length > 3 ? 'text-xl' : i === 0 ? 'text-4xl' : 'text-3xl'}`}>{ps.map((p) => p.name).join(', ')}</p>
            <p className="text-ink/75">{ps[0].score}점</p>
          </div>
        ))}
      </div>
      {podium.length > 0 && <p className="stamp font-display mx-auto mt-6 inline-block border-[3px] border-ink bg-pink px-4 py-1 text-2xl text-white">MVP {podium[0].map((p) => p.name).join(', ')}!</p>}
    </div>
  )
}

export function gameTitle(state: PublicState): string {
  const g = state.game
  if (state.view === 'scores') return '점수판'
  if (state.view === 'awards') return '시상식'
  return g && state.view === 'game' ? `${GAMES[g.kind].emoji} ${GAMES[g.kind].title}` : '대기실'
}
