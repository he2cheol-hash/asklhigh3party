import type {
  Action,
  AnonGame,
  Awards,
  Game,
  GameKind,
  MemoryTheme,
  Player,
  PublicGame,
  PublicState,
  Room,
  TeamCount,
  PuzzleGame,
  TelepathyGame,
} from './types'
import { MEMORY_PAIRS, MEMORY_PEEK_SEC, newSeed, ORDER_COUNT, PUZZLE_LIMIT_SEC } from './puzzle'

export const ONLINE_MS = 25_000
export const RACE_GOAL = 70
/**
 * 점수표 (한 판 기준)
 * - 순위형(순발력·달리기·익명 답변): 1등 100, 2등 70, 3등 50, 나머지 참여 20
 * - 눈치게임: 승자 100, 안 겹친 사람 40
 * - 이심전심: 가장 많이 나온 답과 같으면 50 (팀전은 팀 안에서)
 * - 팀전: 3팀 300/100/0, 2팀 300/0
 */
export const INDIVIDUAL_POINTS = [100, 70, 50]
export const PARTICIPATION = 20
export const NUNCHI_WIN = 100
export const NUNCHI_UNIQUE = 40
export const TELEPATHY_MATCH = 50
const TEAM_POINTS: Record<number, number[]> = { 2: [300, 0], 3: [300, 100, 0] }

export function newRoom(code: string): Room {
  return { code, rev: 0, epoch: Date.now(), banned: [], teamCount: 0, players: [], teamScores: [], view: 'lobby', game: null, hostPlayerId: null, used: {} }
}

export function uid(): string {
  return Math.random().toString(36).slice(2, 10)
}

export function shuffle<T>(arr: T[]): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export function isOnline(room: Room, p: Player, now: number): boolean {
  return !!p.bot || p.id === room.hostPlayerId || now - p.lastSeen < ONLINE_MS
}

/** 제출 대기 대상: 지금 접속 중인 참가자 */
function activeIds(room: Room, now: number): string[] {
  return room.players.filter((p) => isOnline(room, p, now)).map((p) => p.id)
}

export function playerById(room: Room, id: string): Player | undefined {
  return room.players.find((p) => p.id === id)
}

// ── 순위 → 점수 ────────────────────────────────────────

/** 공동 순위 처리: 순위 = 1 + (나보다 확실히 잘한 수) */
export function rankPoints<K extends string | number>(
  entries: { key: K; value: number }[],
  higherBetter: boolean,
  points: number[],
): Map<K, number> {
  const out = new Map<K, number>()
  for (const e of entries) {
    const better = entries.filter((o) => (higherBetter ? o.value > e.value : o.value < e.value)).length
    out.set(e.key, points[better] ?? 0)
  }
  return out
}

function teamAwards(room: Room, values: (number | null)[], higherBetter: boolean): number[] {
  const n = room.teamCount
  const team = Array.from({ length: n }, () => 0)
  const entries = values.flatMap((v, i) => (v == null || i >= n ? [] : [{ key: i, value: v }]))
  if (entries.length < 2) return team
  const pts = rankPoints(entries, higherBetter, TEAM_POINTS[n] ?? [300, 100, 0])
  for (const [k, v] of pts) team[k] = v
  return team
}

function teamMembers(room: Room, team: number): Player[] {
  return room.players.filter((p) => p.team === team)
}

/** 팀별 평균. 제출한 팀원이 없으면 null */
function teamAverage(room: Room, valueOf: (p: Player) => number | null | undefined): (number | null)[] {
  return Array.from({ length: room.teamCount }, (_, t) => {
    const vals = teamMembers(room, t)
      .map(valueOf)
      .filter((v): v is number => typeof v === 'number')
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null
  })
}

function individualTop(entries: { key: string; value: number }[], higherBetter: boolean): Record<string, number> {
  const out: Record<string, number> = {}
  for (const [k, v] of rankPoints(entries, higherBetter, INDIVIDUAL_POINTS)) out[k] = v || PARTICIPATION
  return out
}

