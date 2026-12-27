import type { Disc, Song } from '../../shared/types'

interface DemoTrack {
  title: string
  durationMs: number
}

const track = (title: string, seconds: number): DemoTrack => ({ title, durationMs: seconds * 1000 })

const catalogue: { name: string; title: string; artist: string; tracks: DemoTrack[] }[] = [
  { name: 'rings', title: 'Parallel Rooms', artist: 'Nora Vint', tracks: [track('Hallway', 214), track('North Window', 187), track('Lamp', 241)] },
  { name: 'split', title: 'Half Past Blue', artist: 'The Ferry Set', tracks: [track('Gangway', 198), track('Slow Tide', 262)] },
  { name: 'stripes', title: 'Field Signals', artist: 'Okta', tracks: [track('Carrier', 176), track('Sideband', 205), track('Drift', 233)] },
  { name: 'dots', title: 'Small Weather', artist: 'Juno Pell', tracks: [track('Drizzle', 154), track('Clearing', 221)] },
  { name: 'arc', title: 'Long Exposure', artist: 'Marit Oss', tracks: [track('Shutter', 246), track('Grain', 192)] },
  { name: 'grid', title: 'Night Bus Atlas', artist: 'Route Nine', tracks: [track('Depot', 203), track('Last Stop', 258)] },
  { name: 'wedge', title: 'Citrus Hour', artist: 'Palma Dry', tracks: [track('Peel', 169), track('Pith', 184)] },
  { name: 'waves', title: 'Salt Radio', artist: 'Low Harbour', tracks: [track('Buoy', 227), track('Foghorn', 195)] }
]

export const demoRack: Disc[] = catalogue.map(({ name, title, artist }) => ({
  uri: `demo:${name}`,
  title,
  artist,
  kind: 'demo'
}))

export const demoTracks = (uri: string): DemoTrack[] =>
  catalogue.find(({ name }) => uri === `demo:${name}`)?.tracks ?? [track('Untitled', 180)]

export const demoSongs = (uri: string): Song[] => {
  const artist = catalogue.find(({ name }) => uri === `demo:${name}`)?.artist ?? ''
  return demoTracks(uri).map(({ title }, index) => ({ uri: `${uri}#${index}`, title, artist }))
}
