// The dots behind the page. WebGL2, no library.
// A soft body moves underneath and is never drawn: each dot asks how close it is and grows, shifts and lights up.
// Where a game has its picture, finer dots gather, take its colors, and grow until they are the picture. Then the real image
// takes over. Around it the dots of the page themselves grow until they touch and close, so there is only one field.

const VERTEX = `#version 300 es
precision highp float;
uniform vec2 size, origin;        // of the canvas, and of the first dot
uniform float grid, unit;         // grid step in pixels, and pixels per CSS pixel
uniform int columns;
uniform float power;              // how much of the body there is
uniform vec3 bodies[4];           // x, y, radius
uniform vec4 ripples[3];          // x, y, radius, strength
uniform vec4 quiet[12];           // places to keep calm: centre and half size. A negative height marks the name.
uniform int quiets;
uniform vec4 zones[4];            // the pictures with their margins: left, top, right, bottom
uniform vec4 halos[4];            // for each: 1 or -1 for the way it leans, how awake the field around it is, how far the
                                  // surface takes to open into dots, and how far the light runs out into the field
uniform vec4 lines[4];            // for a picture as wide as the screen: middle and swing of its upper and its lower line
uniform vec4 sunk;                // for each of those: 0 while it is a swell close under its title, 1 when it has its final lines
uniform float room;               // around a picture, for the dots that draw it
uniform bool fine;                // drawing a picture
uniform int mine;                 // which one
uniform bool big;                 // only those of its dots that belong to the plain grid. They come last and lie on top.
uniform int finer;                // how many dots of the picture stand on one step of the plain grid
uniform vec3 water;               // the color of the margin
uniform bool plain;               // starts as plain swelling dots, without the picture in them
uniform vec2 focus;               // the part of the picture that starts, 0 to 1
uniform float grown, lod;         // how far the picture is, 0 to 1, and the texture level of one dot
uniform vec4 lens;                // x, y, radius, strength
uniform sampler2D picture;
out vec2 at;
flat out float radius;
out float sharp;
out vec4 paint;

const vec3 REST = vec3(33, 43, 50) / 255.;
const vec3 DEEP = vec3(27, 62, 86) / 255.;
const vec3 CREST = vec3(132, 206, 224) / 255.;

// The outline of a picture, as a distance from its middle in each direction: a long shoulder that rises to one side.
const float ROUND[11] = float[](.9015, .0512, .01, .0425, -.0562, -.0283, .0371, -.0801, -.0074, -.0059, .0089);

/** How far a place is outside a picture, in pixels, and the way there. Below zero the picture is whole. */
vec3 beyond(vec2 spot, int i) {
  vec2 reach = (zones[i].zw - zones[i].xy) * .5, p = (spot - zones[i].xy) / reach - 1.;
  p.x *= halos[i].x;
  if (lines[i].x != 0.) {
    float swing = mix(sin(p.x * 1.5), sin(p.x * 1.2 + .1), sunk[i]), over = lines[i].x + lines[i].y * swing - p.y, under = p.y - lines[i].z - lines[i].w * swing;
    float far = max(over, under) * reach.y;
    if (far > 0.) far /= 1. + .2 * sunk[i] * sin(p.x * 3.1 + (over > under ? 1. : 3.4));   // the way out is longer in some places than in others
    return vec3(far, normalize(vec2(p.x * .5, over > under ? -1. : 1.)));
  }
  float turn = atan(p.y, p.x), far = max(length(p), .01), edge = ROUND[0];
  for (int k = 1; k < 6; k++) edge += ROUND[2 * k - 1] * cos(float(k) * turn) + ROUND[2 * k] * sin(float(k) * turn);
  return vec3((1. - edge / far) * length(p * reach), p / far);
}
/** The light around a picture. It runs far out over the shoulder and along the low side, and is short in between. */
float glow(vec3 b, int i) {
  float wide = halos[i].w * (.72 + .5 * smoothstep(-.2, 1., dot(b.yz, vec2(.62, -.78))) + .3 * smoothstep(.4, 1., dot(b.yz, vec2(-.95, .3))));
  if (lines[i].x != 0.) wide = mix(wide, halos[i].w * 1.25, sunk[i]);
  float x = max(b.x - halos[i].z * .4, 0.) / wide;
  return exp(-x * x * 1.7) * halos[i].y;
}
/** Its color: light blue at the picture, then deep blue, then resting. The side towards the light is brighter. */
vec3 shine(vec3 b, float a, int i) {
  float sun = smoothstep(-.75, .8, dot(b.yz, vec2(-.2 * halos[i].x, -.95))) * mix(.3, 1., exp(min(b.x, 0.) / (grid * 3.2)));
  return mix(REST, mix(DEEP, CREST, smoothstep(.2, 1., a) * mix(.36, .95, sun)), smoothstep(0., .45, a));
}

void main() {
  ivec2 cell = ivec2(gl_InstanceID % columns, gl_InstanceID / columns);
  if (big) cell *= finer;
  float pitch = fine ? grid / float(finer) : grid;
  vec2 spot = origin + pitch * vec2(cell);

  float field = 0.;
  vec2 slope = vec2(0);
  for (int i = 0; i < 4; i++) {
    vec2 d = (spot - bodies[i].xy) / bodies[i].z;
    float k = exp(-pow(dot(d, d), 1.5) * 1.25) * power;
    field += k;
    slope += d * k;
  }

  float calm = 1., clear = 1., open = 1., space = 1.;
  for (int i = 0; i < quiets; i++) {
    float away = length(max(abs(spot - quiet[i].xy) - abs(quiet[i].zw), 0.)) / unit;
    open *= smoothstep(0., 30., away);
    if (quiet[i].w < 0.) { calm *= mix(.1, 1., smoothstep(0., 130., away)); space *= smoothstep(6., 3.4 * grid / unit, away); }
    else { calm *= smoothstep(10., 170., away); clear *= smoothstep(4., 26., away); space *= smoothstep(2., 3.2 * grid / unit, away); }
  }

  float lift = smoothstep(.1, .72, field) * calm;
  float light = .42 - slope.x * .5 - slope.y * .8;   // from above, a little from the left
  float rim = clamp(field / .1, 0., 1.) * clamp((.34 - field) / .2, 0., 1.);

  float wave = 0.;
  vec2 push = slope * grid * 1.1 * calm;
  for (int i = 0; i < 3; i++) {
    vec2 d = spot - ripples[i].xy;
    float far = length(d), x = (far - ripples[i].z) / (62. * unit);
    float ring = exp(-x * x) * ripples[i].w * mix(.35, 1., calm);
    wave += ring;
    push += d / max(far, 1.) * ring * grid * .6;
  }

  float crest = smoothstep(.5, .98, light) * lift;
  radius = grid * (.075 - .03 * rim * calm + .38 * lift * (.42 + .58 * clamp(light, 0., 1.)) + .17 * wave);
  radius = max(radius, .8);
  vec3 color = mix(mix(REST, DEEP, clamp(lift * 1.3 + wave * .9, 0., 1.)), CREST, clamp(crest + wave * (.16 + .4 * lift), 0., 1.));
  // Around a finished picture the field stays awake, so that its light runs out into the dots.
  for (int i = 0; i < 4; i++) if (halos[i].y > 0.) {
    vec3 b = beyond(spot, i);
    float a = glow(b, i) * min(space, mix(calm, 1., smoothstep(halos[i].z, halos[i].z * .4, b.x)));
    radius = max(radius, grid * mix(.075, .43, a));
    color = mix(color, shine(b, a, i), smoothstep(0., .3, a));
  }
  float edge = 0., settled = 0.;
  sharp = 0.;

  if (fine) {
    vec4 shot = zones[mine];
    vec2 uv = (spot - shot.xy) / (shot.zw - shot.xy), from = abs(uv - focus);
    float far = length(vec2(max(from.x - .2, 0.) * 1.6, from.y * 1.5)) + .06 * sin(spot.x / grid * .21 + float(mine) * 2.3);
    float grow = clamp(grown * 1.95 - far * .7, 0., 1.);
    vec2 l = (spot - lens.xy) / lens.z;
    grow = min(grow, mix(1., .57, lens.w * exp(-pow(dot(l, l), 1.5) * 1.25)));
    vec3 b = beyond(spot, mine);
    float own = clamp(1. - b.x / halos[mine].z, 0., 1.);
    own *= mix(open, 1., smoothstep(.5, .9, own));
    float q = grow * own;

    vec3 hers = textureLod(picture, uv, lod).rgb;
    if (plain) hers = mix(water, hers, smoothstep(.1, .4, grown));
    vec3 over = hers - water;
    float lit = smoothstep(.08, .28, max(over.r, max(over.g, over.b)));   // what is brighter than the ground: the lettering
    float tone = max(dot(hers, vec3(.3, .59, .11)), lit);
    float wake = smoothstep(0., .42, q), tint = smoothstep(.46, .76, q), tile = smoothstep(.64, 1., q);
    sharp = smoothstep(.66, .92, q);

    bool shared = cell % finer == ivec2(0);
    float field = shared ? radius * (1. - (plain ? smoothstep(.62, .85, q) : smoothstep(.04, .4, q))) : 0.;   // the field gives way to the picture
    float forming = mix(max(field, pitch * (.14 + .36 * tone) * wake), pitch * .9, tile);
    // At the border of the finished picture only the big dots of the field are left. They grow until they touch and close.
    if (own < 1. || shared) settled = smoothstep(.7, 1., grow);
    radius = mix(forming, shared ? mix(radius, grid * .75, smoothstep(.05, 1., own)) : 0., settled);
    vec3 sign = mix(DEEP, CREST, .3 * smoothstep(.25, .8, tone) + .7 * lit);
    // Dots that touch take the color of the place and not of their middle, so that no dot shows on top of another.
    vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.;
    vec3 near = beyond(spot + corner * (radius + 1.) * smoothstep(0., .3, own), mine);
    float inner = clamp(1. - near.x / halos[mine].z, 0., 1.);
    vec3 there = shine(near, max(glow(near, mine), smoothstep(0., .5, inner)), mine);
    color = mix(mix(mix(color, sign, plain ? 0. : wake), hers, tint), there, settled);
    sharp = mix(sharp, smoothstep(.25, .85, inner), settled);
    push *= 1. - max(smoothstep(.3, .58, q), settled);
    radius *= mix(1., mix(space, 1., smoothstep(.35, .75, own)), settled);   // smaller next to text, and not darker
    clear = mix(clear, 1., max(max(wake, settled), shared ? 0. : 1.));
    if (q > .64 && settled == 0.) edge = pitch * .5;
    if (big != shared) radius = 0.;
  }
  // Each dot is drawn once: with the picture it stands in, or with the field.
  bool inside = false;
  for (int i = 0; i < 4; i++) if (zones[i].z > zones[i].x && all(greaterThan(spot, zones[i].xy - room)) && all(lessThan(spot, zones[i].zw + room)) && (!fine || i == mine)) inside = true;
  if (inside != fine) clear = 0.;

  paint = vec4(color, clear);
  if (edge == 0.) edge = radius + 1.;
  at = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.) * edge;
  vec2 where = (spot + push + at) / size * 2. - 1.;
  gl_Position = radius * clear == 0. ? vec4(2, 2, 2, 1) : vec4(where.x, -where.y, 0, 1);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 size;
uniform bool fine;
uniform vec4 shot;
uniform sampler2D picture;
in vec2 at;
flat in float radius;
in float sharp;
in vec4 paint;
out vec4 result;
void main() {
  float cover = paint.a * clamp(radius - length(at) + .5, 0., 1.);
  vec3 color = paint.rgb;
  if (fine) {
    vec2 here = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
    color = mix(color, texture(picture, (here - shot.xy) / (shot.zw - shot.xy)).rgb, sharp);
  }
  result = vec4(color, cover);
}`;

