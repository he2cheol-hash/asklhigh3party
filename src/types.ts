export type Role = 'student' | 'teacher'
export type TeamCount = 0 | 2 | 3
export type View = 'lobby' | 'game' | 'scores' | 'awards'
export type GameKind = 'speed' | 'telepathy' | 'nunchi' | 'who' | 'anon' | 'race' | 'memory' | 'order'
export type MemoryTheme = 'easy' | 'hard'

export interface Player {
  id: string
  name: string
  role: Role
  team: number | null
  score: number
  lastSeen: number
  bot?: boolean
}

/** 한 라운드에서 받은 점수. 다음 라운드로 넘어갈 때 실제 점수에 더해진다. */
export interface Awards {
  ind: Record<string, number>
  team: number[]
  /** 팀별 비교 값 (평균 터치 수, 일치율 등) — 화면 표시용 */
  teamValues?: (number | null)[]
}

interface Base {
  id: string
  /** 이번 판을 팀전으로 하는지 (팀이 나뉘어 있을 때만 의미) */
  teamMode: boolean
  /** 규칙 소개 중 (진행자가 "게임 시작"을 누르기 전) */
  intro?: boolean
  awards?: Awards
  committed?: boolean
}

export interface SpeedGame extends Base {
  kind: 'speed'
  sub: 'tap' | 'reaction'
  seconds: number
  phase: 'play' | 'result'
  delayMs: number
  /** tap: 터치 수, reaction: ms (null = 부정 출발) */
  results: Record<string, number | null>
}

export interface TelepathyGame extends Base {
  kind: 'telepathy'
  question: string
  phase: 'answer' | 'result'
  answers: Record<string, string>
  /** 정규화된 답 → 합쳐질 대상 */
  merges: Record<string, string>
}

export interface NunchiGame extends Base {
  kind: 'nunchi'
  max: number
  phase: 'pick' | 'result'
  picks: Record<string, number>
}

export interface WhoGame extends Base {
  kind: 'who'
  question: string
  phase: 'vote' | 'result'
  votes: Record<string, string>
}

export interface AnonGame extends Base {
  kind: 'anon'
  question: string
  phase: 'write' | 'review' | 'guess' | 'reveal' | 'done'
  answers: Record<string, string>
  hidden: string[]
  /** 공개할 답변의 작성자 순서 */
  queue: string[]
  idx: number
  guesses: Record<string, string>
  correct: Record<string, number>
  lastCorrect: string[]
}

export interface RaceGame extends Base {
  kind: 'race'
  phase: 'play' | 'result'
  goal: number
  startedAt: number
  taps: Record<string, number>
  winner: string | null
}

/** 같은 그림 찾기 · 숫자 순서대로: 각자 자기 판을 풀고, 먼저 끝낸 순서로 순위 */
interface PuzzleBase extends Base {
  phase: 'play' | 'result'
  /** 모든 폰이 같은 배치를 만들기 위한 값 */
  seed: number
  startedAt: number
  limitSec: number
  /** 맞힌 쌍 수 / 없앤 숫자 수 */
  progress: Record<string, number>
  /** 다 끝낸 사람의 기록 (ms, 각자 폰에서 잰 시간) */
  finish: Record<string, number>
}

export interface MemoryGame extends PuzzleBase {
  kind: 'memory'
  theme: MemoryTheme
  peekSec: number
}

export interface OrderGame extends PuzzleBase {
  kind: 'order'
}

export type PuzzleGame = MemoryGame | OrderGame

export type Game = SpeedGame | TelepathyGame | NunchiGame | WhoGame | AnonGame | RaceGame | MemoryGame | OrderGame

export interface Room {
  code: string
  rev: number
  /** 진행자가 바뀔 때마다 커지는 값. 참가자는 더 큰 쪽만 따른다 */
  epoch: number
  /** 내보낸 사람 (다시 못 들어옴) */
  banned: string[]
  teamCount: TeamCount
  players: Player[]
  teamScores: number[]
  view: View
  game: Game | null
  hostPlayerId: string | null
  used: Record<string, string[]>
}

// ── 공개 상태 (모든 폰에 보내는 것) ─────────────────────

export interface PublicPlayer {
  id: string
  name: string
  role: Role
  team: number | null
  score: number
  online: boolean
}

export type PublicGame = (
  | { kind: 'speed'; id: string; sub: 'tap' | 'reaction'; seconds: number; phase: 'play' | 'result'; delayMs: number; submitted: string[]; results?: Record<string, number | null>; awards?: Awards }
  | { kind: 'telepathy'; id: string; question: string; phase: 'answer' | 'result'; submitted: string[]; groups?: { key: string; label: string; members: string[] }[]; awards?: Awards }
  | { kind: 'nunchi'; id: string; max: number; phase: 'pick' | 'result'; submitted: string[]; picks?: Record<string, number>; winner?: string | null; awards?: Awards }
  | { kind: 'who'; id: string; question: string; phase: 'vote' | 'result'; submitted: string[]; tally?: { id: string; count: number }[] }
  | {
      kind: 'anon'
      id: string
      question: string
      phase: AnonGame['phase']
      submitted: string[]
      answerCount: number
      idx: number
      total: number
      current?: string
      author?: string
      lastCorrect?: string[]
      correct?: Record<string, number>
      awards?: Awards
    }
  | { kind: 'race'; id: string; phase: 'play' | 'result'; goal: number; taps: Record<string, number>; winner: string | null; awards?: Awards }
  | { kind: 'memory'; id: string; phase: 'play' | 'result'; seed: number; theme: MemoryTheme; peekSec: number; limitSec: number; progress: Record<string, number>; finish: Record<string, number>; submitted: string[]; awards?: Awards }
  | { kind: 'order'; id: string; phase: 'play' | 'result'; seed: number; limitSec: number; progress: Record<string, number>; finish: Record<string, number>; submitted: string[]; awards?: Awards }
) & { team: boolean; intro?: boolean }

export interface PublicState {
  code: string
  rev: number
  epoch: number
  kicked: string[]
  teamCount: TeamCount
  players: PublicPlayer[]
  teamScores: number[]
  view: View
  game: PublicGame | null
  hostPlayerId: string | null
  /** 결과 화면의 점수가 아직 실제 점수에 안 더해졌으면 false (이어받기용) */
  gameCommitted?: boolean
  sentAt: number
}

export type Action =
  | { t: 'join'; id: string; name: string; role: Role }
  | { t: 'ping'; id: string }
  | { t: 'submit'; id: string; gameId: string; key: string; value: unknown }
  | { t: 'taps'; id: string; gameId: string; count: number }
