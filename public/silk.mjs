export const inks = ['#b64f34', '#404da5', '#567b64', '#6c397e', '#a57936']
export const categories = ['Design', 'Engineering', 'Experiments', 'Writing']
export const symmetries = [1, 2, 4, 6, 8]
export const maxStrokes = 36
export const maxPoints = 200

export function sampleSilk(variant) {
  return Array.from({ length: 9 }, (_, index) => ({
    ink: inks[variant % inks.length],
    symmetry: [6, 4, 8, 2][variant % 4],
    points: Array.from({ length: 90 }, (_, step) => {
      const angle = step / 89 * 2 * Math.PI
      const radius = .08 + index * .009 + .125 * Math.sin(angle * (variant % 3 + 2))
      const turn = angle * (variant % 2 + 1) + index * .071
      return [ .5 + radius * Math.cos(turn) + .075 * Math.cos(angle), .5 + radius * Math.sin(turn) ]
    })
  }))
}

export function drawSilk(canvas, strokes) {
  const ctx = canvas.getContext('2d')
  const { width, height } = canvas
  const size = Math.min(width, height)
  ctx.clearRect(0, 0, width, height)
  ctx.save()
  ctx.translate(width / 2, height / 2)
  for (const { ink, symmetry, points } of strokes) {
    ctx.strokeStyle = ink
    ctx.lineCap = 'round'
    for (let axis = 0; axis < symmetry; axis++) {
      ctx.save()
      ctx.rotate(axis * 2 * Math.PI / symmetry)
      if (axis % 2) ctx.scale(-1, 1)
      for (const strand of [-2, -1, 0, 1, 2]) {
        ctx.beginPath()
        ctx.lineWidth = strand === 0 ? 1 : .5
        ctx.globalAlpha = strand === 0 ? .74 : .22
        for (const [index, [x, y]] of points.entries()) {
          const drift = strand * Math.sin(index / 13) * size * .003
          const sx = (x - .5) * size + drift
          const sy = (y - .5) * size + drift
          if (index === 0) ctx.moveTo(sx, sy)
          else ctx.lineTo(sx, sy)
        }
        ctx.stroke()
      }
      ctx.restore()
    }
  }
  ctx.restore()
}