// ── 게임별 결과 계산 ────────────────────────────────────

const REACTION_PENALTY = 1000

function speedAwards(room: Room, g: Extract<Game, { kind: 'speed' }>): Awards {
  const higher = g.sub === 'tap'
  const entries = Object.entries(g.results).flatMap(([key, v]) => (v == null ? [] : [{ key, value: v }]))
  const teamValues = teamAverage(room, (p) => {
    if (!(p.id in g.results)) return undefined
    const v = g.results[p.id]
    return v == null ? (higher ? 0 : REACTION_PENALTY) : v
  })
  return { ind: individualTop(entries, higher), team: teamAwards(room, teamValues, higher), teamValues }
}

export function normalize(s: string): string {
  return s.replace(/\s+/g, '').replace(/[!?.~,]/g, '').toLowerCase()
}

function resolveKey(merges: Record<string, string>, key: string): string {
  let k = key
  for (let i = 0; i < 20 && merges[k]; i++) k = merges[k]
  return k
}

export function telepathyGroups(g: TelepathyGame): { key: string; label: string; members: string[] }[] {
  const groups = new Map<string, { labels: Map<string, number>; members: string[] }>()
  for (const [pid, raw] of Object.entries(g.answers)) {
    const key = resolveKey(g.merges, normalize(raw))
    const grp = groups.get(key) ?? { labels: new Map<string, number>(), members: [] as string[] }
    grp.members.push(pid)
    grp.labels.set(raw.trim(), (grp.labels.get(raw.trim()) ?? 0) + 1)
    groups.set(key, grp)
  }
  return [...groups.entries()]
    .map(([key, grp]) => ({
      key,
      label: [...grp.labels.entries()].sort((a, b) => b[1] - a[1])[0][0],
      members: grp.members,
    }))
    .sort((a, b) => b.members.length - a.members.length)
}

function telepathyAwards(room: Room, g: TelepathyGame): Awards {
  const groups = telepathyGroups(g)
  const ind: Record<string, number> = {}
  if (room.teamCount === 0) {
    const top = groups[0]?.members.length ?? 0
    if (top >= 2) for (const grp of groups) if (grp.members.length === top) for (const m of grp.members) ind[m] = TELEPATHY_MATCH
    return { ind, team: [] }
  }
  // 팀전: 같은 팀 안에서 가장 많이 겹친 답 → 일치율
  const teamValues = Array.from({ length: room.teamCount }, (_, t) => {
    const members = teamMembers(room, t).filter((p) => p.id in g.answers)
    if (!members.length) return null
    const sizes = new Map<string, string[]>()
    for (const p of members) {
      const key = resolveKey(g.merges, normalize(g.answers[p.id]))
      sizes.set(key, [...(sizes.get(key) ?? ([] as string[])), p.id])
    }
    const best = Math.max(...[...sizes.values()].map((v) => v.length))
    if (best >= 2) for (const ids of sizes.values()) if (ids.length === best) for (const id of ids) ind[id] = TELEPATHY_MATCH
    return best / members.length
  })
  return { ind, team: teamAwards(room, teamValues, true), teamValues }
}

export function nunchiWinner(picks: Record<string, number>): string | null {
  const counts = new Map<number, string[]>()
  for (const [pid, n] of Object.entries(picks)) counts.set(n, [...(counts.get(n) ?? []), pid])
  const unique = [...counts.entries()].filter(([, ids]) => ids.length === 1).sort((a, b) => a[0] - b[0])
  return unique[0]?.[1][0] ?? null
}

