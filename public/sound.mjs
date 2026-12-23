// Plucked notes from the cloth's own five-note scale. Off until the visitor turns it on.
const key = 'silky-sound'
let context, out
let on = false
let last = 0

function start() {
  context ??= new AudioContext()
  void context.resume()
  if (out) return
  out = context.createGain()
  out.gain.value = .5
  const echo = context.createDelay(1)
  const feedback = context.createGain()
  const soft = context.createBiquadFilter()
  echo.delayTime.value = .31
  feedback.gain.value = .42
  soft.type = 'lowpass'
  soft.frequency.value = 1500
  out.connect(context.destination)
  out.connect(echo).connect(soft).connect(feedback).connect(echo)
  feedback.connect(context.destination)
}

export const wanted = () => {
  try { return localStorage.getItem(key) === 'on' } catch { return false }
}

export function setSound(value) {
  on = value
  if (on) start()
  else void context?.suspend()
  try { localStorage.setItem(key, on ? 'on' : 'off') } catch {}
}

// `height` runs 0 to 1, low to high.
export function pluck(scale, height, { gap = .085, level = .16 } = {}) {
  if (!on || context.currentTime - last < gap) return
  const now = last = context.currentTime
  const step = Math.round(Math.max(0, Math.min(1, height)) * 14)
  const pitch = 146.83 * 2 ** ((scale[step % 5] + 12 * Math.floor(step / 5)) / 12)
  for (const [ratio, gain, length] of [[1, level, 1.5], [2.002, level * .28, .7]]) {
    const voice = context.createOscillator()
    const shape = context.createGain()
    voice.type = 'triangle'
    voice.frequency.value = pitch * ratio
    shape.gain.setValueAtTime(0, now)
    shape.gain.linearRampToValueAtTime(gain, now + .012)
    shape.gain.exponentialRampToValueAtTime(.0001, now + length)
    voice.connect(shape).connect(out)
    voice.start(now)
    voice.stop(now + length)
  }
}

export function rustle() {
  if (!on) return
  const now = context.currentTime
  const length = 1.1
  const buffer = context.createBuffer(1, context.sampleRate * length, context.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  const noise = context.createBufferSource()
  const band = context.createBiquadFilter()
  const shape = context.createGain()
  noise.buffer = buffer
  band.type = 'bandpass'
  band.frequency.setValueAtTime(3200, now)
  band.frequency.exponentialRampToValueAtTime(380, now + length)
  shape.gain.setValueAtTime(0, now)
  shape.gain.linearRampToValueAtTime(.16, now + .18)
  shape.gain.exponentialRampToValueAtTime(.0001, now + length)
  noise.connect(band).connect(shape).connect(out)
  noise.start(now)
}
