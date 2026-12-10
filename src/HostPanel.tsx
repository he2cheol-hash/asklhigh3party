import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { GAMES, QUESTION_SETS } from './content'
import {
  anonDuplicates,
  beginGame,
  anonNext,
  anonToggleHidden,
  cycleTeam,
  handleAction,
  removePlayer,
  setTeams,
  setView,
  startGame,
  telepathyGroups,
  telepathyMerge,
  telepathyUnmerge,
  toResult,
  uid,
} from './engine'
import { PlayerGrid } from './PartyView'
import type { GameKind, PublicState, Role, Room, TeamCount } from './types'

type Mutate = (fn: (r: Room) => void | boolean) => void

export function joinUrl(code: string): string {
  return `${location.origin}${location.pathname}?r=${code}`
}

const GAME_BG: Record<GameKind, string> = {
  speed: 'bg-[#ffe1d6]',
  telepathy: 'bg-[#ffe0f0]',
  nunchi: 'bg-[#dff3ff]',
  who: 'bg-[#fff1c2]',
  anon: 'bg-[#e8e2ff]',
  race: 'bg-[#dcf7e3]',
  memory: 'bg-[#ffe9c7]',
  order: 'bg-[#e0f0ff]',
}

export function HostPanel({ room, pub, mutate, addBots }: { room: Room; pub: PublicState; mutate: Mutate; addBots?: (n: number) => void }) {
  const g = room.game
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <NavBtn active={room.view === 'lobby'} onClick={() => mutate((r) => setView(r, 'lobby'))} confirmText={g && !g.committed && room.view === 'game' ? '지금 게임을 끝내고 대기실로 갈까요?' : undefined}>
          대기실
        </NavBtn>
        {g && room.view !== 'game' && <NavBtn onClick={() => mutate((r) => setView(r, 'game'))}>게임 화면</NavBtn>}
        <NavBtn active={room.view === 'scores'} onClick={() => mutate((r) => setView(r, 'scores'))}>
          점수판
        </NavBtn>
        <NavBtn active={room.view === 'awards'} onClick={() => mutate((r) => setView(r, 'awards'))} confirmText="모든 폰에 시상식 화면을 띄울까요?">
          시상식
        </NavBtn>
      </div>
      {room.view === 'game' && g ? <GameControls room={room} pub={pub} mutate={mutate} /> : room.view === 'lobby' ? <LobbyControls room={room} pub={pub} mutate={mutate} addBots={addBots} /> : null}
    </div>
  )
}

function NavBtn({ children, onClick, active, confirmText }: { children: React.ReactNode; onClick: () => void; active?: boolean; confirmText?: string }) {
  return (
    <button
      className={`btn px-3 py-2 text-base ${active ? 'btn-primary' : 'btn-ghost'}`}
      onClick={() => {
        if (confirmText && !window.confirm(confirmText)) return
        onClick()
      }}
    >
      {children}
    </button>
  )
}

// ── 대기실 ──────────────────────────────────────────────

