// 같은 그림 찾기 · 숫자 순서대로 — 판마다 진행자가 정한 seed로 모든 폰이 똑같은 배치를 만든다
import type { MemoryTheme } from './types'

export type { MemoryTheme } from './types'

export const MEMORY_PAIRS = 12
export const ORDER_COUNT = 25
export const PUZZLE_LIMIT_SEC = 90
export const MEMORY_PEEK_SEC: Record<MemoryTheme, number> = { easy: 5, hard: 8 }
/** 함정 카드를 누르면 못 누르는 시간 */
export const BOMB_LOCK_MS = 2000
/** 숫자 게임에서 틀리게 누르면 못 누르는 시간 */
export const ORDER_WRONG_LOCK_MS = 1000
export const BOMB = '💣'

/** 쉬움: 모양·색이 확연히 다른 아이콘 / 어려움: 비슷비슷한 표정 */
export const MEMORY_ICONS: Record<MemoryTheme, string[]> = {
  easy: ['🍎', '🚗', '⚽', '🐶', '🌈', '🎸', '🍕', '🚀', '🌻', '🐳', '🎁', '🍦'],
  hard: ['😀', '😃', '😄', '😁', '😆', '😅', '🙂', '😊', '😉', '😌', '😋', '😛'],
}

export const MEMORY_THEME_LABEL: Record<MemoryTheme, string> = { easy: '쉬움', hard: '어려움' }

/** 같은 seed면 어느 폰에서나 같은 순서가 나오는 난수 */
function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function seededShuffle<T>(arr: T[], seed: number): T[] {
  const rand = mulberry32(seed)
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** 25칸: 12쌍 + 함정 카드 1장 */
export function memoryLayout(seed: number, theme: MemoryTheme): string[] {
  const icons = MEMORY_ICONS[theme].slice(0, MEMORY_PAIRS)
  return seededShuffle([...icons, ...icons, BOMB], seed)
}

/** 25칸: 1~25 */
export function orderLayout(seed: number): number[] {
  return seededShuffle(
    Array.from({ length: ORDER_COUNT }, (_, i) => i + 1),
    seed,
  )
}

export function newSeed(): number {
  return Math.floor(Math.random() * 2 ** 31)
}