function nunchiAwards(room: Room, picks: Record<string, number>): Awards {
  const winner = nunchiWinner(picks)
  const counts = new Map<number, number>()
  for (const n of Object.values(picks)) counts.set(n, (counts.get(n) ?? 0) + 1)
  const ind: Record<string, number> = {}
  for (const [pid, n] of Object.entries(picks)) if (counts.get(n) === 1) ind[pid] = pid === winner ? NUNCHI_WIN : NUNCHI_UNIQUE
  if (room.teamCount === 0) return { ind, team: [] }
  const teamValues = teamAverage(room, (p) => (p.id in picks ? (counts.get(picks[p.id]) === 1 ? 1 : 0) : undefined))
  return { ind, team: teamAwards(room, teamValues, true), teamValues }
}

function anonAwards(room: Room, g: AnonGame): Awards {
  const ind = individualTop(
    Object.entries(g.correct).flatMap(([key, value]) => (value > 0 ? [{ key, value }] : [])),
    true,
  )
  if (room.teamCount === 0) return { ind, team: [] }
  const teamValues = teamAverage(room, (p) => g.correct[p.id] ?? 0)
  return { ind, team: teamAwards(room, teamValues, true), teamValues }
}

export function puzzleTotal(g: { kind: 'memory' | 'order' }): number {
  return g.kind === 'memory' ? MEMORY_PAIRS : ORDER_COUNT
}

/** 정렬용 값: 다 끝낸 사람은 빠를수록, 못 끝낸 사람은 많이 맞힐수록 높다 */
export function puzzleValue(g: { progress: Record<string, number>; finish: Record<string, number> }, id: string): number {
  return id in g.finish ? 1e9 - g.finish[id] : (g.progress[id] ?? 0)
}

function puzzleAwards(room: Room, g: PuzzleGame): Awards {
  const ids = [...new Set([...Object.keys(g.progress), ...Object.keys(g.finish)])].filter((id) => (g.progress[id] ?? 0) > 0 || id in g.finish)
  const ind = individualTop(
    ids.map((key) => ({ key, value: puzzleValue(g, key) })),
    true,
  )
  if (room.teamCount === 0) return { ind, team: [] }
  // 팀: 완주하면 1 + 남은 시간 비율, 못 끝냈으면 진행 비율 — 팀원 평균
  const total = puzzleTotal(g)
  const limit = g.limitSec * 1000
  const teamValues = teamAverage(room, (p) => {
    if (p.id in g.finish) return 1 + Math.max(0, 1 - g.finish[p.id] / limit)
    if (p.id in g.progress) return (g.progress[p.id] ?? 0) / total
    return undefined
  })
  return { ind, team: teamAwards(room, teamValues, true), teamValues }
}

/** 게임이 끝나는 시각: 카운트다운 3초 + 외우는 시간 + 제한 시간 + 여유 3초 */
export function puzzleDeadline(g: PuzzleGame): number {
  const peek = g.kind === 'memory' ? g.peekSec : 0
  return g.startedAt + (3 + peek + g.limitSec + 3) * 1000
}

export function raceProgress(room: Room, g: Extract<Game, { kind: 'race' }>): { lanes: { key: string; value: number }[] } {
  if (room.teamCount === 0) {
    return { lanes: room.players.map((p) => ({ key: p.id, value: (g.taps[p.id] ?? 0) / g.goal })) }
  }
  return {
    lanes: Array.from({ length: room.teamCount }, (_, t) => {
      // 접속이 끊겼거나 안 누르는 팀원 때문에 불리하지 않도록, 접속 중이거나 누른 사람만으로 평균
      const now = Date.now()
      const members = teamMembers(room, t).filter((p) => isOnline(room, p, now) || (g.taps[p.id] ?? 0) > 0)
      const sum = members.reduce((a, p) => a + (g.taps[p.id] ?? 0), 0)
      return { key: String(t), value: members.length ? sum / members.length / g.goal : 0 }
    }),
  }
}