const GROUND = [8 / 255, 12 / 255, 15 / 255, 1];
const UNIFORMS = ['size', 'origin', 'grid', 'unit', 'columns', 'power', 'bodies', 'ripples', 'quiet', 'quiets', 'zones', 'halos', 'lines', 'sunk', 'room', 'fine', 'mine', 'big', 'shot', 'water', 'finer', 'plain', 'focus', 'grown', 'lod', 'lens'];

/** Compiles the drawing. Throws if WebGL2 is missing. All places are in pixels of the canvas. */
function createDots(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'low-power' });
  if (!gl) throw new Error('no WebGL2');
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || 'link failed');
  gl.useProgram(program);
  gl.bindVertexArray(gl.createVertexArray());
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(...GROUND);
  const u = Object.fromEntries(UNIFORMS.map((name) => [name, gl.getUniformLocation(program, name)]));
  let grid = 20, first = 0;
  return {
    layout(width, height, unit, step) {
      canvas.width = width;
      canvas.height = height;
      grid = step;
      first = -Math.floor(step / 2);
      gl.viewport(0, 0, width, height);
      gl.uniform2f(u.size, width, height);
      gl.uniform1f(u.grid, step);
      gl.uniform1f(u.unit, unit);
    },
    texture(image) {
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return texture;
    },
    forget(texture) { gl.deleteTexture(texture); },
    draw({ power, bodies, ripples, quiet, shots, room }) {
      const { width, height } = canvas;
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform1f(u.power, power);
      gl.uniform3fv(u.bodies, bodies);
      gl.uniform4fv(u.ripples, ripples);
      if (quiet.length) gl.uniform4fv(u.quiet, quiet.flat());
      gl.uniform1i(u.quiets, quiet.length);
      gl.uniform1f(u.room, room);
      gl.uniform4fv(u.zones, [0, 1, 2, 3].flatMap((i) => shots[i]?.box ?? [0, 0, 0, 0]));
      gl.uniform4fv(u.halos, [0, 1, 2, 3].flatMap((i) => shots[i]?.halo ?? [1, 0, 0, 0]));
      gl.uniform4fv(u.lines, [0, 1, 2, 3].flatMap((i) => shots[i]?.lines ?? [0, 0, 0, 0]));
      gl.uniform4fv(u.sunk, [0, 1, 2, 3].map((i) => shots[i]?.sunk ?? 1));
      gl.uniform1i(u.big, 0);
      const columns = Math.ceil(width / grid) + 3;
      gl.uniform1i(u.fine, 0);
      gl.uniform1i(u.columns, columns);
      gl.uniform2f(u.origin, first, first);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, columns * (Math.ceil(height / grid) + 3));
      gl.uniform1i(u.fine, 1);
      shots.forEach(({ box, water, finer, plain, focus, texture, texels, grown, lens }, i) => {
        // Starts on a dot of the plain grid. Rows off the canvas are left out.
        const even = (v) => Math.floor((v - first) / grid) * grid + first, pitch = grid / finer;
        const x = even(Math.max(box[0] - room, 0)), y = even(Math.max(box[1] - room, 0));
        const across = Math.ceil((Math.min(box[2] + room, width) - x) / grid) + 1, down = Math.ceil((Math.min(box[3] + room, height) - y) / grid) + 1;
        if (down < 2) return;
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.uniform1i(u.mine, i);
        gl.uniform4fv(u.shot, box);
        gl.uniform3fv(u.water, water);
        gl.uniform1i(u.finer, finer);
        gl.uniform1i(u.plain, plain);
        gl.uniform2fv(u.focus, focus);
        gl.uniform1f(u.grown, grown);
        gl.uniform1f(u.lod, Math.max(0, Math.log2((pitch * texels) / (box[2] - box[0]))));
        gl.uniform4fv(u.lens, lens);
        gl.uniform2f(u.origin, x, y);
        for (const [big, more] of [[0, finer], [1, 1]]) {
          gl.uniform1i(u.big, big);
          gl.uniform1i(u.columns, across * more);
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, across * down * more * more);
        }
      });
    },
  };
}