function LobbyControls({ room, pub, mutate, addBots }: { room: Room; pub: PublicState; mutate: Mutate; addBots?: (n: number) => void }) {
  const [tab, setTab] = useState<'people' | 'games'>(() => (room.players.length >= 2 ? 'games' : 'people'))
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 rounded-2xl border-[2.5px] border-ink bg-white p-1">
        {(
          [
            ['people', `① 사람 모으기 · ${room.players.length}명`],
            ['games', '② 게임 고르기'],
          ] as const
        ).map(([k, label]) => (
          <button key={k} className={`rounded-xl py-2.5 text-base font-extrabold ${tab === k ? 'bg-ink text-white' : 'text-ink/75'}`} onClick={() => setTab(k)}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'people' ? <PeopleTab room={room} pub={pub} mutate={mutate} addBots={addBots} onDone={() => setTab('games')} /> : <GamesTab room={room} mutate={mutate} />}
    </div>
  )
}

function PeopleTab({ room, pub, mutate, addBots, onDone }: { room: Room; pub: PublicState; mutate: Mutate; addBots?: (n: number) => void; onDone: () => void }) {
  const [more, setMore] = useState(false)
  const teams = (count: TeamCount, mode: 'random' | 'role' = 'random') => {
    if (room.teamCount > 0 && room.teamScores.some((s) => s > 0) && !window.confirm('팀을 다시 나누면 지금까지의 팀 점수가 0점이 돼요. (개인 점수는 그대로) 계속할까요?')) return
    mutate((r) => setTeams(r, count, mode))
  }
  const hasScores = room.players.some((p) => p.score > 0) || room.teamScores.some((s) => s > 0)
  const teamOptions: [string, () => void, boolean][] = [
    ['팀 없음', () => teams(0), room.teamCount === 0],
    ['학생·선생', () => teams(2, 'role'), false],
    ['2팀', () => teams(2), room.teamCount === 2],
    ['3팀', () => teams(3), room.teamCount === 3],
  ]
  return (
    <>
      <JoinInfo code={room.code} />
      {!room.hostPlayerId && <HostJoin mutate={mutate} />}

      <div className="card space-y-3">
        <div className="flex items-baseline justify-between">
          <p className="font-display text-xl">참가자 {room.players.length}명</p>
          {room.teamCount > 0 && <p className="text-xs text-ink/75">이름을 누르면 팀이 바뀌어요</p>}
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {teamOptions.map(([label, fn, on]) => (
            <button key={label} className={`btn px-0 py-2 text-sm whitespace-nowrap ${on ? 'btn-primary' : 'btn-ghost'}`} onClick={fn}>
              {label}
            </button>
          ))}
        </div>
        <PlayerGrid
          state={pub}
          meId={room.hostPlayerId}
          onTap={room.teamCount ? (id) => mutate((r) => cycleTeam(r, id)) : undefined}
          onRemove={(id) => {
            const p = room.players.find((x) => x.id === id)
            if (p && window.confirm(`${p.name}님을 내보낼까요? 점수도 지워지고, 그 폰으로는 다시 못 들어와요.`)) mutate((r) => removePlayer(r, id))
          }}
        />
      </div>

      {room.players.length >= 2 && (
        <button className="btn btn-pink w-full text-xl" onClick={onDone}>
          다 모였어요 → 게임 고르기
        </button>
      )}

      <button className="w-full py-1 text-sm font-bold text-ink/75" onClick={() => setMore(!more)}>
        {more ? '접기 ▴' : '진행 가이드 · 기타 ▾'}
      </button>
      {more && (
        <div className="space-y-3">
          <HostGuide />
          {(room.banned ?? []).length > 0 && (
            <button className="btn btn-ghost w-full py-2 text-base" onClick={() => mutate((r) => { r.banned = [] })}>
              내보낸 사람 {room.banned.length}명 다시 들어올 수 있게 하기
            </button>
          )}
          {hasScores && (
            <button
              className="btn btn-ghost w-full py-2 text-base"
              onClick={() => {
                if (!window.confirm('모든 개인·팀 점수를 0점으로 되돌릴까요?')) return
                mutate((r) => {
                  for (const p of r.players) p.score = 0
                  r.teamScores = r.teamScores.map(() => 0)
                })
              }}
            >
              점수 초기화
            </button>
          )}
          {addBots && (
            <button className="btn btn-ghost w-full py-2 text-base" onClick={() => addBots(5)}>
              테스트용 봇 5명 추가
            </button>
          )}
        </div>
      )}
    </>
  )
}

function GamesTab({ room, mutate }: { room: Room; mutate: Mutate }) {
  const [launch, setLaunch] = useState<GameKind | null>(null)
  const [teamMode, setTeamMode] = useState(true)
  return (
    <div className="space-y-3">
      {room.teamCount > 0 && (
        <div className="flex items-center gap-2">
          <span className="shrink-0 text-sm font-bold">이번 판</span>
          <button className={`btn flex-1 py-2 text-base ${teamMode ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setTeamMode(true)}>
            팀전
          </button>
          <button className={`btn flex-1 py-2 text-base ${!teamMode ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setTeamMode(false)}>
            개인전
          </button>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2.5">
        {(Object.keys(GAMES) as GameKind[]).map((k) => (
          <button
            key={k}
            className={`flex items-center gap-2 rounded-xl border-[2.5px] border-ink px-3 py-3 text-left transition-[transform,box-shadow] duration-75 ${launch === k ? 'translate-x-[3px] translate-y-[3px] bg-gold shadow-none' : `${GAME_BG[k]} shadow-[3px_3px_0_#17141f]`}`}
            onClick={() => setLaunch(launch === k ? null : k)}
          >
            <span className="text-2xl">{GAMES[k].emoji}</span>
            <span className="font-display text-lg leading-tight">{GAMES[k].title}</span>
          </button>
        ))}
      </div>
      {launch ? (
        <div className="card pop space-y-3">
          <p className="text-sm text-ink/80">{GAMES[launch].desc}</p>
          <Launcher kind={launch} room={room} mutate={mutate} teamMode={teamMode} />
        </div>
      ) : (
        <p className="text-center text-sm text-ink/75">할 게임을 눌러 주세요</p>
      )}
      {room.players.length < 2 && <p className="text-center text-sm font-bold text-hot">아직 참가자가 없어요. ① 사람 모으기에서 QR을 보여 주세요.</p>}
    </div>
  )
}

function HostGuide() {
  return (
    <details className="card">
      <summary className="font-display cursor-pointer text-lg">진행 가이드</summary>
      <div className="mt-3 space-y-3 text-sm leading-relaxed text-ink/80">
        <div>
          <p className="font-display text-base text-hot">1. 모두 들어오게 하기</p>
          <p>"① 사람 모으기"의 QR을 보여 주거나 링크를 보내면, 각자 실명과 학생/선생님을 고르고 들어와요. TV가 있으면 "TV 화면 열기"를 TV에 띄우면 QR이 크게 보여요.</p>
        </div>
        <div>
          <p className="font-display text-base text-hot">2. 팀 나누기 (선택)</p>
          <p>개인전만 할 거면 "팀 없음" 그대로 두세요. 팀을 나눠 두면 "② 게임 고르기"에서 판마다 팀전·개인전을 고를 수 있어요. 무작위로 나누면 선생님이 팀마다 고르게 섞이고, 이름을 누르면 팀을 옮겨요. ✕는 내보내기예요.</p>
        </div>
        <div>
          <p className="font-display text-base text-hot">3. 게임 진행</p>
          <p>게임을 고르면 먼저 모든 폰에 규칙 소개가 떠요. 규칙을 읽어 준 뒤 "게임 시작"을 누르세요. 이심전심·눈치게임·우리 중에 누구·익명 답변은 모두 낸 뒤 진행자가 "결과 공개"를 눌러야 결과가 나와요.</p>
        </div>
        <div>
          <p className="font-display text-base text-hot">4. 점수와 시상</p>
          <p>결과 화면의 점수는 "한 판 더"나 "대기실"로 넘어갈 때 반영돼요. "점수판"으로 중간 순위를, 마지막에 "시상식"으로 우승 팀과 MVP 1~3위를 모든 폰에 띄워요.</p>
        </div>
        <div>
          <p className="font-display text-base text-hot">5. 진행자도 같이 하려면</p>
          <p>"진행자도 같이 하기"에 이름을 넣으세요. 이 폰 아래쪽에 참가자와 같은 게임 화면이 나와요. 진행자가 답할 때까지 "모두 제출"이 안 되니, 손이 바쁜 순발력·달리기는 빠지는 게 편해요.</p>
        </div>
        <div>
          <p className="font-display text-base text-hot">꼭 알아 두기</p>
          <p>이 폰이 방을 갖고 있어요. 진행하는 동안 이 화면을 켜 두고, 충전기를 꽂아 두세요. 이 폰이 꺼지면 다른 폰 시작 화면에서 방 번호를 넣고 "다른 폰에서 진행 이어받기"를 누르면 점수가 그대로 이어져요.</p>
        </div>
      </div>
    </details>
  )
}

function JoinInfo({ code }: { code: string }) {
  const url = joinUrl(code)
  const [big, setBig] = useState(false)
  const [qr, setQr] = useState<string | null>(null)
  useEffect(() => {
    void QRCode.toDataURL(url, { margin: 1, width: 600, color: { dark: '#000000', light: '#ffffff' } }).then(setQr)
  }, [url])
  const [copied, setCopied] = useState(false)
  return (
    <div className="card text-center">
      <p className="text-sm font-bold text-ink/75">QR을 찍거나 방 번호를 넣으면 들어와요</p>
      <p className="font-display mt-1 text-6xl tracking-[0.18em] text-ink">{code}</p>
      {qr && (
        <button onClick={() => setBig(!big)} className="mx-auto mt-3 block">
          <img src={qr} alt="참가 QR" className={`rounded-2xl ${big ? 'w-full max-w-md' : 'w-40'}`} />
          <span className="mt-1 block text-xs text-ink/75">{big ? '눌러서 작게' : '눌러서 크게'}</span>
        </button>
      )}
      <div className="mt-2 flex justify-center gap-2">
        <button
          className="btn btn-ghost px-3 py-2 text-base"
          onClick={async () => {
            try {
              if (navigator.share) await navigator.share({ title: '졸업여행 파티 게임', text: `방 번호 ${code}`, url })
              else {
                await navigator.clipboard.writeText(url)
                setCopied(true)
              }
            } catch {
              /* 취소 */
            }
          }}
        >
          {copied ? '복사됨!' : '링크 보내기'}
        </button>
        <a className="btn btn-ghost px-3 py-2 text-base" href={`?tv=${code}`} target="_blank" rel="noreferrer">
          TV 화면 열기
        </a>
      </div>
    </div>
  )
}

function HostJoin({ mutate }: { mutate: Mutate }) {
  const [name, setName] = useState('')
  const [role, setRole] = useState<Role>('teacher')
  return (
    <form
      className="card space-y-2"
      onSubmit={(e) => {
        e.preventDefault()
        const n = name.trim()
        if (!n) return
        const id = `host-${uid()}`
        mutate((r) => {
          handleAction(r, { t: 'join', id, name: n, role })
          r.hostPlayerId = r.players.find((p) => p.id === id)?.id ?? null
        })
      }}
    >
      <p className="font-display text-lg">진행자도 같이 게임하기</p>
      <p className="text-sm text-ink/75">이름을 넣으면 이 폰 아래쪽에 참가자와 같은 게임 화면이 나와요.</p>
      <div className="flex gap-2">
        <input className="input min-w-0 flex-1 py-2 text-lg" maxLength={10} placeholder="내 이름" value={name} onChange={(e) => setName(e.target.value)} />
        <select className="input w-auto shrink-0 px-2 py-2 text-base" value={role} onChange={(e) => setRole(e.target.value as Role)}>
          <option value="teacher">선생님</option>
          <option value="student">학생</option>
        </select>
      </div>
      <button className="btn btn-primary w-full py-2 text-lg" disabled={!name.trim()}>
        나도 참가
      </button>
    </form>
  )
}

function Launcher({ kind, room, mutate, teamMode, again }: { kind: GameKind; room: Room; mutate: Mutate; teamMode: boolean; again?: boolean }) {
  const [seconds, setSeconds] = useState(5)
  const start = (opts: Parameters<typeof startGame>[2] = {}) => mutate((r) => startGame(r, kind, { ...opts, teamMode, skipIntro: again }))
  if (kind === 'speed') {
    return (
      <div className="grid grid-cols-2 gap-2">
        <div className="col-span-2 flex items-center gap-1.5">
          <span className="shrink-0 text-sm whitespace-nowrap text-ink/80">연타 시간</span>
          {[3, 5, 10, 15].map((s) => (
            <button key={s} className={`btn flex-1 px-0 py-2 text-base whitespace-nowrap ${seconds === s ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setSeconds(s)}>
              {s}초
            </button>
          ))}
        </div>
        <button className="btn btn-primary" onClick={() => start({ sub: 'tap', seconds })}>
          👆 {seconds}초 연타
        </button>
        <button className="btn btn-primary" onClick={() => start({ sub: 'reaction' })}>
          🚦 반응속도
        </button>
      </div>
    )
  }
  if (kind === 'memory') {
    return (
      <div className="grid grid-cols-2 gap-2">
        <button className="btn btn-primary flex-col gap-0.5 py-3" onClick={() => start({ theme: 'easy' })}>
          <span className="text-2xl leading-none">🍎🚗⚽</span>
          쉬움
        </button>
        <button className="btn btn-primary flex-col gap-0.5 py-3" onClick={() => start({ theme: 'hard' })}>
          <span className="text-2xl leading-none">😀😃😄</span>
          어려움
        </button>
      </div>
    )
  }
  if (QUESTION_SETS[kind]) return <QuestionPicker kind={kind} room={room} onStart={(question) => start({ question })} />
  return (
    <button className="btn btn-primary w-full" onClick={() => start()}>
      {GAMES[kind].emoji} {GAMES[kind].title} 시작
    </button>
  )
}

function QuestionPicker({ kind, room, onStart }: { kind: GameKind; room: Room; onStart: (q: string) => void }) {
  const presets = QUESTION_SETS[kind] ?? []
  const used = room.used[kind] ?? []
  const fresh = presets.filter((q) => !used.includes(q))
  const pool = fresh.length ? fresh : presets
  const [q, setQ] = useState(() => pool[Math.floor(Math.random() * pool.length)] ?? '')
  return (
    <div className="space-y-2">
      <textarea className="input h-24 resize-none text-lg" maxLength={60} value={q} onChange={(e) => setQ(e.target.value)} placeholder="질문을 직접 써도 돼요" />
      <div className="flex gap-2">
        <button className="btn btn-ghost flex-1 py-2 text-base" onClick={() => setQ(pool[Math.floor(Math.random() * pool.length)] ?? '')}>
          🔀 다른 질문
        </button>
        <select className="input flex-1 py-2 text-base" value="" onChange={(e) => e.target.value && setQ(e.target.value)}>
          <option value="">목록에서 고르기</option>
          {presets.map((p) => (
            <option key={p} value={p}>
              {used.includes(p) ? '✓ ' : ''}
              {p}
            </option>
          ))}
        </select>
      </div>
      <button className="btn btn-primary w-full" disabled={!q.trim()} onClick={() => onStart(q.trim())}>
        이 질문으로 시작
      </button>
    </div>
  )
}

// ── 게임 진행 ────────────────────────────────────────────

function GameControls({ room, pub, mutate }: { room: Room; pub: PublicState; mutate: Mutate }) {
  const g = room.game!
  const pg = pub.game
  const author = g.kind === 'anon' && g.phase === 'guess' ? g.queue[g.idx] : null
  const online = pub.players.filter((p) => p.online && p.id !== author)
  const got = pg && 'submitted' in pg ? online.filter((p) => pg.submitted.includes(p.id)).length : 0
  const count = `${got}/${online.length}명`
  const allIn = online.length > 0 && got >= online.length
  // 진행자도 참가 중인데 아직 안 냈으면 마감 전에 한 번 물어본다
  const hostAnswered = !room.hostPlayerId || !pg || !('submitted' in pg) || pg.submitted.includes(room.hostPlayerId) || room.hostPlayerId === author
  const info = GAMES[g.kind]
  const [again, setAgain] = useState(false)
  const isResult = (g.kind === 'anon' && g.phase === 'done') || (g.kind !== 'anon' && g.phase === 'result')
  const step = `${g.id}:${g.phase}:${g.kind === 'anon' ? g.idx : ''}`
  const safe: Mutate = (fn) =>
    mutate((r) => {
      const rg = r.game
      if (!rg || `${rg.id}:${rg.phase}:${rg.kind === 'anon' ? rg.idx : ''}` !== step) return false
      return fn(r)
    })
  const close = (label: string, confirmText?: string) => (
    <button
      className={`btn btn-pink w-full ${allIn ? 'pulse-ring' : ''}`}
      onClick={() => {
        if (confirmText && !window.confirm(confirmText)) return
        if (!confirmText && !hostAnswered && !window.confirm('진행자님은 아직 답을 안 냈어요. 그래도 마감할까요?')) return
        safe((r) => toResult(r))
      }}
    >
      {label}
    </button>
  )
  let body: React.ReactNode = null
  if (g.intro) {
    body = (
      <div className="space-y-2">
        <p className="text-sm text-ink/80">지금 모든 폰에 규칙 소개가 떠 있어요. 규칙을 한 번 읽어 준 뒤 시작하세요.</p>
        <button className="btn btn-pink pulse-ring w-full text-2xl" onClick={() => mutate((r) => beginGame(r))}>
          게임 시작
        </button>
      </div>
    )
  } else if (!isResult) {
    switch (g.kind) {
      case 'memory':
      case 'order':
        body = close(`지금 끝내고 결과 보기 (완주 ${count})`, '아직 하는 중이에요. 지금 바로 끝내고 결과를 볼까요?')
        break
      case 'speed':
      case 'race':
        body = close('지금 끝내고 결과 보기', '아직 하는 중이에요. 지금 바로 끝내고 결과를 볼까요?')
        break
      case 'telepathy':
      case 'nunchi':
        body = close(allIn ? `모두 제출 · 결과 공개 (${count})` : `마감하고 결과 공개 (${count} 제출)`)
        break
      case 'who':
        body = close(allIn ? `모두 투표 · 결과 공개 (${count})` : `투표 마감하고 공개 (${count} 투표)`)
        break
      case 'anon':
        body = <AnonControls room={room} mutate={safe} count={count} allIn={allIn} hostAnswered={hostAnswered} />
        break
    }
  } else if (again) {
    body = <Launcher kind={g.kind} room={room} teamMode={g.teamMode} again mutate={(fn) => { setAgain(false); mutate(fn) }} />
  } else {
    body = (
      <div className="grid grid-cols-2 gap-2">
        <button className="btn btn-primary" onClick={() => (g.kind === 'nunchi' || g.kind === 'race' || g.kind === 'order' ? safe((r) => startGame(r, g.kind, { teamMode: g.teamMode, skipIntro: true })) : setAgain(true))}>
          한 판 더
        </button>
        <button className="btn btn-ghost" onClick={() => mutate((r) => setView(r, 'lobby'))}>
          대기실로
        </button>
      </div>
    )
  }
  return (
    <div className="card space-y-3 border-pink/60">
      <p className="font-display text-xl">
        {info.emoji} {info.title} 진행
        <span className="ml-2 text-sm text-ink/75">{g.kind === 'who' ? '점수 없음' : g.teamMode ? '팀전' : '개인전'}</span>
      </p>
      {g.kind === 'telepathy' && g.phase === 'result' && <MergeTool room={room} mutate={mutate} />}
      {body}
      {isResult && <p className="text-center text-xs text-ink/75">이번 판 점수는 다음 판이나 대기실로 넘어갈 때 반영돼요.</p>}
    </div>
  )
}

function MergeTool({ room, mutate }: { room: Room; mutate: Mutate }) {
  const g = room.game
  const [sel, setSel] = useState<string | null>(null)
  if (!g || g.kind !== 'telepathy') return null
  const groups = telepathyGroups(g)
  return (
    <div className="rounded-2xl border border-ink p-3">
      <p className="text-sm text-ink/80">같은 뜻인데 따로 나온 답이 있으면 하나를 누르고, 합칠 답을 누르세요.</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {groups.map((grp) => (
          <button
            key={grp.key}
            className={`rounded-full border px-3 py-1 text-sm ${sel === grp.key ? 'border-neon bg-neon/20 text-neon' : 'border-ink'}`}
            onClick={() => {
              if (!sel) setSel(grp.key)
              else if (sel === grp.key) setSel(null)
              else {
                const from = sel
                setSel(null)
                mutate((r) => telepathyMerge(r, from, grp.key))
              }
            }}
          >
            {grp.label} · {grp.members.length}
          </button>
        ))}
      </div>
      {Object.keys(g.merges).length > 0 && (
        <button className="mt-2 text-sm text-ink/75 underline" onClick={() => mutate((r) => telepathyUnmerge(r))}>
          합친 것 모두 취소
        </button>
      )}
    </div>
  )
}

function AnonControls({ room, mutate, count: submittedCount, allIn, hostAnswered }: { room: Room; mutate: Mutate; count: string; allIn: boolean; hostAnswered: boolean }) {
  const g = room.game
  const [count, setCount] = useState(7)
  // 진행 화면을 다 같이 보는 경우(아이패드·TV)를 위해, 답변 목록은 진행자가 열어야만 보인다
  const [peek, setPeek] = useState(false)
  if (!g || g.kind !== 'anon') return null
  if (g.phase === 'write') {
    const n = Object.keys(g.answers).length
    return (
      <button
        className="btn btn-pink w-full"
        disabled={n === 0}
        onClick={() => {
          if (!hostAnswered && !window.confirm('진행자님은 아직 답을 안 썼어요. 그래도 마감할까요?')) return
          mutate((r) => anonNext(r))
        }}
      >
        답변 마감 ({submittedCount} 제출)
      </button>
    )
  }
  if (g.phase === 'review') {
    const entries = Object.entries(g.answers)
    const dup = anonDuplicates(g)
    const visible = entries.filter(([a]) => !g.hidden.includes(a) && !dup.has(a)).length
    return (
      <div className="space-y-2">
        {!peek ? (
          <div className="rounded-2xl border-2 border-dashed border-ink/40 p-3 text-center">
            <p className="font-display text-lg">답변 {entries.length}개가 모였어요</p>
            <p className="mt-1 text-sm text-ink/75">화면을 다 같이 보고 있다면, 진행자만 보이게 들고 확인하세요. 안 보고 바로 시작해도 돼요.</p>
            <button className="btn btn-ghost mt-2 w-full py-2 text-base" onClick={() => setPeek(true)}>
              🙈 곤란한 답변 거르기 (진행자만 보기)
            </button>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-2">
              <p className="flex-1 text-sm text-ink/80">공개하기 곤란한 답변은 눌러서 빼 주세요. (이름은 안 보여요)</p>
              <button className="btn btn-ghost shrink-0 px-3 py-1 text-sm" onClick={() => setPeek(false)}>
                가리기
              </button>
            </div>
        <div className="max-h-72 space-y-1.5 overflow-y-auto">
          {entries.map(([author, text]) => {
            const hidden = g.hidden.includes(author)
            if (dup.has(author)) {
              return (
                <p key={author} className="rounded-xl border border-ink px-3 py-2 text-sm text-ink/50">
                  {text} <span className="text-hot">· 같은 답이 있어 자동 제외</span>
                </p>
              )
            }
            return (
              <button
                key={author}
                className={`block w-full rounded-xl border px-3 py-2 text-left text-sm ${hidden ? 'border-ink text-ink/30 line-through' : 'border-ink bg-white'}`}
                onClick={() => mutate((r) => anonToggleHidden(r, author))}
              >
                {text}
              </button>
            )
          })}
        </div>
          </>
        )}
        <div className="flex items-center gap-2">
          <span className="shrink-0 text-sm whitespace-nowrap text-ink/80">공개할 개수</span>
          {[5, 7, 10].map((c) => (
            <button key={c} className={`btn flex-1 px-0 py-2 text-base whitespace-nowrap ${count === c ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setCount(c)}>
              {c}
            </button>
          ))}
        </div>
        <button className="btn btn-pink w-full" disabled={visible === 0} onClick={() => mutate((r) => anonNext(r, count))}>
          맞히기 시작 ({Math.min(count, visible)}개 무작위)
        </button>
      </div>
    )
  }
  if (g.phase === 'guess') {
    return (
      <button
        className={`btn btn-pink w-full ${allIn ? 'pulse-ring' : ''}`}
        onClick={() => {
          if (!hostAnswered && !window.confirm('진행자님은 아직 투표를 안 했어요. 그래도 정답을 공개할까요?')) return
          mutate((r) => anonNext(r))
        }}
      >
        {allIn ? `모두 투표 · 정답 공개 (${submittedCount})` : `정답 공개 (${submittedCount} 투표)`}
      </button>
    )
  }
  if (g.phase === 'reveal') {
    const last = g.idx + 1 >= g.queue.length
    return (
      <button className="btn btn-pink w-full" onClick={() => mutate((r) => anonNext(r))}>
        {last ? '최종 결과 보기' : `다음 답변 (${g.idx + 2}/${g.queue.length})`}
      </button>
    )
  }
  return null
}