function raceAwards(room: Room, g: Extract<Game, { kind: 'race' }>): Awards {
  const entries = Object.entries(g.taps).flatMap(([key, value]) => (value > 0 ? [{ key, value }] : []))
  const ind = individualTop(entries, true)
  if (room.teamCount === 0) return { ind, team: [] }
  // 결승선에 먼저 닿은 팀만 100%, 나머지는 같은 순간 넘었어도 99%까지
  const teamValues = raceProgress(room, g).lanes.map((l) => (l.key === g.winner ? 1 : Math.min(l.value, 0.99)))
  return { ind, team: teamAwards(room, teamValues, true), teamValues }
}

// ── 상태 전이 ───────────────────────────────────────────

/** 결과 화면의 점수를 실제 점수에 반영 (한 번만) */
export function commitPending(room: Room) {
  const g = room.game
  if (!g || g.committed || !g.awards) return
  for (const [pid, pts] of Object.entries(g.awards.ind)) {
    const p = playerById(room, pid)
    if (p) p.score += pts
  }
  g.awards.team.forEach((pts, i) => {
    if (i < room.teamScores.length) room.teamScores[i] += pts
  })
  g.committed = true
}

/** 개인전 판이면 팀이 없는 것처럼 계산 */
function eff(room: Room): Room {
  return room.game && !room.game.teamMode ? { ...room, teamCount: 0 } : room
}

export function toResult(room: Room) {
  const g = room.game
  if (!g) return
  const R = eff(room)
  switch (g.kind) {
    case 'speed':
      if (g.phase !== 'play') return
      g.phase = 'result'
      g.awards = speedAwards(R, g)
      break
    case 'telepathy':
      if (g.phase !== 'answer') return
      g.phase = 'result'
      g.awards = telepathyAwards(R, g)
      break
    case 'nunchi':
      if (g.phase !== 'pick') return
      g.phase = 'result'
      g.awards = nunchiAwards(R, g.picks)
      break
    case 'who':
      if (g.phase !== 'vote') return
      g.phase = 'result'
      break
    case 'race':
      if (g.phase !== 'play') return
      g.phase = 'result'
      g.awards = raceAwards(R, g)
      break
    case 'anon':
      anonNext(room)
      break
    case 'memory':
    case 'order':
      if (g.phase !== 'play') return
      g.phase = 'result'
      g.awards = puzzleAwards(R, g)
      break
  }
}

export function telepathyMerge(room: Room, from: string, into: string) {
  const g = room.game
  if (!g || g.kind !== 'telepathy' || from === into) return
  g.merges[from] = into
  if (g.phase === 'result') g.awards = telepathyAwards(eff(room), g)
}

export function telepathyUnmerge(room: Room) {
  const g = room.game
  if (!g || g.kind !== 'telepathy') return
  g.merges = {}
  if (g.phase === 'result') g.awards = telepathyAwards(eff(room), g)
}

/** 익명 답변: 단계 진행 */
export function anonNext(room: Room, count = 7) {
  const g = room.game
  if (!g || g.kind !== 'anon') return
  if (g.phase === 'write') {
    g.phase = 'review'
  } else if (g.phase === 'review') {
    const dup = anonDuplicates(g)
    const pool = Object.keys(g.answers).filter((id) => !g.hidden.includes(id) && !dup.has(id))
    if (!pool.length) return
    g.queue = shuffle(pool).slice(0, count)
    g.idx = 0
    g.guesses = {}
    g.phase = 'guess'
  } else if (g.phase === 'guess') {
    const author = g.queue[g.idx]
    g.lastCorrect = Object.entries(g.guesses)
      .filter(([, t]) => t === author)
      .map(([v]) => v)
    for (const v of g.lastCorrect) g.correct[v] = (g.correct[v] ?? 0) + 1
    g.phase = 'reveal'
  } else if (g.phase === 'reveal') {
    if (g.idx + 1 < g.queue.length) {
      g.idx += 1
      g.guesses = {}
      g.lastCorrect = []
      g.phase = 'guess'
    } else {
      g.phase = 'done'
      g.awards = anonAwards(eff(room), g)
    }
  }
}

