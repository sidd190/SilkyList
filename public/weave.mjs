import { clothById, threads } from './silk.mjs'

// Every point of a stroke drifts through a still wind for AGES steps, leaving a faint line each step.
// A point's path depends only on the stroke, so a drawing replays identically at any speed or size,
// and undo can draw the same lines again with subtraction.
export const AGES = 150
const STRIDE = 6
const BATCH = 16384

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
const weftOf = new Map(threads.map(thread => [thread.ink, thread.weft]))

const threadVertex = `#version 300 es
layout(location=0) in vec4 seg; layout(location=1) in vec2 tone;
uniform mat2 arm; uniform vec2 centre, res; uniform float scale, width;
out float side; out vec2 shade;
void main() {
  vec2 a = arm * seg.xy * scale + centre, b = arm * seg.zw * scale + centre;
  vec2 along = b - a; float len = length(along);
  along = len > 1e-4 ? along / len : vec2(1, 0);
  side = (gl_VertexID & 1) == 0 ? -1. : 1.;
  vec2 p = (gl_VertexID < 2 ? a : b) + vec2(-along.y, along.x) * side * width;
  shade = tone;
  gl_Position = vec4(p / res * 2. - 1., 0, 1);
}`
const threadFragment = `#version 300 es
precision highp float;
in float side; in vec2 shade; uniform vec3 warp, weft; out vec4 o;
void main() {
  float a = shade.x * (1. - smoothstep(.35, 1., abs(side)));
  o = vec4(mix(warp, weft, shade.y) * a, a);
}`
const clothVertex = `#version 300 es
void main() { gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 0, 1); }`
const clothFragment = `#version 300 es
precision highp float;
uniform sampler2D silk; uniform vec2 res, light, centre; uniform float scale, slip, dpr; uniform vec3 ground;
out vec4 o;
float cover(vec2 p) { return 1. - exp(-1.9 * max(0., texture(silk, p).a - .006)); }
void main() {
  vec2 px = vec2(gl_FragCoord.x, res.y - gl_FragCoord.y), uv = px / res, q = (px - centre) / scale;
  vec2 fall = vec2(.035 * sin(uv.y * 9. + slip * 7.) * slip, -slip * slip * 1.25 - .12 * slip * sin(uv.x * 5. + 1.));
  vec2 at = uv + fall;
  vec4 t = at.y < 0. ? vec4(0) : texture(silk, at);
  float d = max(0., t.a - .006), c = at.y < 0. ? 0. : 1. - exp(-1.9 * d);

  // the cloth: long folds that catch the light, over a fine weave
  float fold = q.x * 2.6 + q.y * 1.5 + .7 * sin(q.y * 2.3 + q.x * .8) + light.x * 1.6 + light.y * .7;
  float sheen = pow(.5 + .5 * sin(fold), 4.) + .5 * pow(.5 + .5 * sin(fold * 1.7 + 2.), 6.);
  vec2 w = floor(px / dpr);
  float weave = mod(w.x + 2. * w.y, 4.) < 1. ? -.035 : mod(w.x + 2. * w.y, 4.) > 2. ? .02 : 0.;
  vec3 cloth = ground * (.88 + .3 * sheen + weave);
  float shadow = at.y < 0. ? 0. : cover(at - vec2(.004, .008) * scale / res);
  cloth *= 1. - .34 * shadow * (1. - c);

  // the thread: opaque, lit along its slope
  vec2 e = 2. * dpr / res;
  vec2 slope = vec2(cover(at + vec2(e.x, 0)) - cover(at - vec2(e.x, 0)), cover(at + vec2(0, e.y)) - cover(at - vec2(0, e.y)));
  vec2 toLight = normalize(light - q + vec2(1e-3));
  float lit = dot(slope, -toLight);
  vec3 thread = t.rgb / max(t.a, 1e-4);
  thread *= .94 + clamp(lit * .55, -.25, .3);
  thread += vec3(1., .96, .88) * (.3 * smoothstep(1.1, 3.6, d) + .12 * pow(max(0., lit), 2.));
  o = vec4(mix(cloth, min(thread, 1.), c), 1);
}`

