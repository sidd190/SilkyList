export const inks = ['#e1fc7b', '#ff886c', '#99c6ff', '#cb9cff', '#f5d49a']
export const legacyInks = ['#b64f34', '#404da5', '#567b64', '#6c397e', '#a57936']
export const categories = ['Design', 'Engineering', 'Experiments', 'Writing']
export const symmetries = [1, 2, 4, 6, 8]
export const maxStrokes = 36
export const maxPoints = 200

export function sampleSilk(variant) {
  return Array.from({ length: 13 }, (_, index) => ({
    ink: inks[(variant + (index > 9 ? 1 : 0)) % inks.length],
    symmetry: [2, 4, 6, 8][variant % 4],
    points: Array.from({ length: 150 }, (_, step) => {
      const angle = step / 149 * 2 * Math.PI
      const phase = index * .051
      const width = .27 + index * .006
      const x = Math.cos(angle + phase) * width + .095 * Math.cos(angle * 3 + phase * 2)
      const y = .23 * Math.sin(angle * 2 + phase) + .097 * Math.sin(angle + phase)
      return [.5 + x, .5 + y]
    })
  }))
}

function thread(ctx, points, size, offset) {
  let previous
  for (const [index, [x, y]] of points.entries()) {
    const drift = offset * Math.sin(index * .095) * size * .0028
    const next = [(x - .5) * size + drift, (y - .5) * size - drift]
    if (!previous) ctx.moveTo(...next)
    else ctx.quadraticCurveTo(...previous, (previous[0] + next[0]) / 2, (previous[1] + next[1]) / 2)
    previous = next
  }
  if (previous) ctx.lineTo(...previous)
}

export function drawSilk(canvas, strokes, background) {
  const ctx = canvas.getContext('2d')
  const { width, height } = canvas
  const size = Math.min(width, height)
  ctx.clearRect(0, 0, width, height)
  if (background) {
    ctx.fillStyle = background
    ctx.fillRect(0, 0, width, height)
  }
  ctx.save()
  ctx.translate(width / 2, height / 2)
  for (const { ink, symmetry, points } of strokes) {
    ctx.strokeStyle = ink
    ctx.lineCap = 'round'
    for (let axis = 0; axis < symmetry; axis++) {
      ctx.save()
      ctx.rotate(axis * 2 * Math.PI / symmetry)
      if (axis % 2) ctx.scale(-1, 1)
      for (const strand of [-3, -2, -1, 0, 1, 2, 3]) {
        ctx.beginPath()
        ctx.lineWidth = size * (strand === 0 ? .0021 : .0009)
        ctx.globalAlpha = strand === 0 ? .7 : .23
        thread(ctx, points, size, strand)
        ctx.stroke()
      }
      ctx.restore()
    }
  }
  ctx.restore()
}