/** 다른 사람과 똑같은 답변을 쓴 작성자들 — 누가 썼는지 맞힐 수 없어서 공개하지 않는다 */
export function anonDuplicates(g: AnonGame): Set<string> {
  const by = new Map<string, string[]>()
  for (const [id, text] of Object.entries(g.answers)) {
    const k = normalize(text)
    by.set(k, [...(by.get(k) ?? []), id])
  }
  return new Set([...by.values()].filter((ids) => ids.length > 1).flat())
}

export function anonToggleHidden(room: Room, author: string) {
  const g = room.game
  if (!g || g.kind !== 'anon') return
  g.hidden = g.hidden.includes(author) ? g.hidden.filter((h) => h !== author) : [...g.hidden, author]
}

export interface StartOptions {
  sub?: 'tap' | 'reaction'
  seconds?: number
  teamMode?: boolean
  /** "한 판 더"처럼 규칙을 이미 본 경우 소개 화면 없이 바로 시작 */
  skipIntro?: boolean
  question?: string
  theme?: MemoryTheme
}

export function startGame(room: Room, kind: GameKind, opts: StartOptions = {}, now = Date.now()) {
  commitPending(room)
  const id = uid()
  const q = opts.question?.trim() ?? ''
  if (q) room.used[kind] = [...(room.used[kind] ?? []), q]
  const teamMode = (opts.teamMode ?? true) && room.teamCount > 0
  let game: Game
  switch (kind) {
    case 'speed':
      game = { kind, id, teamMode, sub: opts.sub ?? 'tap', seconds: Math.min(30, Math.max(3, opts.seconds ?? 5)), phase: 'play', delayMs: 1500 + Math.floor(Math.random() * 2500), results: {} }
      break
    case 'telepathy':
      game = { kind, id, teamMode, question: q, phase: 'answer', answers: {}, merges: {} }
      break
    case 'nunchi':
      game = { kind, id, teamMode, max: Math.max(5, room.players.length), phase: 'pick', picks: {} }
      break
    case 'who':
      game = { kind, id, teamMode, question: q, phase: 'vote', votes: {} }
      break
    case 'anon':
      game = { kind, id, teamMode, question: q, phase: 'write', answers: {}, hidden: [], queue: [], idx: 0, guesses: {}, correct: {}, lastCorrect: [] }
      break
    case 'race':
      game = { kind, id, teamMode, phase: 'play', goal: RACE_GOAL, startedAt: now, taps: {}, winner: null }
      break
    case 'memory': {
      const theme = opts.theme ?? 'easy'
      game = { kind, id, teamMode, phase: 'play', seed: newSeed(), theme, peekSec: MEMORY_PEEK_SEC[theme], startedAt: now, limitSec: PUZZLE_LIMIT_SEC, progress: {}, finish: {} }
      break
    }
    case 'order':
      game = { kind, id, teamMode, phase: 'play', seed: newSeed(), startedAt: now, limitSec: PUZZLE_LIMIT_SEC, progress: {}, finish: {} }
      break
  }
  game.intro = !opts.skipIntro
  room.game = game
  room.view = 'game'
}

/** 규칙 소개를 끝내고 실제로 시작 */
export function beginGame(room: Room, now = Date.now()) {
  const g = room.game
  if (!g || !g.intro) return
  g.intro = false
  if (g.kind === 'race' || g.kind === 'memory' || g.kind === 'order') g.startedAt = now
}

export function setView(room: Room, view: Room['view']) {
  if (view !== 'game') commitPending(room)
  if (view === 'lobby') room.game = null
  room.view = view
}