function program(gl, vertex, fragment) {
  const linked = gl.createProgram()
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type)
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(linked, shader)
  }
  gl.linkProgram(linked)
  if (!gl.getProgramParameter(linked, gl.LINK_STATUS) && !gl.isContextLost()) {
    throw new Error([...gl.getAttachedShaders(linked).map(s => gl.getShaderInfoLog(s)), gl.getProgramInfoLog(linked)].join('\n'))
  }
  const names = Array.from({ length: gl.getProgramParameter(linked, gl.ACTIVE_UNIFORMS) ?? 0 }, (_, i) => gl.getActiveUniform(linked, i).name)
  return { linked, at: Object.fromEntries(names.map(name => [name, gl.getUniformLocation(linked, name)])) }
}

// Column-major 2x2. Two-way is a left and right mirror; above that every turn is also mirrored, so petals are whole.
export function arms(symmetry) {
  const turns = symmetry === 2 ? 1 : symmetry
  return Array.from({ length: turns }, (_, i) => i * 2 * Math.PI / turns).flatMap(angle =>
    (symmetry === 1 ? [1] : [1, -1]).map(flip => [Math.cos(angle) * flip, Math.sin(angle) * flip, -Math.sin(angle), Math.cos(angle)]))
}

function drift(x, y, seed) {
  const path = new Float32Array(AGES * 2)
  let vx = 0, vy = 0
  for (let age = 0; age < AGES; age++) {
    path[age * 2] = x
    path[age * 2 + 1] = y
    const z = age * .011
    const angle = 1.9 * (Math.sin(x * 6.1 + seed) + Math.sin(y * 5.3 - seed * 1.7 + z) + Math.sin((x + y) * 3.9 + seed * .6 - z))
    vx = vx * .955 + Math.cos(angle) * .00008
    vy = vy * .955 + Math.sin(angle) * .00008
    x += vx
    y += vy
  }
  return path
}

class Thread {
  constructor(stroke) {
    this.stroke = stroke
    this.arms = arms(stroke.symmetry)
    this.warp = rgb(stroke.ink)
    this.weft = rgb(weftOf.get(stroke.ink) ?? stroke.ink)
    this.paths = []
    this.ages = []
    this.used = 0
    this.closed = false
    this.direction = 1
    const [x, y] = stroke.points[0]
    this.seed = (x * 12.9898 + y * 78.233) % (2 * Math.PI)
  }

  // Curve through the points. The newest span waits for its next point, or for the stroke to close.
  grow() {
    const { points } = this.stroke
    const end = this.closed ? points.length - 1 : points.length - 2
    if (!this.paths.length) this.push(points[0])
    for (; this.used < end; this.used++) {
      const i = this.used
      const [a, b, c, d] = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(points.length - 1, i + 2)]]
      const parts = Math.min(12, Math.max(1, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / .007)))
      for (let part = 1; part <= parts; part++) {
        const t = part / parts
        this.push([0, 1].map(k => .5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t)))
      }
    }
  }

  push([x, y]) {
    this.paths.push(drift(x - .5, y - .5, this.seed))
    if (this.paths.length > 1) this.ages.push(0)
  }
}

