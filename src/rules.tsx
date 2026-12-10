import { GAMES } from './content'
import type { PublicGame, PublicState } from './types'

interface Rule {
  lines: string[]
  score: string
  team?: string
}

const TEAM_SCORE = (n: number) => (n === 3 ? '팀 점수: 1등 팀 300 · 2등 팀 100' : '팀 점수: 이긴 팀 300')

export function ruleOf(g: PublicGame, state: PublicState): Rule {
  const teamOn = g.team && state.teamCount > 0
  switch (g.kind) {
    case 'speed':
      return g.sub === 'tap'
        ? {
            lines: ['진행자가 시작하면 3, 2, 1 카운트다운이 나와요.', `${g.seconds}초 동안 화면을 최대한 많이 터치하세요!`, '한 손가락으로만 하기! ☝️'],
            score: '1등 100 · 2등 70 · 3등 50 · 참여 20',
            team: teamOn ? '팀원들의 평균 터치 수로 겨뤄요.' : undefined,
          }
        : {
            lines: ['진행자가 시작하면 3, 2, 1 카운트다운이 나와요.', '빨간 화면이 노랗게 번쩍이는 순간 터치!', '번쩍이기 전에 누르면 부정 출발로 실격이에요.'],
            score: '빠른 순서로 100 · 70 · 50 · 참여 20',
            team: teamOn ? '팀원들의 평균 반응속도로 겨뤄요. (부정 출발은 1초로 계산)' : undefined,
          }
    case 'telepathy':
      return {
        lines: ['질문을 보고 떠오르는 답을 한 단어로 써요.', teamOn ? '우리 팀 사람들과 같은 답을 쓸수록 좋아요!' : '다른 사람들과 같은 답을 쓸수록 좋아요!', '모두 내면 진행자가 결과를 공개해요.'],
        score: teamOn ? '우리 팀에서 가장 많이 나온 답과 같으면 50' : '가장 많이 나온 답과 같으면 50',
        team: teamOn ? '팀 안에서 답이 가장 많이 겹친(일치율이 높은) 팀이 이겨요.' : undefined,
      }
    case 'nunchi':
      return {
        lines: [`1부터 ${g.max}까지 숫자 중 하나를 골라요.`, '다른 사람과 같은 숫자를 고르면 탈락!', '혼자 고른 숫자 중 가장 작은 숫자를 고른 사람이 승리해요.'],
        score: '승자 100 · 안 겹친 사람 40',
        team: teamOn ? '숫자가 안 겹친 팀원이 많은 팀이 이겨요. 같은 팀끼리도 겹치면 안 돼요!' : undefined,
      }
    case 'who':
      return {
        lines: ['질문에 가장 잘 어울리는 사람을 한 명 골라요.', '익명 투표라 누가 누굴 골랐는지는 아무도 몰라요.', '모두 고르면 진행자가 1등을 공개해요.'],
        score: '점수 없이 재미로!',
      }
    case 'anon':
      return {
        lines: ['① 질문에 대한 내 답변을 써요. 누가 썼는지는 비밀!', '② 답변이 하나씩 공개되면, 누가 썼을지 골라요.', '내 답변이 나오면 표정 관리! 🤫'],
        score: '맞힌 개수 순위로 100 · 70 · 50 · 하나라도 맞히면 20',
        team: teamOn ? '팀원들의 평균 정답 수로 겨뤄요.' : undefined,
      }
    case 'race':
      return {
        lines: [
          '진행자가 시작하면 3, 2, 1 후 "달려!" 버튼을 연타해요.',
          teamOn ? '팀원들이 누른 평균만큼 우리 팀 캐릭터가 달려요.' : '많이 누를수록 내 캐릭터가 앞으로 가요.',
          teamOn ? '먼저 결승선에 닿는 팀이 이겨요!' : '누군가 결승선에 닿으면 경기 끝!',
        ],
        score: '많이 누른 순서로 100 · 70 · 50 · 참여 20',
        team: teamOn ? '팀원들의 평균 연타로 겨뤄요.' : undefined,
      }
    case 'memory':
      return {
        lines: [
          `처음 ${g.peekSec}초 동안 카드 25장을 다 보여 줘요. 잘 외우세요!`,
          '카드가 뒤집히면 두 장씩 눌러 같은 그림 짝을 맞춰요.',
          '💣 함정 카드를 누르면 2초 동안 못 눌러요!',
          `모두 같은 배치예요. ${g.limitSec}초 안에 12쌍을 먼저 다 맞히면 승리!`,
        ],
        score: '빨리 다 맞힌 순서로 100 · 70 · 50 · 참여 20 (못 끝내면 맞힌 쌍 수로)',
        team: teamOn ? '팀원들의 평균 기록으로 겨뤄요.' : undefined,
      }
    case 'order':
      return {
        lines: ['1부터 25까지 숫자가 섞여 있어요. 모두 같은 배치예요.', '1, 2, 3… 순서대로 빨리 눌러서 다 없애세요!', '틀린 숫자를 누르면 1초 동안 못 눌러요.'],
        score: '빨리 끝낸 순서로 100 · 70 · 50 · 참여 20',
        team: teamOn ? '팀원들의 평균 기록으로 겨뤄요.' : undefined,
      }
  }
}