export function setTeams(room: Room, count: TeamCount, mode: 'random' | 'role' = 'random') {
  commitPending(room)
  room.teamCount = count
  room.teamScores = Array.from({ length: count }, () => 0)
  if (count === 0) {
    for (const p of room.players) p.team = null
    return
  }
  if (mode === 'role' && count === 2) {
    for (const p of room.players) p.team = p.role === 'teacher' ? 1 : 0
    return
  }
  // 선생님과 학생이 팀마다 고르게 섞이도록 나눠서 돌림
  const order = [...shuffle(room.players.filter((p) => p.role === 'teacher')), ...shuffle(room.players.filter((p) => p.role !== 'teacher'))]
  const offset = Math.floor(Math.random() * count)
  order.forEach((p, i) => {
    p.team = (i + offset) % count
  })
}

export function cycleTeam(room: Room, id: string) {
  const p = playerById(room, id)
  if (!p || room.teamCount === 0) return
  p.team = p.team == null ? 0 : (p.team + 1) % room.teamCount
}

export function removePlayer(room: Room, id: string) {
  room.banned = [...(room.banned ?? []), id]
  room.players = room.players.filter((p) => p.id !== id)
  if (room.hostPlayerId === id) room.hostPlayerId = null
}

function smallestTeam(room: Room): number {
  const sizes = Array.from({ length: room.teamCount }, (_, t) => teamMembers(room, t).length)
  return sizes.indexOf(Math.min(...sizes))
}

export function addPlayer(room: Room, p: Omit<Player, 'team' | 'score' | 'lastSeen'>, now = Date.now()): Player {
  const player: Player = { ...p, team: room.teamCount ? smallestTeam(room) : null, score: 0, lastSeen: now }
  room.players.push(player)
  return player
}

/** 지금 단계에서 받을 제출 키. 재전송된 옛 제출을 거르는 데 쓴다. */
export function submitKey(g: Game): string {
  return g.kind === 'anon' ? `${g.id}:${g.phase}:${g.idx}` : `${g.id}:${g.phase}`
}

