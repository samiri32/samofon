/** Quiet mechanical noises for the clamper, made on the fly. */
let context: AudioContext | null = null
let noise: AudioBuffer | null = null
let enabled = true

export const setSounds = (on: boolean) => (enabled = on)

function audio(): AudioContext {
  if (!context) {
    context = new AudioContext()
    noise = context.createBuffer(1, context.sampleRate, context.sampleRate)
    const samples = noise.getChannelData(0)
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
  }
  if (context.state === 'suspended') void context.resume()
  return context
}

function hiss(at: number, length: number, cutoff: number, level: number, attack: number): void {
  const c = audio()
  const source = new AudioBufferSourceNode(c, { buffer: noise, loop: true })
  const filter = new BiquadFilterNode(c, { type: 'lowpass', frequency: cutoff })
  const gain = new GainNode(c, { gain: 0 })
  gain.gain.setValueAtTime(0, at)
  gain.gain.linearRampToValueAtTime(level, at + attack)
  gain.gain.linearRampToValueAtTime(0, at + length)
  source.connect(filter).connect(gain).connect(c.destination)
  source.start(at)
  source.stop(at + length)
}

function clunk(at: number, level: number): void {
  const c = audio()
  const body = new OscillatorNode(c, { frequency: 130 })
  const gain = new GainNode(c, { gain: 0 })
  body.frequency.setValueAtTime(130, at)
  body.frequency.exponentialRampToValueAtTime(60, at + 0.08)
  gain.gain.setValueAtTime(level, at)
  gain.gain.exponentialRampToValueAtTime(0.0005, at + 0.12)
  body.connect(gain).connect(c.destination)
  body.start(at)
  body.stop(at + 0.13)
  hiss(at, 0.03, 1800, level * 0.5, 0.002)
}

/** The clamper lets go, slides along its rail and grips the next disc. */
export function playTravel(delayMs: number, durationMs: number, slides: boolean): void {
  if (!enabled) return
  const start = audio().currentTime + delayMs / 1000
  const length = durationMs / 1000
  if (slides) {
    clunk(start + 0.02, 0.05)
    hiss(start + length * 0.18, length * 0.64, 520, 0.035, length * 0.25)
  }
  clunk(start + length * 0.96, 0.09)
}
