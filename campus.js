/* The campus map: finds walking routes and draws the campus in 3D with plain WebGL.
   index.html loads this and campus-data.js the first time the map is opened.
   Nothing here reads or saves planner data. */
window.Campus = (() => {
  const D = window.CAMPUS_DATA, N = D.nodes.length / 2;
  const points = (flat, from = 0) => { const out = []; for (let i = from; i < flat.length; i += 2) out.push([flat[i] / 2, flat[i + 1] / 2]); return out; };
  const area = (r) => r.reduce((s, [x, y], i) => { const [a, b] = r[(i + 1) % r.length]; return s + x * b - a * y; }, 0) / 2;
  const ccw = (r) => (area(r) < 0 ? [...r].reverse() : r);
  const nodes = points(D.nodes);
  const places = D.places.map((p) => {
    const shapes = p.shapes.map((s) => ccw(points(s))), big = [...shapes].sort((a, b) => area(b) - area(a))[0], xs = big.map((q) => q[0]), ys = big.map((q) => q[1]);
    return { ...p, shapes, at: [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2] };
  });
  const byId = Object.fromEntries(places.map((p) => [p.id, p]));

  /* ---------- Which building a room is in ---------- */
  const plain = (s) => s.toUpperCase().replace(/\(.*?\)/g, ' ').replace(/&/g, ' AND ').replace(/[^A-Z0-9]+/g, ' ').trim();
  const keys = places.flatMap((p) => [p.name, ...(p.aka || [])].map((k) => ({ p, key: plain(k) })));
  const rooms = places.filter((p) => p.kind === 'class').map((p) => ({ p, word: plain(p.name).split(' ')[0] }));
  /* "RHODES 544" or "Zimmer Hall 400": the longest full name found, then a building's first word,
     then a shortened code like BRAUNSTN that starts the same as only one building. */
  function guess(room) {
    const text = plain(room || ''), word = text.split(' ').find((w) => /^[A-Z]{3,}$/.test(w));
    if (!word) return null;
    const full = keys.filter(({ key }) => ` ${text} `.includes(` ${key} `)).sort((a, b) => b.key.length - a.key.length)[0];
    if (full) return full.p.id;
    const first = rooms.filter((r) => /^[A-Z]{4,}$/.test(r.word) && text.split(' ').includes(r.word));
    if (first.length === 1) return first[0].p.id;
    const start = rooms.filter((r) => word.length >= 5 && r.word.slice(0, 5) === word.slice(0, 5));
    return start.length === 1 ? start[0].p.id : null;
  }

  /* ---------- Walking routes ---------- */
  const PACE = { slow: 1.25, normal: 1, fast: 0.85 };
  const links = Array.from({ length: N }, () => []);
  D.paths.forEach((p, i) => { links[p[0]].push([p[1], i]); links[p[1]].push([p[0], i]); });
  const known = new Map();
  function from(id, noStairs) {
    const name = id + (noStairs ? '*' : '');
    if (known.has(name)) return known.get(name);
    const time = new Float64Array(N).fill(Infinity), via = new Int32Array(N).fill(-1), open = new Set(), way = byId[id].way;
    for (let i = 0; i < way.length; i += 2) { time[way[i]] = way[i + 1]; open.add(way[i]); }
    while (open.size) {
      let n = -1; for (const k of open) if (n < 0 || time[k] < time[n]) n = k;
      open.delete(n);
      for (const [m, i] of links[n]) {
        const p = D.paths[i], t = time[n] + p[2] / 10;
        if (!(noStairs && p[4] === 1) && t < time[m] - 1e-9) { time[m] = t; via[m] = i; open.add(m); }
      }
    }
    known.set(name, { time, via });
    return known.get(name);
  }
  /* Door to door: seconds, meters, flights of stairs, and the line to draw. */
  function route(a, b, { noStairs = false, pace = 'normal' } = {}) {
    if (!byId[a] || !byId[b] || a === b) return null;
    const { time, via } = from(a, noStairs), way = byId[b].way;
    let best = Infinity, n = -1;
    for (let i = 0; i < way.length; i += 2) if (time[way[i]] + way[i + 1] < best) { best = time[way[i]] + way[i + 1]; n = way[i]; }
    if (n < 0) return null;
    const line = [nodes[n]]; let meters = 0, stairs = 0;
    while (via[n] >= 0) {
      const p = D.paths[via[n]], back = p[0] === n, mid = points(p, 5);
      line.push(...(back ? mid : mid.reverse())); n = back ? p[1] : p[0]; line.push(nodes[n]);
      meters += p[3]; stairs += p[4] === 1 ? 1 : 0;
    }
    return { secs: best * (PACE[pace] || 1), meters, stairs, line: line.reverse() };
  }

  /* ---------- Geometry ---------- */
  function triangles(ring) {
    const v = ring.map((_, i) => i), out = [];
    const turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]), eq = (p, q) => p[0] === q[0] && p[1] === q[1];
    while (v.length > 2) {
      const n = v.length; let cut = -1, some = -1, flat = false;
      for (let i = 0; i < n; i++) {
        const a = ring[v[(i + n - 1) % n]], b = ring[v[i]], c = ring[v[(i + 1) % n]], k = turn(a, b, c);
        if (Math.abs(k) < 1e-9) { cut = i; flat = true; break; }
        if (k < 0) continue;
        if (some < 0) some = i;
        if (!v.some((j) => { const p = ring[j]; return !eq(p, a) && !eq(p, b) && !eq(p, c) && turn(a, b, p) >= 0 && turn(b, c, p) >= 0 && turn(c, a, p) >= 0; })) { cut = i; break; }
      }
      if (cut < 0) cut = Math.max(0, some);
      if (!flat) out.push(ring[v[(cut + n - 1) % n]], ring[v[cut]], ring[v[(cut + 1) % n]]);
      v.splice(cut, 1);
    }
    return out;
  }
  /* The sideways direction at each point of a line, so a ribbon keeps its width around corners. */
  function sides(line) {
    const dir = line.slice(1).map((p, i) => { const x = p[0] - line[i][0], y = p[1] - line[i][1], l = Math.hypot(x, y) || 1; return [-y / l, x / l]; });
    return line.map((_, i) => {
      const a = dir[Math.max(0, i - 1)], b = dir[Math.min(dir.length - 1, i)], x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y) || 1, k = Math.min(1.6, 1 / Math.max(0.1, (x * a[0] + y * a[1]) / l));
      return [(x / l) * k, (y / l) * k];
    });
  }
  const inside = (x, y, r) => { let c = false; for (let i = 0, k = r.length - 1; i < r.length; k = i++) { const [a, b] = r[i], [p, q] = r[k]; if (b > y !== q > y && x < ((p - a) * (y - b)) / (q - b) + a) c = !c; } return c; };

  const SOLID = [`attribute vec3 p; attribute vec3 n; attribute vec4 c; uniform mat4 m; uniform vec3 eye; uniform vec2 fog; uniform vec3 dim; varying vec4 col; varying float f;
    void main() { gl_Position = m * vec4(p, 1.0); float l = 0.52 + 0.4 * max(0.0, dot(n, vec3(-0.42, -0.5, 0.757))) + 0.18 * n.z; col = vec4(c.rgb * mix(dim, vec3(1.0), min(l, 1.0)), c.a); f = clamp((distance(p, eye) - fog.x) / (fog.y - fog.x), 0.0, 1.0); }`,
  `precision mediump float; varying vec4 col; varying float f; uniform vec3 back; void main() { gl_FragColor = vec4(mix(col.rgb, back, f), col.a); }`];
  const ROUTE = [`attribute vec2 p; attribute vec2 s; attribute vec2 d; uniform mat4 m; uniform float w; varying vec2 at; void main() { gl_Position = m * vec4(p + s * w, 1.2, 1.0); at = d; }`,
    `precision highp float; varying vec2 at; uniform vec4 col; uniform vec3 lit; uniform float t; uniform float gap;
    void main() { float k = fract((at.x + abs(at.y) * gap * 0.12) / gap - t); float on = smoothstep(0.0, 0.08, k) * (1.0 - smoothstep(0.26, 0.34, k)); gl_FragColor = vec4(mix(col.rgb, lit, on * 0.6), col.a); }`];

  /* ---------- The picture ---------- */
  const FOV = 0.72;
  function scene({ box, canvas, labels, calm, onPick }) {
    const options = { antialias: true, alpha: false, powerPreference: 'low-power' };
    const gl = canvas.getContext('webgl', options);
    if (!gl) return null;
    let solid, ribbon, layers, routes = [], stops = new Map(), routeBuffers = [], colors = {}, running = false, seen = true, frame = 0, drawnAt = 0, dirty = true, flight = null, size = [1, 1], lost = false;
    const home = () => ({ x: -20, y: -110, dist: 1500, yaw: -0.35, pitch: 0.85 }), cam = home();

    function program([vs, fs]) {
      const pr = gl.createProgram();
      for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
        const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
        gl.attachShader(pr, s);
      }
      gl.linkProgram(pr);
      const at = {}, un = {};
      for (let i = 0; i < gl.getProgramParameter(pr, gl.ACTIVE_ATTRIBUTES); i++) { const a = gl.getActiveAttrib(pr, i).name; at[a] = gl.getAttribLocation(pr, a); }
      for (let i = 0; i < gl.getProgramParameter(pr, gl.ACTIVE_UNIFORMS); i++) { const u = gl.getActiveUniform(pr, i).name; un[u] = gl.getUniformLocation(pr, u); }
      return { pr, at, un };
    }
    const css = (name) => { const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim(), h = /^#[\da-f]{6}$/i.test(v) ? v : '#808080'; return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255); };
    const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);

    /* Each layer is position, normal and color for every corner. */
    function layer(mode) {
      const v = [], c = [];
      return { mode, add(x, y, z, nx, ny, nz, col, a = 1) { v.push(x, y, z, nx, ny, nz); c.push(col[0] * 255, col[1] * 255, col[2] * 255, a * 255); },
        done() { const vb = gl.createBuffer(), cb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW); gl.bindBuffer(gl.ARRAY_BUFFER, cb); gl.bufferData(gl.ARRAY_BUFFER, new Uint8ClampedArray(c), gl.STATIC_DRAW); return { mode, vb, cb, n: v.length / 6 }; } };
    }
    function build() {
      const dark = document.documentElement.classList.contains('dark'), screen = css('--screen'), hud = css('--hud'), school = css('--school'), bills = css('--bills'), ink = css('--ink'), bezel = css('--bezel'), study = css('--study'), route = css('--shift');
      const base = dark ? mix(screen, [0, 0, 0], 0.25) : css('--well');
      colors = { base, route, dim: dark ? [0, 0, 0] : [0.02, 0.36, 0.52], /* daylight shadows are blue, not grey */ lit: dark ? [1, 1, 1] : mix(route, [1, 1, 1], 0.75) };
      const low = dark ? mix(screen, hud, 0.13) : mix([1, 1, 1], hud, 0.1);
      const tone = { class: dark ? mix(screen, school, 0.34) : mix([1, 1, 1], school, 0.34), garage: dark ? mix(screen, bills, 0.36) : mix([1, 1, 1], bills, 0.36), housing: dark ? mix(screen, study, 0.24) : mix([1, 1, 1], study, 0.24), other: dark ? mix(screen, ink, 0.22) : mix([1, 1, 1], bezel, 0.6) };
      const edge = { class: school, garage: bills, housing: study, other: dark ? mix(screen, ink, 0.6) : mix(bezel, hud, 0.5) };
      const ground = layer(gl.TRIANGLES), walls = layer(gl.TRIANGLES), lines = layer(gl.LINES);
      const R = 4000; for (const [x, y] of [[-R, -R], [R, -R], [R, R], [-R, -R], [R, R], [-R, R]]) ground.add(x, y, 0, 0, 0, 1, mix(base, [0, 0, 0], 0));
      for (const f of D.fields) for (const [x, y] of triangles(ccw(points(f)))) ground.add(x, y, 0, 0, 0, 1, mix(base, study, dark ? 0.16 : 0.18));
      const strip = (line, w, col) => { const s = sides(line); for (let i = 1; i < line.length; i++) { const [a, b, p, q] = [line[i - 1], line[i], s[i - 1], s[i]], k = (pt, sd, e) => ground.add(pt[0] + sd[0] * w * e, pt[1] + sd[1] * w * e, 0, 0, 0, 1, col); k(a, p, 1); k(a, p, -1); k(b, q, 1); k(b, q, 1); k(a, p, -1); k(b, q, -1); } };
      const paved = mix(base, hud, dark ? 0.2 : 0.22);
      for (const f of D.plazas) for (const [x, y] of triangles(ccw(points(f)))) ground.add(x, y, 0, 0, 0, 1, paved);
      for (const p of D.paths) if (p[4] !== 2) strip([nodes[p[0]], ...points(p, 5), nodes[p[1]]], 1.1, paved);
      for (const r of D.roads) strip(points(r, 2), r[0] ? 6.5 : 4, dark ? mix(base, ink, 0.17) : mix([1, 1, 1], bezel, 0.62));
      const solidShape = (ring, h, fill, line, alpha, upright) => {
        for (const [x, y] of triangles(ring)) walls.add(x, y, h, 0, 0, 1, fill);
        ring.forEach((a, i) => {
          const b = ring[(i + 1) % ring.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!l) return;
          const nx = (b[1] - a[1]) / l, ny = (a[0] - b[0]) / l;
          for (const [p, z] of [[a, 0], [b, 0], [b, h], [a, 0], [b, h], [a, h]]) walls.add(p[0], p[1], z, nx, ny, 0, fill);
          lines.add(a[0], a[1], h, 0, 0, 1, line, alpha); lines.add(b[0], b[1], h, 0, 0, 1, line, alpha);
          if (upright) { lines.add(a[0], a[1], 0, 0, 0, 1, line, alpha * 0.6); lines.add(a[0], a[1], h, 0, 0, 1, line, alpha * 0.6); }
        });
      };
      const faint = dark ? mix(screen, hud, 0.3) : mix([1, 1, 1], hud, 0.35);
      for (const b of D.around) solidShape(ccw(points(b, 1)), b[0], low, faint, 0.7, false);
      for (const p of places) { const on = stops.has(p.id), e = edge[p.kind]; for (const s of p.shapes) solidShape(s, p.h, on ? (dark ? mix(screen, e, 0.72) : mix([1, 1, 1], e, 0.72)) : tone[p.kind], on ? (dark ? mix(e, [1, 1, 1], 0.5) : mix(e, [0, 0, 0], 0.3)) : e, on ? 1 : 0.75, on); }
      if (layers) for (const l of Object.values(layers)) { gl.deleteBuffer(l.vb); gl.deleteBuffer(l.cb); }
      layers = { ground: ground.done(), walls: walls.done(), lines: lines.done() };
      dirty = true;
    }
    function buildRoutes() {
      routeBuffers.forEach((r) => gl.deleteBuffer(r.vb));
      routeBuffers = routes.filter((r) => r.line.length > 1).map((r) => {
        const line = r.line.filter((p, i) => !i || Math.hypot(p[0] - r.line[i - 1][0], p[1] - r.line[i - 1][1]) > 0.05), s = sides(line), v = []; let d = 0;
        for (let i = 1; i < line.length; i++) {
          const a = line[i - 1], b = line[i], e = d + Math.hypot(b[0] - a[0], b[1] - a[1]), k = (p, sd, at, side) => v.push(p[0], p[1], sd[0] * side, sd[1] * side, at, side);
          k(a, s[i - 1], d, 1); k(a, s[i - 1], d, -1); k(b, s[i], e, 1); k(b, s[i], e, 1); k(a, s[i - 1], d, -1); k(b, s[i], e, -1); d = e;
        }
        const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
        return { vb, n: v.length / 6, on: r.on };
      });
      dirty = true;
    }
    function start() {
      solid = program(SOLID); ribbon = program(ROUTE); layers = null; routeBuffers = [];
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthFunc(gl.LEQUAL);
      build(); buildRoutes();
    }

    /* ---------- Camera ---------- */
    function axes() {
      const { x, y, dist, yaw, pitch } = cam, cp = Math.cos(pitch), sp = Math.sin(pitch), sy = Math.sin(yaw), cy = Math.cos(yaw);
      return { eye: [x + dist * sy * cp, y - dist * cy * cp, dist * sp], r: [cy, sy, 0], f: [-sy * cp, cy * cp, -sp], u: [-sy * sp, cy * sp, cp] };
    }
    function matrix() {
      const { eye, r, f, u } = axes(), t = 1 / Math.tan(FOV / 2), as = size[0] / size[1], near = Math.max(2, cam.dist / 60), far = cam.dist * 4 + 3000, dot = (a) => a[0] * eye[0] + a[1] * eye[1] + a[2] * eye[2];
      const A = (far + near) / (near - far), B = (2 * far * near) / (near - far), sx = t / as;
      return new Float32Array([r[0] * sx, u[0] * t, -f[0] * A, f[0], r[1] * sx, u[1] * t, -f[1] * A, f[1], r[2] * sx, u[2] * t, -f[2] * A, f[2], -dot(r) * sx, -dot(u) * t, dot(f) * A + B, -dot(f)]);
    }
    function ray(px, py) {
      const { eye, r, f, u } = axes(), k = Math.tan(FOV / 2), a = ((2 * px) / size[0] - 1) * k * (size[0] / size[1]), b = (1 - (2 * py) / size[1]) * k;
      return { eye, d: [0, 1, 2].map((i) => f[i] + r[i] * a + u[i] * b) };
    }
    const onGround = (px, py) => { const { eye, d } = ray(px, py); if (d[2] > -0.02) return null; const t = -eye[2] / d[2]; return [eye[0] + d[0] * t, eye[1] + d[1] * t]; };
    function limit() {
      cam.dist = Math.min(3400, Math.max(110, cam.dist)); cam.pitch = Math.min(1.5, Math.max(0.3, cam.pitch));
      cam.x = Math.min(1150, Math.max(-750, cam.x)); cam.y = Math.min(850, Math.max(-800, cam.y)); dirty = true; wake();
    }
    function fly(to, now) {
      flight = null;
      if (now || calm()) { Object.assign(cam, to); return limit(); }
      const turn = ((((to.yaw ?? cam.yaw) - cam.yaw + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
      flight = { from: { ...cam }, to: { ...cam, ...to, yaw: cam.yaw + turn }, t0: performance.now() }; wake();
    }
    /* Moves so that all these points are in view. */
    function fit(pts, now) {
      if (!pts.length) return fly(home(), now);
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), x = (Math.min(...xs) + Math.max(...xs)) / 2, y = (Math.min(...ys) + Math.max(...ys)) / 2;
      /* Back away until every point is inside the picture, with room at the bottom for the walk's card. */
      const was = { ...cam }, seenAll = () => { const m = matrix(); return pts.every(([a, b]) => { const w = m[3] * a + m[7] * b + m[15], u = (m[0] * a + m[4] * b + m[12]) / w, v = (m[1] * a + m[5] * b + m[13]) / w; return w > 0 && Math.abs(u) < 0.84 && v < 0.82 && v > -0.6; }); };
      Object.assign(cam, { x, y, dist: 420 });
      while (cam.dist < 3400 && !seenAll()) cam.dist *= 1.05;
      const dist = cam.dist; Object.assign(cam, was);
      fly({ x, y, dist }, now);
    }
    function zoom(k, px = size[0] / 2, py = size[1] / 2) {
      flight = null; const a = onGround(px, py); cam.dist *= k; limit(); const b = onGround(px, py);
      if (a && b) { cam.x += a[0] - b[0]; cam.y += a[1] - b[1]; limit(); }
    }
    function pan(dx, dy) {
      flight = null; const k = (2 * cam.dist * Math.tan(FOV / 2)) / size[1], cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), up = (dy * k) / Math.sin(cam.pitch);
      cam.x += -cy * dx * k - sy * up; cam.y += -sy * dx * k + cy * up; limit();
    }
    function turn(yaw, pitch) { flight = null; cam.yaw += yaw; cam.pitch += pitch; limit(); }
    function pick(px, py) {
      const { eye, d } = ray(px, py); let best = null;
      if (d[2] >= -0.001) return null;
      for (const p of places) for (let z = p.h; z >= 0; z -= 2) {
        const t = (z - eye[2]) / d[2]; if (t < 0 || (best && t >= best.t)) continue;
        const x = eye[0] + d[0] * t, y = eye[1] + d[1] * t;
        if (p.shapes.some((s) => inside(x, y, s))) { best = { t, id: p.id }; break; }
      }
      return best && best.id;
    }

    /* ---------- Touch, mouse and keys ---------- */
    const fingers = new Map(); let moved = 0, gesture = null;
    const spot = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const pair = () => { const [a, b] = [...fingers.values()]; return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, l: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, a: Math.atan2(b[1] - a[1], b[0] - a[0]) }; };
    canvas.addEventListener('pointerdown', (e) => {
      if (!fingers.size) moved = 0; else moved = 99;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
      fingers.set(e.pointerId, spot(e)); gesture = fingers.size === 2 ? pair() : null;
    });
    canvas.addEventListener('pointermove', (e) => {
      const was = fingers.get(e.pointerId); if (!was) return;
      const now = spot(e), dx = now[0] - was[0], dy = now[1] - was[1]; fingers.set(e.pointerId, now); moved += Math.abs(dx) + Math.abs(dy);
      if (fingers.size === 2 && gesture) {
        const g = pair(); let a = g.a - gesture.a; if (a > Math.PI) a -= 2 * Math.PI; if (a < -Math.PI) a += 2 * Math.PI;
        zoom(gesture.l / g.l, g.x, g.y); turn(a, (g.y - gesture.y) * 0.005); gesture = g;
      } else if (fingers.size === 1 && moved > 5) { if (e.buttons & 2 || e.shiftKey || e.ctrlKey) turn(-dx * 0.006, dy * 0.005); else pan(dx, dy); }
    });
    const up = (e) => {
      const was = fingers.get(e.pointerId); fingers.delete(e.pointerId); gesture = null;
      if (was && e.type === 'pointerup' && moved <= 5 && e.button === 0) { const id = pick(...was); if (id) onPick(id); }
    };
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaMode ? e.deltaY * 30 : e.deltaY)) * 0.0035), ...spot(e)); }, { passive: false });
    canvas.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const go = { ArrowLeft: () => (e.shiftKey ? turn(-0.15, 0) : pan(50, 0)), ArrowRight: () => (e.shiftKey ? turn(0.15, 0) : pan(-50, 0)), ArrowUp: () => (e.shiftKey ? turn(0, 0.1) : pan(0, 50)), ArrowDown: () => (e.shiftKey ? turn(0, -0.1) : pan(0, -50)), '+': () => zoom(0.8), '=': () => zoom(0.8), '-': () => zoom(1.25) }[e.key];
      if (go) { e.preventDefault(); go(); }
    });

    /* ---------- Labels: your stops always, other buildings where there's room ---------- */
    const order = { class: 1, garage: 2, other: 3, housing: 4 };
    const tags = places.map((p) => { const el = document.createElement('span'); el.className = 'map-tag'; el.textContent = p.name; el.style.visibility = 'hidden'; labels.append(el); return { p, el, shown: false, w: 0, h: 0 }; });
    function label() {
      for (const t of tags) { const s = stops.get(t.p.id), text = s ? `${s}${t.p.name}` : t.p.name; t.stop = stops.has(t.p.id); if (t.el.textContent !== text) t.el.textContent = text; t.el.classList.toggle('stop', t.stop); t.w = 0; }
      dirty = true;
    }
    function placeLabels(m) {
      const taken = [{ l: size[0] - 58, r: size[0], t: 0, b: 210 }]; /* the zoom buttons */
      for (const t of [...tags].sort((a, b) => b.stop - a.stop || order[a.p.kind] - order[b.p.kind])) {
        const [x, y] = t.p.at, z = t.p.h + 2, w = m[3] * x + m[7] * y + m[11] * z + m[15];
        const sx = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w / 2 + 0.5) * size[0], sy = (0.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w / 2) * size[1];
        let show = w > 0 && sx > 0 && sy > 0 && sx < size[0] && sy < size[1] && (t.stop || w < 750);
        if (show) {
          if (!t.w) { t.w = t.el.offsetWidth; t.h = t.el.offsetHeight; }
          const l = Math.max(4, Math.min(size[0] - t.w - 4, sx - t.w / 2)), b = { l, r: l + t.w, t: sy - t.h - 4, b: sy - 4 };
          if (b.t < 2) { b.t = 2; b.b = 2 + t.h; }
          if (t.stop) while (taken.some((o) => o.stop && b.l < o.r && b.r > o.l && b.t < o.b && b.b > o.t) && b.b < size[1]) { b.t += 4; b.b += 4; }
          show = t.stop || !taken.some((o) => b.l < o.r + 4 && b.r > o.l - 4 && b.t < o.b + 2 && b.b > o.t - 2);
          if (show) { taken.push({ ...b, stop: t.stop }); t.el.style.transform = `translate(${Math.round(b.l)}px, ${Math.round(b.t)}px)`; }
        }
        if (show !== t.shown) { t.shown = show; t.el.style.visibility = show ? 'visible' : 'hidden'; }
      }
    }

    /* ---------- Drawing: only when something changed, or while the route is moving ---------- */
    function draw(now) {
      const m = matrix(), { eye } = axes();
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(...colors.base, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(solid.pr); gl.uniformMatrix4fv(solid.un.m, false, m); gl.uniform3fv(solid.un.eye, eye); gl.uniform2f(solid.un.fog, cam.dist + 500, cam.dist * 1.6 + 1900); gl.uniform3fv(solid.un.back, colors.base); gl.uniform3fv(solid.un.dim, colors.dim);
      const part = (l) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, l.vb); gl.enableVertexAttribArray(solid.at.p); gl.vertexAttribPointer(solid.at.p, 3, gl.FLOAT, false, 24, 0); gl.enableVertexAttribArray(solid.at.n); gl.vertexAttribPointer(solid.at.n, 3, gl.FLOAT, false, 24, 12);
        gl.bindBuffer(gl.ARRAY_BUFFER, l.cb); gl.enableVertexAttribArray(solid.at.c); gl.vertexAttribPointer(solid.at.c, 4, gl.UNSIGNED_BYTE, true, 4, 0); gl.drawArrays(l.mode, 0, l.n);
      };
      gl.disable(gl.DEPTH_TEST); part(layers.ground);
      gl.enable(gl.DEPTH_TEST); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1, 1); part(layers.walls); gl.disable(gl.POLYGON_OFFSET_FILL); part(layers.lines);
      for (const l of Object.values(solid.at)) gl.disableVertexAttribArray(l);
      if (routeBuffers.length) {
        gl.useProgram(ribbon.pr); gl.uniformMatrix4fv(ribbon.un.m, false, m); gl.uniform3fv(ribbon.un.lit, colors.lit);
        gl.uniform1f(ribbon.un.gap, Math.max(14, cam.dist * 0.04)); gl.uniform1f(ribbon.un.t, calm() ? 0 : (now / 1400) % 1);
        for (const through of [true, false]) for (const r of [...routeBuffers].sort((a, b) => a.on - b.on)) { /* faint where a building is in front */
          if (through) gl.disable(gl.DEPTH_TEST); else gl.enable(gl.DEPTH_TEST);
          gl.uniform1f(ribbon.un.w, Math.min(9, Math.max(1.6, cam.dist * 0.0052)) * (r.on ? 1 : 0.7)); gl.uniform4f(ribbon.un.col, ...colors.route, (through ? 0.45 : 1) * (r.on ? 1 : 0.4));
          gl.bindBuffer(gl.ARRAY_BUFFER, r.vb);
          [['p', 0], ['s', 8], ['d', 16]].forEach(([k, o]) => { gl.enableVertexAttribArray(ribbon.at[k]); gl.vertexAttribPointer(ribbon.at[k], 2, gl.FLOAT, false, 24, o); });
          gl.drawArrays(gl.TRIANGLES, 0, r.n);
        }
        for (const l of Object.values(ribbon.at)) gl.disableVertexAttribArray(l);
      }
      placeLabels(m);
    }
    function wake() { if (!frame && running && seen && !lost) frame = requestAnimationFrame(tick); }
    function tick(now) {
      frame = 0;
      if (!running || !seen || lost) return;
      if (flight) {
        const k = Math.min(1, Math.max(0, (now - flight.t0) / 900)), e = k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2, { from: a, to: b } = flight;
        for (const key of ['x', 'y', 'dist', 'yaw', 'pitch']) cam[key] = a[key] + (b[key] - a[key]) * e;
        if (k === 1) flight = null;
        dirty = true;
      }
      const moving = routeBuffers.length > 0 && !calm();
      if (dirty || (moving && now - drawnAt > 32)) { dirty = false; drawnAt = now; draw(now); }
      if (flight || dirty || moving) wake();
    }
    function measure() {
      const w = box.clientWidth, h = box.clientHeight, k = Math.min(2, devicePixelRatio || 1);
      if (!w || !h) return;
      size = [w, h]; canvas.width = Math.round(w * k); canvas.height = Math.round(h * k); dirty = true; wake();
    }
    new ResizeObserver(measure).observe(box);
    new IntersectionObserver((e) => { seen = e[e.length - 1].isIntersecting; wake(); }).observe(box);
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { lost = false; start(); wake(); });
    start(); label(); measure();

    return {
      /* stops: Map of place id to the text before its name. routes: [{ line, on }]. */
      show(nextStops, nextRoutes) { stops = nextStops; routes = nextRoutes; if (!lost) { build(); buildRoutes(); } label(); wake(); },
      recolor() { if (!lost) build(); wake(); },
      run(on) { if (on === running) return; running = on; if (on) { measure(); dirty = true; wake(); } },
      fit, zoom, turn: (a) => fly({ yaw: cam.yaw + a }), home: () => fly(home()),
      peek: () => ({ ...cam, size, dirty }), pick, screen(id) { const m = matrix(), [x, y] = byId[id].at, z = byId[id].h, w = m[3] * x + m[7] * y + m[11] * z + m[15]; return [((m[0] * x + m[4] * y + m[8] * z + m[12]) / w / 2 + 0.5) * size[0], (0.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w / 2) * size[1]]; }
    };
  }

  return { places, byId, guess, route, scene, triangles, area, around: D.around };
})();