/** 참가자 액션 처리. 바뀐 게 있으면 true */
export function handleAction(room: Room, a: Action, now = Date.now()): boolean {
  if (a.t === 'join') {
    if ((room.banned ?? []).includes(a.id)) return false
    const name = a.name.trim().slice(0, 10)
    if (!name) return false
    const existing = playerById(room, a.id)
    if (existing) {
      let unique = name
      for (let i = 2; room.players.some((p) => p !== existing && p.name === unique); i++) unique = `${name}${i}`
      existing.name = unique
      existing.role = a.role
      existing.lastSeen = now
      return true
    }
    // 다른 브라우저로 다시 들어온 경우: 같은 이름의 끊긴 사람을 이어받는다
    const same = room.players.find((p) => !p.bot && p.name === name && !isOnline(room, p, now))
    if (same) {
      same.id = a.id
      same.role = a.role
      same.lastSeen = now
      return true
    }
    let unique = name
    for (let i = 2; room.players.some((p) => p.name === unique); i++) unique = `${name}${i}`
    addPlayer(room, { id: a.id, name: unique, role: a.role }, now)
    return true
  }

  const p = playerById(room, a.id)
  if (!p) return false
  const wasOnline = isOnline(room, p, now)
  p.lastSeen = now
  if (a.t === 'ping') return !wasOnline

  const g = room.game
  if (!g || g.id !== a.gameId || g.intro) return !wasOnline

  if (a.t === 'taps' && (g.kind === 'memory' || g.kind === 'order')) {
    // 진행 상황 (맞힌 쌍 / 없앤 숫자): 늘어나는 쪽만 받는다
    if (g.phase !== 'play' || p.id in g.finish) return false
    const count = Math.min(puzzleTotal(g), Math.max(0, Math.floor(Number(a.count) || 0)))
    if (count <= (g.progress[p.id] ?? 0)) return false
    g.progress[p.id] = count
    return true
  }

  if (a.t === 'taps') {
    if (g.kind !== 'race' || g.phase !== 'play') return false
    const count = Math.max(0, Math.floor(Number(a.count) || 0))
    if (count <= (g.taps[p.id] ?? 0)) return false
    g.taps[p.id] = Math.min(count, g.goal * 3)
    checkRaceFinish(room)
    return true
  }

  if (a.key !== submitKey(g)) return !wasOnline
  const v = a.value
  switch (g.kind) {
    case 'speed':
      if (g.phase !== 'play' || p.id in g.results) return false
      g.results[p.id] = typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : null
      // 연타는 사람이 낼 수 있는 속도(초당 25번)까지만 인정
      if (g.sub === 'tap' && g.results[p.id] != null) g.results[p.id] = Math.min(g.results[p.id]!, g.seconds * 25)
      break
    case 'memory':
    case 'order': {
      // 다 끝냈다는 신호: 각자 폰에서 잰 기록(ms). 사람이 불가능할 만큼 빠른 기록은 받지 않는다
      if (g.phase !== 'play' || p.id in g.finish) return false
      const ms = typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : -1
      if (ms < (g.kind === 'memory' ? 4000 : 2500) || ms > g.limitSec * 1000 + 5000) return false
      g.finish[p.id] = ms
      g.progress[p.id] = puzzleTotal(g)
      const ids = activeIds(room, now)
      if (ids.length && ids.every((id) => id in g.finish)) toResult(room)
      return true
    }
    case 'telepathy': {
      const text = typeof v === 'string' ? v.trim().slice(0, 20) : ''
      if (g.phase !== 'answer' || !text) return false
      g.answers[p.id] = text
      break
    }
    case 'nunchi': {
      const n = Number(v)
      if (g.phase !== 'pick' || p.id in g.picks || !Number.isInteger(n) || n < 1 || n > g.max) return false
      g.picks[p.id] = n
      break
    }
    case 'who':
      if (g.phase !== 'vote' || typeof v !== 'string' || !playerById(room, v)) return false
      g.votes[p.id] = v
      break
    case 'anon':
      if (g.phase === 'write') {
        const text = typeof v === 'string' ? v.trim().slice(0, 60) : ''
        if (!text) return false
        g.answers[p.id] = text
      } else if (g.phase === 'guess') {
        if (typeof v !== 'string' || !playerById(room, v) || p.id === g.queue[g.idx] || v === p.id) return false
        g.guesses[p.id] = v
      } else return false
      break
    case 'race':
      return false
  }
  autoAdvance(room, now)
  return true
}

function checkRaceFinish(room: Room) {
  const g = room.game
  if (!g || g.kind !== 'race' || g.phase !== 'play') return
  const lanes = raceProgress(eff(room), g).lanes
  const best = lanes.reduce<{ key: string; value: number } | null>((a, l) => (!a || l.value > a.value ? l : a), null)
  if (best && best.value >= 1) {
    g.winner = best.key
    toResult(room)
  }
}

/** 접속 중인 모두가 냈으면 자동으로 결과로 (순발력 대결만) */
export function autoAdvance(room: Room, now = Date.now()) {
  const g = room.game
  if (!g) return
  const ids = activeIds(room, now)
  if (!ids.length) return
  const all = (got: Record<string, unknown>, who = ids) => who.length > 0 && who.every((id) => id in got)
  switch (g.kind) {
    case 'speed':
      if (g.phase === 'play' && all(g.results)) toResult(room)
      break
    case 'memory':
    case 'order':
      if (g.phase === 'play' && !g.intro && (all(g.finish) || now > puzzleDeadline(g))) toResult(room)
      break
    // 이심전심·눈치게임·우리 중에 누구·익명 답변은 진행자가 공개 버튼을 누른다 (긴장감)
  }
}

// ── 공개 상태 만들기 ─────────────────────────────────────