export class Weave {
  constructor(canvas) {
    this.canvas = canvas
    this.threads = []
    this.buffer = new Float32Array(BATCH * STRIDE)
    this.light = [-.35, -.45]
    this.slip = 0
    this.cloth = clothById()
    this.dpr = 1
    this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false })
    if (this.gl && !this.gl.getExtension('EXT_color_buffer_float') && !this.gl.getExtension('EXT_color_buffer_half_float')) this.gl = null
    // Without float WebGL the same lines are painted flat on a 2D canvas.
    if (this.gl) this.setup()
    else {
      this.ctx = canvas.getContext('2d')
      if (!this.ctx) throw new Error('This browser could not start the drawing surface.')
    }
  }

  setup() {
    const { gl } = this
    this.line = program(gl, threadVertex, threadFragment)
    this.sheet = program(gl, clothVertex, clothFragment)
    this.vao = gl.createVertexArray()
    gl.bindVertexArray(this.vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, this.buffer.byteLength, gl.DYNAMIC_DRAW)
    for (const [index, size, offset] of [[0, 4, 0], [1, 2, 16]]) {
      gl.enableVertexAttribArray(index)
      gl.vertexAttribPointer(index, size, gl.FLOAT, false, STRIDE * 4, offset)
      gl.vertexAttribDivisor(index, 1)
    }
    this.texture = gl.createTexture()
    this.target = gl.createFramebuffer()
  }

  // centre and scale are in canvas pixels
  size(width, height, { centre = [width / 2, height / 2], scale = Math.min(width, height), dpr = 1 } = {}) {
    Object.assign(this, { centre, scale, dpr })
    this.canvas.width = width
    this.canvas.height = height
    if (this.gl) {
      const { gl } = this
      gl.bindTexture(gl.TEXTURE_2D, this.texture)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null)
      for (const [key, value] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST],
        [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, key, value)
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.target)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texture, 0)
    }
    this.clear()
  }

  clear() {
    this.threads = []
    this.slip = 0
    if (this.gl) {
      this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, this.target)
      this.gl.clearColor(0, 0, 0, 0)
      this.gl.clear(this.gl.COLOR_BUFFER_BIT)
    } else {
      this.ctx.fillStyle = this.cloth.ground
      this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height)
    }
  }

  begin(stroke) {
    const thread = new Thread(stroke)
    this.threads.push(thread)
    return thread
  }

  add(stroke) {
    const thread = this.begin(stroke)
    thread.closed = true
    thread.grow()
    return thread
  }

  // Pull a stroke back out. `rest` is what should remain.
  remove(stroke, rest) {
    if (!this.gl) return this.redraw(rest)
    let thread = this.threads.find(item => item.stroke === stroke)
    if (!thread) {
      thread = this.add(stroke)
      thread.ages.fill(AGES)
    }
    thread.direction = -1
  }

  // shortcut: a full 80-thread silk redraws in one 1.6 s step on resize, spread it over frames if that starts to matter
  redraw(strokes) {
    this.clear()
    for (const stroke of strokes) this.add(stroke)
    this.finish()
  }

  get busy() { return this.threads.length > 0 }

  // Advance every living line by `steps` ages.
  step(steps) {
    for (const thread of this.threads) {
      const forward = thread.direction > 0
      let count = 0
      let alive = false
      for (let i = 0; i < thread.ages.length; i++) {
        const from = thread.paths[i], to = thread.paths[i + 1]
        for (let s = 0; s < steps; s++) {
          if (forward ? thread.ages[i] >= AGES : thread.ages[i] <= 0) break
          const age = forward ? thread.ages[i]++ : --thread.ages[i]
          const x0 = from[age * 2], y0 = from[age * 2 + 1], x1 = to[age * 2], y1 = to[age * 2 + 1]
          const life = age / AGES
          const at = count++ * STRIDE
          this.buffer[at] = x0; this.buffer[at + 1] = y0; this.buffer[at + 2] = x1; this.buffer[at + 3] = y1
          this.buffer[at + 4] = (age % 6 ? .045 : .24) * (1 - life) ** 1.25 * Math.min(1, (i + 1) / 16)
          this.buffer[at + 5] = .5 + .5 * Math.sin(2 * Math.atan2(y1 - y0, x1 - x0) + life * 2.4)
          if (count === BATCH) { this.flush(thread, count); count = 0 }
        }
        alive ||= forward ? thread.ages[i] < AGES : thread.ages[i] > 0
      }
      if (count) this.flush(thread, count)
      thread.done = !alive && thread.closed
    }
    this.threads = this.threads.filter(thread => !thread.done)
  }

  finish() { this.step(AGES) }

  flush(thread, count) {
    const width = Math.max(1.1, this.scale * .0016)
    const thin = Math.min(1, this.scale * .0016 / width)
    if (!this.gl) return this.flush2d(thread, count, width)
    const { gl, line } = this
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target)
    gl.viewport(0, 0, this.canvas.width, this.canvas.height)
    gl.useProgram(line.linked)
    gl.enable(gl.BLEND)
    gl.blendEquation(thread.direction > 0 ? gl.FUNC_ADD : gl.FUNC_REVERSE_SUBTRACT)
    gl.blendFunc(gl.ONE, gl.ONE)
    if (thin < 1) for (let i = 0; i < count; i++) this.buffer[i * STRIDE + 4] *= thin
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.buffer, 0, count * STRIDE)
    gl.uniform2f(line.at.res, this.canvas.width, this.canvas.height)
    gl.uniform2f(line.at.centre, ...this.centre)
    gl.uniform1f(line.at.scale, this.scale)
    gl.uniform1f(line.at.width, width)
    gl.uniform3f(line.at.warp, ...thread.warp)
    gl.uniform3f(line.at.weft, ...thread.weft)
    for (const arm of thread.arms) {
      gl.uniformMatrix2fv(line.at.arm, false, arm)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count)
    }
  }

  flush2d(thread, count, width) {
    const { ctx, buffer } = this
    ctx.strokeStyle = thread.stroke.ink
    ctx.lineWidth = width / this.scale
    for (const arm of thread.arms) {
      ctx.setTransform(...arm.map(n => n * this.scale), ...this.centre)
      for (let i = 0; i < count * STRIDE; i += STRIDE) {
        ctx.globalAlpha = buffer[i + 4]
        ctx.beginPath()
        ctx.moveTo(buffer[i], buffer[i + 1])
        ctx.lineTo(buffer[i + 2], buffer[i + 3])
        ctx.stroke()
      }
    }
    ctx.resetTransform()
    ctx.globalAlpha = 1
  }

  render() {
    if (!this.gl) return
    const { gl, sheet } = this
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, this.canvas.width, this.canvas.height)
    gl.disable(gl.BLEND)
    gl.useProgram(sheet.linked)
    gl.uniform2f(sheet.at.res, this.canvas.width, this.canvas.height)
    gl.uniform2f(sheet.at.centre, ...this.centre)
    gl.uniform2f(sheet.at.light, ...this.light)
    gl.uniform1f(sheet.at.scale, this.scale)
    gl.uniform1f(sheet.at.slip, this.slip)
    gl.uniform1f(sheet.at.dpr, this.dpr)
    gl.uniform3f(sheet.at.ground, ...rgb(this.cloth.ground))
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  dispose() { this.gl?.getExtension('WEBGL_lose_context')?.loseContext() }
}

// How far a drawing spreads from its centre, so covers can be shown whole.
export function spread(strokes) {
  let far = .2
  for (const { points } of strokes) for (const [x, y] of points) far = Math.max(far, Math.hypot(x - .5, y - .5))
  return far + .05
}

let press
// One hidden surface prints every still picture, because browsers allow only a few live WebGL contexts.
export function print(target, { strokes, cloth }, { centre = [.5, .5], fill = .47, dpr = 1 } = {}) {
  if (!press || press.gl?.isContextLost()) press = new Weave(document.createElement('canvas'))
  const { width, height } = target
  press.cloth = clothById(cloth)
  press.size(width, height, {
    centre: [width * centre[0], height * centre[1]],
    scale: Math.min(width, height) * fill / spread(strokes), dpr
  })
  press.redraw(strokes)
  press.render()
  target.getContext('2d').drawImage(press.canvas, 0, 0)
}
