// Shared by the browser and the server: no DOM in here.

// Shot silk: each thread shows its warp colour one way and its weft colour the other.
export const threads = [
  { name: 'Zari gold', ink: '#e9b44c', weft: '#fff0bd' },
  { name: 'Rani pink', ink: '#ff4a8d', weft: '#ffb066' },
  { name: 'Parrot', ink: '#b9e04a', weft: '#1fa870' },
  { name: 'Sky', ink: '#6fd0ff', weft: '#e2f6ff' },
  { name: 'Jamun', ink: '#8f7bff', weft: '#ff8fd0' },
  { name: 'Ivory', ink: '#fff4e0', weft: '#e8c9a0' },
  { name: 'Madder', ink: '#7d0f2c', weft: '#e0452c' }
]
export const inks = threads.map(thread => thread.ink)
export const legacyInks = ['#b64f34', '#404da5', '#567b64', '#6c397e', '#a57936', '#e1fc7b', '#ff886c', '#99c6ff', '#cb9cff', '#f5d49a']

// Kanchipuram pairings: a saturated body and a contrast border. `scale` is the pentatonic the cloth plays in.
export const cloths = [
  { id: 'lac', name: 'Lac red', ground: '#8f1130', text: '#fff0dc', band: '#eaa928', bandText: '#36060f', deep: '#3a0613', scale: [0, 2, 4, 7, 9] },
  { id: 'peacock', name: 'Peacock', ground: '#00535f', text: '#eafff6', band: '#b8154f', bandText: '#fff2ec', deep: '#00262d', scale: [0, 2, 4, 7, 11] },
  { id: 'turmeric', name: 'Turmeric', ground: '#eda51c', text: '#3d0715', band: '#6a0f2a', bandText: '#fff0dc', deep: '#430819', scale: [0, 2, 5, 7, 9] },
  { id: 'amaranth', name: 'Amaranth', ground: '#6f1a63', text: '#fff0f6', band: '#9ccb45', bandText: '#1d0a1a', deep: '#2f092a', scale: [0, 3, 5, 8, 10] },
  { id: 'leaf', name: 'Leaf', ground: '#175232', text: '#f3ffe6', band: '#bf3a1f', bandText: '#fff4e8', deep: '#082415', scale: [0, 2, 5, 7, 10] },
  { id: 'indigo', name: 'Indigo', ground: '#1d2d7a', text: '#eef1ff', band: '#f08c2a', bandText: '#120f33', deep: '#0c1238', scale: [0, 2, 3, 7, 9] }
]
export const defaultCloth = 'indigo'
export const clothById = id => cloths.find(cloth => cloth.id === id) ?? cloths.find(cloth => cloth.id === defaultCloth)

export const categories = ['Design', 'Engineering', 'Experiments', 'Writing']
export const symmetries = [1, 2, 4, 6, 8]
export const maxStrokes = 80
export const maxPoints = 240
// 0 to 1 is the centre square of the screen. The rest lets a wide screen be drawn to its edges.
export const reach = [-1, 2]

export const prints = ['Tidal', 'Eclipse', 'Orchid', 'Relay', 'Moth', 'Lantern']
export const printCloths = ['peacock', 'indigo', 'amaranth', 'lac', 'turmeric', 'leaf']

const { sin, cos, PI } = Math
const designs = [
  [2, [
    [3, t => [.02 + .44 * t, .04 - .3 * sin(t * 2.6) + .16 * sin(t * 7)]],
    [3, t => [.03 + .36 * t, .2 - .3 * sin(t * 3.4)]],
    [0, t => [.01 + .4 * sin(t * 1.7), -.26 + .5 * t + .08 * sin(t * 6)]],
    [5, t => [.02 + .18 * sin(t * PI), -.2 + .5 * t]]]],
  [8, [
    [4, t => [.1 + .24 * t, .13 * sin(t * PI)]],
    [3, t => [.32 * cos(t * .8), .32 * sin(t * .8)]],
    [5, t => [.04 + .15 * t, .05 * sin(t * PI)]]]],
  [6, [
    [1, t => [.05 + .33 * sin(t * PI * .5), .13 * sin(t * PI)]],
    [0, t => [.03 + .21 * t, .055 * sin(t * PI)]],
    [4, t => [.2 + .16 * t, .1 * cos(t * 3)]]]],
  [4, [
    [0, t => [.34 * sin(t * 2.4), .38 * t * cos(t * 1.4)]],
    [5, t => [.08 + .22 * t, .16 * sin(t * PI)]],
    [1, t => [.03 + .12 * t, .09 * sin(t * 4)]]]],
  [2, [
    [6, t => [.02 + .42 * sin(t * 2.2), -.3 + .36 * t]],
    [6, t => [.02 + .3 * sin(t * 2.7), .02 + .34 * t]],
    [1, t => [.03 + .32 * sin(t * 2.5), -.18 + .3 * t]],
    [6, t => [.01 + .13 * t * t, -.24 - .17 * t]]]],
  [6, [
    [2, t => [.06 + .3 * t, .12 * sin(t * PI * 2)]],
    [0, t => [.24 + .1 * cos(t * 5), .1 * sin(t * 5)]],
    [5, t => [.03 + .12 * t, .04 * sin(t * PI)]]]]
]

export function sampleSilk(variant) {
  const [symmetry, curves] = designs[variant]
  return curves.map(([thread, curve]) => ({
    ink: inks[thread], symmetry,
    points: Array.from({ length: 90 }, (_, i) => curve(i / 89).map(n => Math.round((n + .5) * 10000) / 10000))
  }))
}