function publicGame(g: Game): PublicGame {
  switch (g.kind) {
    case 'speed':
      return {
        kind: g.kind, id: g.id, team: g.teamMode, intro: g.intro, sub: g.sub, seconds: g.seconds, phase: g.phase, delayMs: g.delayMs,
        submitted: Object.keys(g.results),
        ...(g.phase === 'result' ? { results: g.results, awards: g.awards } : {}),
      }
    case 'telepathy':
      return {
        kind: g.kind, id: g.id, team: g.teamMode, intro: g.intro, question: g.question, phase: g.phase,
        submitted: Object.keys(g.answers),
        ...(g.phase === 'result' ? { groups: telepathyGroups(g), awards: g.awards } : {}),
      }
    case 'nunchi':
      return {
        kind: g.kind, id: g.id, team: g.teamMode, intro: g.intro, max: g.max, phase: g.phase,
        submitted: Object.keys(g.picks),
        ...(g.phase === 'result' ? { picks: g.picks, winner: nunchiWinner(g.picks), awards: g.awards } : {}),
      }
    case 'who': {
      const counts = new Map<string, number>()
      for (const t of Object.values(g.votes)) counts.set(t, (counts.get(t) ?? 0) + 1)
      return {
        kind: g.kind, id: g.id, team: g.teamMode, intro: g.intro, question: g.question, phase: g.phase,
        submitted: Object.keys(g.votes),
        ...(g.phase === 'result'
          ? { tally: [...counts.entries()].map(([id, count]) => ({ id, count })).sort((a, b) => b.count - a.count) }
          : {}),
      }
    }
    case 'anon': {
      const inRound = g.phase === 'guess' || g.phase === 'reveal'
      return {
        kind: g.kind, id: g.id, team: g.teamMode, intro: g.intro, question: g.question, phase: g.phase,
        submitted: g.phase === 'write' ? Object.keys(g.answers) : g.phase === 'guess' ? Object.keys(g.guesses) : [],
        answerCount: Object.keys(g.answers).length - g.hidden.length,
        idx: g.idx,
        total: g.queue.length,
        ...(inRound ? { current: g.answers[g.queue[g.idx]] } : {}),
        ...(g.phase === 'reveal' ? { author: g.queue[g.idx], lastCorrect: g.lastCorrect, correct: g.correct } : {}),
        ...(g.phase === 'done' ? { correct: g.correct, awards: g.awards } : {}),
      }
    }
    case 'race':
      return { kind: g.kind, id: g.id, team: g.teamMode, intro: g.intro, phase: g.phase, goal: g.goal, taps: g.taps, winner: g.winner, ...(g.phase === 'result' ? { awards: g.awards } : {}) }
    case 'memory':
      return {
        kind: g.kind, id: g.id, team: g.teamMode, intro: g.intro, phase: g.phase, seed: g.seed, theme: g.theme, peekSec: g.peekSec, limitSec: g.limitSec,
        progress: g.progress, finish: g.finish, submitted: Object.keys(g.finish),
        ...(g.phase === 'result' ? { awards: g.awards } : {}),
      }
    case 'order':
      return {
        kind: g.kind, id: g.id, team: g.teamMode, intro: g.intro, phase: g.phase, seed: g.seed, limitSec: g.limitSec,
        progress: g.progress, finish: g.finish, submitted: Object.keys(g.finish),
        ...(g.phase === 'result' ? { awards: g.awards } : {}),
      }
  }
}

export function toPublic(room: Room, now = Date.now()): PublicState {
  return {
    code: room.code,
    rev: room.rev,
    epoch: room.epoch ?? 0,
    kicked: room.banned ?? [],
    teamCount: room.teamCount,
    players: room.players.map((p) => ({ id: p.id, name: p.name, role: p.role, team: p.team, score: p.score, online: isOnline(room, p, now) })),
    teamScores: room.teamScores,
    view: room.view,
    game: room.game ? publicGame(room.game) : null,
    hostPlayerId: room.hostPlayerId,
    gameCommitted: !!room.game?.committed,
    sentAt: now,
  }
}