// The body: one large part and three smaller ones that trail behind it.
// Place beside the large part, size, and how quickly it follows. All in parts of the large radius.
const PARTS = [
  { x: 0, y: 0, size: 1, pull: 2.3 },
  { x: -1.05, y: 0.34, size: 0.62, pull: 1.8 },
  { x: 0.86, y: 0.62, size: 0.6, pull: 1.6 },
  { x: -1.72, y: 0.6, size: 0.34, pull: 1.35 },
];
const RIPPLE = 2.6;               // seconds
const AWAKE = 5;                  // seconds the drift goes on after the last input
const REST = 1400;               // milliseconds after which a still pointer lets a picture go
// Where a picture starts to form, and its upper and lower line when it is as wide as the screen. The style sheet has the same shapes.
// On the first screen a tall one is a swell close under the title. While it forms, its line sinks and leaves room for the way out.
const WIDE = { focus: [0.5, 0.255], band: [-0.86, -0.19, 0.95, -0.15] };
const TALL = { focus: [0.5, 0.35], band: [-0.82, -0.09, 0.83, -0.09], swell: [-0.785, -0.055] };
const SEED = 0.2;                 // how far a picture is before the visitor comes to it
const root = document.documentElement;
const box = document.querySelector('.field');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (v) => { const t = clamp(v); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

/** Without the live field: the crisp pictures, and a still of the dots on the first screen. Returns that one's image. */
function showStill() {
  root.classList.remove('live');
  if (box.querySelector('picture') || 'still' in box.dataset) return null;
  const still = document.createElement('template');
  still.innerHTML = '<picture><source media="(max-width: 45rem), (max-aspect-ratio: 1/1)" srcset="/assets/img/dots-narrow.webp"><img src="/assets/img/dots.webp" alt=""></picture>';
  box.prepend(still.content);
  return box.querySelector('picture img');
}

/** Starts the live field. Returns a function that removes it. */
function start() {
  const canvas = document.createElement('canvas');
  let dots;
  try { dots = createDots(canvas); } catch { showStill(); return () => {}; }
  box.append(canvas);
  root.classList.add('live');

  const parts = PARTS.map((p) => ({ ...p, px: 0, py: 0, vx: 0, vy: 0 }));
  const lens = { px: 0, py: 0, vx: 0, vy: 0, power: 0, shot: null };
  const ripples = [];
  const shots = [...document.querySelectorAll('.shot')].map((el, i) => {
    const edge = getComputedStyle(el).getPropertyValue('--edge').trim();
    const water = [1, 3, 5].map((at) => parseInt(edge.slice(at, at + 2), 16) || 0);
    return { el, img: el.querySelector('img'), lean: i % 2 ? -1 : 1, water: water.map((v) => v / 255), grown: calm.matches ? 1 : SEED, formed: calm.matches, x: 0, y: 0, w: 0, h: 0 };
  });
  const bare = 'still' in box.dataset;   // a page with the plain dots only
  let width = 0, view = 0, tall = 0, unit = 1, reach = 1, step = 20, coarse = 1, slow = 0;
  let quiet = [], top = 0, anchors = [];
  let hand = null, phase = 0, awake = 0, tick = 0, last = 0, placed = false, scrolled = 0;

  /** Which stop on the page the body is at, or between which two. */
  function station() {
    const y = scrollY + view / 2;
    let i = anchors.findIndex((a) => a.y > y);
    if (i < 0) i = anchors.length;
    const a = anchors[Math.max(0, i - 1)], b = anchors[Math.min(anchors.length - 1, i)];
    const t = a === b ? 0 : smooth((y - a.y) / (b.y - a.y));
    const strength = (s) => (s.shot ? 1 - smooth((s.shot.grown - SEED) / (0.75 - SEED)) : s.power);
    return { x: mix(a.bx, b.bx, t), y: mix(a.by, b.by, t), power: bare ? 0 : mix(strength(a), strength(b), t) };
  }
  /** Where a part wants to be, in CSS pixels of the page. */
  function goal(p, i, at) {
    let { x, y } = at;
    if (hand && !lens.shot && scrollY < view * 0.5) {
      // It leans towards the hand but stays in view and above the name.
      x += (Math.max(hand.x, reach * 1.15) - x) * 0.86;
      y += (Math.min(hand.y + scrollY, view * 0.38) - y) * 0.86;
    }
    x += reach * (0.17 * Math.sin(phase * 0.55) + 0.05 * Math.sin(phase * 0.9 + i * 1.7) - 0.05 * Math.sin(i * 1.7));
    y += reach * (0.1 * Math.sin(phase * 0.8) + 0.05 * Math.sin(phase * 0.7 + i * 2.1) - 0.05 * Math.sin(i * 2.1));
    return [x + p.x * reach, y + p.y * reach];
  }
  /** The canvas is taller than the screen and part of the page, so it scrolls with it. It moves on in whole steps of the grid. */
  function carry() {
    const spare = (tall - view) / 2, whole = step / unit;
    const wanted = clamp(scrollY - spare, 0, Math.max(0, box.offsetHeight - tall));
    if (Math.abs(wanted - top) > spare * 0.4 || (wanted === 0 && top)) {
      top = Math.floor(wanted / whole) * whole;
      canvas.style.transform = `translateY(${top}px)`;
    }
  }
  function draw() {
    carry();
    const X = (v) => v * unit, Y = (v) => (v - top) * unit;
    const onCanvas = (y, h) => y + h > top - 200 && y < top + tall + 200;
    dots.draw({
      room: X(Math.max(0, ...shots.map((s) => s.open)) * 1.5 + 20),
      power: station().power,
      bodies: parts.flatMap((p) => [X(p.px), Y(p.py), p.size * reach * unit]),
      ripples: [0, 1, 2].flatMap((i) => {
        const r = ripples[i];
        if (!r) return [0, 0, 0, 0];
        const t = r.age / RIPPLE;
        return [X(r.x), Y(r.y), (1 - (1 - t) ** 2) * reach * 2.1 * unit, Math.min(1, t * 12) * (1 - t) ** 1.6];
      }),
      quiet: quiet.filter((q) => onCanvas(q.y, q.h)).slice(0, 12).map((q) => [X(q.x + q.w / 2), Y(q.y + q.h / 2), X(q.w / 2), X(q.h / 2) * (q.name ? -1 : 1)]),
      shots: shots.filter((s) => s.texture && onCanvas(s.y, s.h)).slice(0, 4).map((s) => {
        const sunk = s.wide ? 1 : smooth((s.grown - SEED) / (1 - SEED)), between = (a, b) => mix(a, b, sunk);
        return {
          box: [X(s.x), Y(s.y), X(s.x + s.w), Y(s.y + s.h)], halo: [s.lean, s.wide ? smooth((s.grown - 0.35) / 0.65) : 1, X(between(56, s.open)), X(between(84, s.shine))],
          lines: s.lines?.map((v, i) => between(s.swell?.[i] ?? v, v)), sunk,
          texture: s.texture, texels: s.texels, grown: s.wide ? s.grown : (s.grown - SEED) / (1 - SEED), focus: s.focus, water: s.water, finer: 4, plain: !s.wide,
          lens: [X(lens.px), Y(lens.py), reach * 0.62 * unit, lens.shot === s ? lens.power : 0],
        };
      }),
    });
  }
  function measure() {
    const area = box.getBoundingClientRect(), ratio = Math.min(devicePixelRatio || 1, 3);
    width = area.width;
    view = innerHeight;
    unit = ratio / coarse;
    const narrow = width < 720;
    step = 2 * Math.round((narrow ? 7 : 10) * unit);
    reach = narrow ? Math.min(width * 0.36, 210) : Math.min(width * 0.225, view * 0.38);
    tall = Math.min(area.height, view * 1.5);
    const w = Math.ceil(width * unit), h = Math.ceil(tall * unit);
    canvas.style.width = `${w / unit}px`;
    canvas.style.height = `${h / unit}px`;
    const place = (el) => { const r = el.getBoundingClientRect(); return { x: r.left - area.left, y: r.top - area.top, w: r.width, h: r.height }; };
    quiet = [...document.querySelectorAll('[data-quiet]')].map((el) => ({ ...place(el), name: el.matches('.name') }));
    for (const s of shots) {
      Object.assign(s, place(s.el));
      const wide = s.w > s.h, at = wide ? WIDE : TALL;
      Object.assign(s, { wide, focus: at.focus, lines: narrow || !wide ? at.band : null, open: Math.max(s.w * 0.085, narrow ? 60 : 84), shine: Math.max(s.w * 0.15, narrow ? 100 : 110) });
      // Before it forms, a tall picture reaches up to its title, over the room that is kept for the way out.
      if (!wide) s.swell = [at.swell[0] - parseFloat(getComputedStyle(s.el.parentElement.querySelector('h1, h2')).marginBottom) / (s.h / 2), at.swell[1]];
    }
    anchors = [
      { y: view / 2, bx: width * (narrow ? 0.6 : 0.66), by: view * (narrow ? 0.3 : 0.29), power: 1 },
      ...(calm.matches ? [] : shots).map((s) => ({ y: Math.max(view / 2 + 1, s.y + s.h / 2), bx: s.x + s.w * 0.6, by: s.y + s.h * 0.3, shot: s })),
    ];
    if (anchors.length > 1) anchors.push({ y: area.height - view / 2, bx: width * 0.72, by: area.height - reach * 0.5, power: 0.55 });
    dots.layout(w, h, unit, step);
    top = -1e6;
    if (!placed) { const at = station(); parts.forEach((p, i) => { [p.px, p.py] = goal(p, i, at); }); placed = true; }
    draw();
    wake();
  }
  /** Reads a picture before it is needed, and frees it when it is far away. */
  async function load(s, near) {
    if (!near) {
      if (s.texture) dots.forget(s.texture);
      s.texture = s.source = null;
      return;
    }
    s.img.loading = 'eager';
    try {
      await s.img.decode();
      const source = s.img.currentSrc;
      if (source === s.source || end.signal.aborted) return;
      s.source = source;
      const bitmap = await createImageBitmap(s.img);
      if (end.signal.aborted || s.source !== source) return;
      if (s.texture) dots.forget(s.texture);
      s.texture = dots.texture(bitmap);
      s.texels = bitmap.width;
      wake();
    } catch {
      s.formed = true;            // no picture to draw dots from: leave it to the browser
      s.grown = 1;
      s.el.classList.add('whole');
    }
  }
  /** A picture forms while it comes into view. Half in view, or when the page rests, it finishes by itself. */
  function grow(s, dt, now) {
    if (!s.texture) return false;
    const part = (from) => (Math.min(from + view, s.y + s.h) - Math.max(from, s.y)) / Math.min(view, s.h);
    const seen = part(scrollY), first = part(0);
    const before = first > 0.05 && first < 0.45 ? first : 0.05;   // the edge of the first one shows before any scrolling
    if (s.formed && (s.y > scrollY + view * 0.97 || (before === first && seen < before + 0.02))) s.formed = false;
    if (s.y + s.h < scrollY + view * 0.5 || seen > Math.max(0.55, before + 0.2) || (seen > Math.max(0.3, before + 0.08) && now - scrolled > 180)) s.formed = true;
    const target = s.formed ? 1 : SEED + 0.42 * smooth((seen - before) / 0.45);
    const most = dt * (target > s.grown ? 0.85 : 1.6);
    s.grown += clamp((target - s.grown) * (1 - Math.exp(-dt * 7)), -most, most);
    if (Math.abs(target - s.grown) < 0.004) s.grown = target;
    return s.grown !== target;
  }
  /** Pulls a point towards a place like a weight on a spring. Tells if it still moves. */
  function pull(p, x, y, strength, dt) {
    const drag = 1.64 * strength;
    const ax = (x - p.px) * strength * strength - p.vx * drag, ay = (y - p.py) * strength * strength - p.vy * drag;
    p.vx += ax * dt; p.vy += ay * dt;
    p.px += p.vx * dt; p.py += p.vy * dt;
    return Math.hypot(p.vx, p.vy) > 0.6 || Math.hypot(ax, ay) > 1.5;
  }
  function wake() {
    if (!tick && !document.hidden && !end.signal.aborted) { last = 0; tick = requestAnimationFrame(move); }
  }
  function move(now) {
    tick = 0;
    if (document.hidden) return;
    if (calm.matches) { draw(); return; }
    const gap = last ? (now - last) / 1000 : 1 / 60, dt = Math.min(0.04, gap);
    last = now;
    // Seconds of slow frames, below about 22 in a second. Quick ones count against them.
    slow = Math.max(0, slow + (gap > 0.045 ? Math.min(gap, 0.4) : -2 * gap));
    // First a device that cannot keep up gets whole-number coarser pixels, once, so the dots stay even.
    if (slow > 0.6 && unit > 1 && coarse === 1) { coarse = 2; last = 0; measure(); return; }
    // If that does not help either, the still and the plain pictures are better than a jerky page.
    if (slow > 1.5) { leave(); return; }

    let moving = now - scrolled < 250;
    for (const s of shots) if (grow(s, dt, now)) moving = true;

    const at = station();
    if (at.power > 0) {
      awake = Math.min(AWAKE, awake + dt);
      phase += dt * Math.min(1, (AWAKE - awake) / 2.5);
      if (awake < AWAKE) moving = true;
    }
    parts.forEach((p, i) => {
      const [x, y] = goal(p, i, at);
      // After a jump over several screens it does not cross the whole page.
      if (Math.abs(y - p.py) > view * 1.2) { p.py = y - Math.sign(y - p.py) * view * 0.6; p.vy = 0; }
      if (at.power <= 0) { p.px = x; p.py = y; p.vx = p.vy = 0; } else if (pull(p, x, y, p.pull, dt)) moving = true;
    });

    // The pointer turns the dots near it back while it moves over a finished picture. When it rests, the picture is whole again.
    const under = hand && now - hand.at < REST && shots.find((s) => s.grown === 1 && hand.x > s.x && hand.x < s.x + s.w && hand.y + scrollY > s.y && hand.y + scrollY < s.y + s.h);
    if (under) {
      moving = true;
      if (lens.shot !== under) Object.assign(lens, { shot: under, px: hand.x, py: hand.y + scrollY, vx: 0, vy: 0, power: 0 });
      if (pull(lens, hand.x, hand.y + scrollY, 3.4, dt)) moving = true;
    }
    const power = under && under === lens.shot ? 1 : 0;
    lens.power += (power - lens.power) * (1 - Math.exp(-dt * 3.2));
    if (Math.abs(power - lens.power) < 0.006) lens.power = power; else moving = true;
    if (!lens.power && !under) lens.shot = null;

    for (const r of ripples) r.age += dt;
    while (ripples[0]?.age >= RIPPLE) ripples.shift();
    draw();
    for (const s of shots) {
      const whole = s.grown === 1 && !(lens.shot === s && lens.power);
      if (s.texture) s.el.classList.toggle('whole', whole);
    }
    if (moving || ripples.length) tick = requestAnimationFrame(move);
  }

  const end = new AbortController();
  const on = (target, type, run) => target.addEventListener(type, run, { signal: end.signal, passive: true });
  const stir = () => { awake = Math.min(awake, 1); wake(); };
  const follow = (e) => { hand = { x: e.clientX, y: e.clientY, at: performance.now() }; stir(); };
  const release = () => { hand = null; stir(); };
  on(window, 'pointermove', (e) => { if (e.pointerType !== 'touch') follow(e); });
  on(root, 'pointerleave', release);
  // Touch events keep coming while the page scrolls, so scrolling stays native. A finger does not disturb the pictures.
  for (const type of ['touchstart', 'touchmove']) on(window, type, (e) => { if (scrollY < view * 0.3 && !e.target.closest?.('.shot')) follow(e.touches[0]); });
  for (const type of ['touchend', 'touchcancel']) on(window, type, release);
  on(window, 'scroll', () => { scrolled = performance.now(); wake(); });
  on(window, 'click', (e) => {
    if (calm.matches || e.target.closest('a') || !e.detail) return;
    if (ripples.length === 3) ripples.shift();
    ripples.push({ x: e.clientX, y: e.clientY + scrollY, age: 0 });
    wake();
  });
  on(document, 'visibilitychange', wake);
  on(canvas, 'webglcontextlost', () => { stop(); showStill(); });
  const near = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) load(shots.find((s) => s.el === target), isIntersecting);
  }, { rootMargin: '120% 0px' });
  for (const s of shots) {
    near.observe(s.el);
    if (calm.matches) s.el.classList.add('whole');
    on(s.img, 'load', () => { if (s.source && s.img.currentSrc !== s.source) load(s, true); });
  }
  const resize = new ResizeObserver(measure);
  resize.observe(box);
  document.fonts?.ready.then(() => { if (!end.signal.aborted) measure(); });

  /** Ends the live dots. */
  function stop() {
    end.abort();
    cancelAnimationFrame(tick);
    near.disconnect();
    resize.disconnect();
    canvas.remove();
    for (const s of shots) s.el.classList.remove('whole');
  }
  /** Ends them without a jump: the last frame stays until the still is there, and then fades into it. */
  async function leave() {
    stop();
    box.append(canvas);
    await showStill()?.decode().catch(() => {});
    canvas.classList.add('leaving');
    setTimeout(() => canvas.remove(), 700);
  }
  return stop;
}

let stop = start();
calm.addEventListener('change', () => { stop(); stop = start(); });