/** 게임 시작 전 모든 폰·TV에 보여 주는 규칙 소개 */
export function RuleCard({ g, state }: { g: PublicGame; state: PublicState }) {
  const info = GAMES[g.kind]
  const rule = ruleOf(g, state)
  const teamOn = g.team && state.teamCount > 0
  const question = 'question' in g ? g.question : null
  return (
    <div className="pop space-y-3">
      <div className="text-center">
        <p className="pop mx-auto flex h-20 w-20 -rotate-6 items-center justify-center rounded-2xl border-[3px] border-ink bg-gold text-5xl shadow-[4px_4px_0_#17141f]">{info.emoji}</p>
        <p className="eyebrow mt-4">How to play</p>
        <h2 className="font-display mt-2 text-5xl">{info.title}</h2>
        {g.kind === 'speed' && <p className="font-display text-2xl text-pink">{g.sub === 'tap' ? `${g.seconds}초 연타` : '반응속도'}</p>}
      </div>
      <div className="card space-y-2">
        <p className="font-display text-lg">이렇게 해요</p>
        <ol className="space-y-1.5">
          {rule.lines.map((l, i) => (
            <li key={i} className="flex gap-2 text-lg leading-snug">
              <span className="font-display inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 border-ink bg-gold text-sm">{i + 1}</span>
              <span>{l}</span>
            </li>
          ))}
        </ol>
      </div>
      {question && g.kind !== 'telepathy' && g.kind !== 'who' && (
        <div className="card bg-gold/40 text-center">
          <p className="text-sm text-ink/75">이번 질문</p>
          <p className="font-display text-2xl">{question}</p>
        </div>
      )}
      <div className="card space-y-1 bg-[#dff3ff]">
        <p className="font-display text-lg">점수 {teamOn ? '· 팀전' : g.kind === 'who' ? '' : '· 개인전'}</p>
        <p className="text-lg">{rule.score}</p>
        {rule.team && <p className="text-ink/80">{rule.team}</p>}
        {teamOn && <p className="text-sm text-ink/75">{TEAM_SCORE(state.teamCount)}</p>}
      </div>
      <p className="font-display blink text-center text-xl text-pink">진행자가 시작하면 바로 시작돼요!</p>
    </div>
  )
}

/** 점수판 아래 "점수는 이렇게 받아요" */
export function ScoreGuide({ teamCount }: { teamCount: number }) {
  const rows: [string, string][] = [
    ['⚡ 순발력 대결 · 🏁 달리기', '1등 100 · 2등 70 · 3등 50 · 참여 20'],
    ['🕵️ 익명 답변 맞히기', '맞힌 개수 순위로 100 · 70 · 50 · 맞히면 20'],
    ['👀 눈치게임', '승자 100 · 안 겹친 사람 40'],
    ['🧠 이심전심', '가장 많이 나온 답과 같으면 50'],
    ['🙋 우리 중에 누구?', '점수 없음'],
  ]
  return (
    <details className="card mt-4">
      <summary className="font-display cursor-pointer text-lg">점수는 이렇게 받아요</summary>
      <div className="mt-2 space-y-1.5 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-3 border-b border-ink/15 pb-1.5">
            <span className="shrink-0">{k}</span>
            <span className="text-right text-ink/80">{v}</span>
          </div>
        ))}
        <p className="pt-1 text-ink/80">
          개인 점수는 팀전·개인전 상관없이 매 판 쌓여요.
          {teamCount > 0 && ` 팀전 판에서는 팀 점수도 받아요 (${teamCount === 3 ? '1등 팀 300 · 2등 팀 100' : '이긴 팀 300'}).`}
        </p>
        <p className="text-ink/80">마지막 시상식에서 우승 팀과 개인 MVP 1~3위를 발표해요.</p>
      </div>
    </details>
  )
}
