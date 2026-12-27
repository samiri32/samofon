export interface Finish {
  name: string
  shell: string
  strip: string
  wall: string
  metalness: number
}

export const finishes = {
  graphite: { name: 'Graphite', shell: '#17181a', strip: '#ffffff', wall: '#c4c1ba', metalness: 0.3 },
  silver: { name: 'Silver', shell: '#b9bcbe', strip: '#ffffff', wall: '#8f979b', metalness: 0.7 },
  white: { name: 'White', shell: '#efede8', strip: '#ffffff', wall: '#a9b2a6', metalness: 0 },
  cherry: { name: 'Cherry', shell: '#7a1220', strip: '#f3e6dc', wall: '#cdbfb2', metalness: 0.15 }
} satisfies Record<string, Finish>

export type FinishId = keyof typeof finishes

export interface Look {
  finish: FinishId
  matchWall: boolean
  sounds: boolean
}

const KEY = 'samofon.look'

export function loadLook(): Look {
  const look: Look = { finish: 'graphite', matchWall: false, sounds: true }
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    if (Object.hasOwn(finishes, saved.finish)) look.finish = saved.finish
    if (typeof saved.matchWall === 'boolean') look.matchWall = saved.matchWall
    if (typeof saved.sounds === 'boolean') look.sounds = saved.sounds
  } catch {
    // Keep the defaults.
  }
  return look
}

export const saveLook = (look: Look) => localStorage.setItem(KEY, JSON.stringify(look))
