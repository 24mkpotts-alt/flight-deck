/* The campus map: finds walking routes and draws the campus in 3D with plain WebGL.
   index.html loads this and campus-data.js the first time the map is opened.
   Nothing here reads or saves planner data. */
window.Campus = (() => {
  const D = window.CAMPUS_DATA, N = D.nodes.length / 2;
  const points = (flat, from = 0) => { const out = []; for (let i = from; i < flat.length; i += 2) out.push([flat[i] / 2, flat[i + 1] / 2]); return out; };
  const area = (r) => r.reduce((s, [x, y], i) => { const [a, b] = r[(i + 1) % r.length]; return s + x * b - a * y; }, 0) / 2;
  const ccw = (r) => (area(r) < 0 ? [...r].reverse() : r);
  const nodes = points(D.nodes);

  /* ---------- The ground ----------
     A grid of heights, drawn 1.6 times as tall as it is so the hills show. Zero is 240 meters above sea level.
     Each square is two flat triangles, and everything on the ground is cut to fit them. */
  const G = D.ground, HILL = 1.6, SEA = 240;
  const level = Float32Array.from({ length: G.w * G.h }, (_, i) => (G.low + parseInt(G.z.slice(2 * i, 2 * i + 2), 36) / 10 - SEA) * HILL);
  const cell = (x, y) => { const u = Math.max(0, Math.min(G.w - 1.001, (x - G.x) / G.step)), v = Math.max(0, Math.min(G.h - 1.001, (y - G.y) / G.step)), i = Math.floor(u), j = Math.floor(v); return { i, j, u: u - i, v: v - j }; };
  const onFace = (i, j, upper, u, v) => { const k = j * G.w + i, b = level[k + 1], c = level[k + G.w]; return upper ? level[k + G.w + 1] + (1 - u) * (c - level[k + G.w + 1]) + (1 - v) * (b - level[k + G.w + 1]) : level[k] + u * (b - level[k]) + v * (c - level[k]); };
  const ground = (x, y) => { const { i, j, u, v } = cell(x, y); return onFace(i, j, u + v > 1, u, v); };
  const slope = (x, y) => { const s = G.step, a = (ground(x - s, y) - ground(x + s, y)) / s, b = (ground(x, y - s) - ground(x, y + s)) / s, l = Math.hypot(a, b, 1); return [a / l, b / l, 1 / l]; };
  /* Cuts flat triangles along the grid, so they lie exactly on the ground. Gives x, y, z for each corner. */
  function drape(tris) {
    const out = [], cut = (poly, side) => { const r = []; poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length], a = side(p), b = side(q); if (a >= 0) r.push(p); if ((a > 0 && b < 0) || (a < 0 && b > 0)) { const k = a / (a - b); r.push([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]); } }); return r; };
    for (let t = 0; t < tris.length; t += 3) {
      const tri = tris.slice(t, t + 3).map(([x, y]) => [(x - G.x) / G.step, (y - G.y) / G.step]), us = tri.map((p) => p[0]), vs = tri.map((p) => p[1]);
      for (let j = Math.max(0, Math.floor(Math.min(...vs))); j <= Math.min(G.h - 2, Math.floor(Math.max(...vs))); j++) for (let i = Math.max(0, Math.floor(Math.min(...us))); i <= Math.min(G.w - 2, Math.floor(Math.max(...us))); i++) for (const upper of [false, true]) {
        let p = cut(tri, upper ? ([u]) => i + 1 - u : ([u]) => u - i);
        if (p.length) p = cut(p, upper ? ([, v]) => j + 1 - v : ([, v]) => v - j);
        if (p.length) p = cut(p, ([u, v]) => (u - i + v - j - 1) * (upper ? 1 : -1));
        for (let k = 2; k < p.length; k++) for (const [u, v] of [p[0], p[k - 1], p[k]]) out.push(G.x + u * G.step, G.y + v * G.step, onFace(i, j, upper, u - i, v - j));
      }
    }
    return out;
  }
  /* More points along a line, so it follows the ground between its corners. */
  const finer = (line, most = 8) => line.flatMap((p, i) => { if (!i) return [p]; const a = line[i - 1], n = Math.ceil(Math.hypot(p[0] - a[0], p[1] - a[1]) / most) || 1; return Array.from({ length: n }, (_, k) => [a[0] + ((p[0] - a[0]) * (k + 1)) / n, a[1] + ((p[1] - a[1]) * (k + 1)) / n]); });
  /* A building's roof is level, and at least 3 meters above the highest ground it touches. */
  const roof = (ring, h) => { const z = finer(ring).map(([x, y]) => ground(x, y)); return Math.max(z.reduce((s, v) => s + v, 0) / z.length + h, Math.max(...z) + 3); };


  /* Every other building in the area, with the height of its roof. */
  const town = D.around.map((b) => { const ring = ccw(points(b, 1)); return { ring, top: roof(ring, b[0]) }; });
  const places = D.places.map((p) => {
    const shapes = p.shapes.map((s) => ccw(points(s))), big = [...shapes].sort((a, b) => area(b) - area(a))[0], xs = big.map((q) => q[0]), ys = big.map((q) => q[1]);
    const under = p.h < 2, at = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2], tops = under ? [ground(...at) + 1] : shapes.map((s) => roof(s, p.h)); /* an underground garage is just a patch of ground */
    return { ...p, shapes, at, under, tops, top: Math.max(...tops) };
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
  const paths = [...D.paths, ...D.streets], P = paths.length, links = [], known = new Map();
  function join() {
    known.clear(); links.length = 0; for (let i = 0; i < nodes.length; i++) links.push([]);
    paths.forEach((p, i) => { links[p[0]].push([p[1], i, p[2] / 10]); links[p[1]].push([p[0], i, p[5] / 10]); }); /* uphill and downhill take different times */
  }
  join();
  /* Your apartment: a spot you choose, joined to the nearest streets. It's a place like any other once it's set.
     Returns false if no street is near enough. */
  const den = { id: 'home', name: 'Apartment', kind: 'home', at: null, shapes: [], tops: [], top: 0, way: [] };
  function setHome(at) {
    if (String(at || '') === String(den.at || '')) return true;
    nodes.length = N; paths.length = P; den.at = null; delete byId.home; join();
    const near = [], level = at ? from(places[0].id, true).time : []; /* only join streets you can reach without stairs */
    if (at && onMap(...at)) for (let i = 0; i < P; i++) {
      const p = paths[i]; if (p[4] || level[p[0]] === Infinity || level[p[1]] === Infinity) continue;
      const line = [nodes[p[0]], ...points(p, 8), nodes[p[1]]]; let best = null, along = 0;
      for (let k = 1; k < line.length; k++) {
        const a = line[k - 1], dx = line[k][0] - a[0], dy = line[k][1] - a[1], l = Math.hypot(dx, dy), t = l ? Math.max(0, Math.min(1, ((at[0] - a[0]) * dx + (at[1] - a[1]) * dy) / (l * l))) : 0, on = [a[0] + dx * t, a[1] + dy * t], m = Math.hypot(at[0] - on[0], at[1] - on[1]);
        if (!best || m < best.m) best = { i, k, m, on, d: along + l * t };
        along += l;
      }
      if (best.m < 150) near.push({ ...best, f: along ? best.d / along : 0, line });
    }
    const take = []; for (const n of near.sort((a, b) => a.m - b.m)) if (take.length < 4 && (!take.length || n.m < take[0].m + 60) && take.every((t) => Math.hypot(t.on[0] - n.on[0], t.on[1] - n.on[1]) > 18)) take.push(n);
    if (take.length) {
      const z = (p) => ground(...p) / HILL, me = nodes.push(at) - 1;
      for (const { i, k, m, on, f, line } of take) {
        const p = paths[i], n = nodes.push(on) - 1, flat = (l) => l.flatMap(([x, y]) => [x * 2, y * 2]), part = (s, pts, a, b) => paths.push([a, b, p[2] * s, p[3] * s, 0, p[5] * s, p[6] * s, p[7] * s, ...flat(pts)]);
        part(f, line.slice(1, k), p[0], n); part(1 - f, line.slice(k, -1), n, p[1]);
        const up = (z(on) - z(at)) * 10, secs = ((m * 1.3) / 1.35 + 12) * 10; paths.push([me, n, secs, m, 0, secs, Math.max(0, up), Math.max(0, -up)]);
      }
      const inBuilding = [...town.filter((b) => inside(...at, b.ring)).map((b) => b.top), ...places.filter((p) => p.shapes.some((s) => inside(...at, s))).map((p) => p.top)], ring = Array.from({ length: 8 }, (_, k) => [at[0] + 5 * Math.cos((k * Math.PI) / 4), at[1] + 5 * Math.sin((k * Math.PI) / 4)]);
      den.top = Math.max(ground(...at) + 18, ...inBuilding.map((t) => t + 10)); den.tops = [den.top]; den.shapes = [ring]; den.way = [me, 0]; den.at = at; byId.home = den;
    }
    join();
    return !at || !!den.at;
  }
  /* A latitude and longitude in meters east and north of the middle of campus, as in tools/build-campus.js. */
  const spot = (lat, lon) => [(lon + 84.5135) * 111320 * Math.cos((39.1335 * Math.PI) / 180), (lat - 39.1335) * 111320];
  const onMap = (x, y) => x > -1140 && x < 1520 && y > -1160 && y < 1160;
  const everywhere = () => (den.at ? [...places, den] : places);
  function from(id, noStairs) {
    const name = id + (noStairs ? '*' : '');
    if (known.has(name)) return known.get(name);
    const time = new Float64Array(nodes.length).fill(Infinity), via = new Int32Array(nodes.length).fill(-1), open = new Set(), way = byId[id].way;
    for (let i = 0; i < way.length; i += 2) { time[way[i]] = way[i + 1]; open.add(way[i]); }
    while (open.size) {
      let n = -1; for (const k of open) if (n < 0 || time[k] < time[n]) n = k;
      open.delete(n);
      for (const [m, i, s] of links[n]) {
        const t = time[n] + s;
        if (!(noStairs && paths[i][4] === 1) && t < time[m] - 1e-9) { time[m] = t; via[m] = i; open.add(m); }
      }
    }
    known.set(name, { time, via });
    return known.get(name);
  }
  /* Door to door: seconds, meters, flights of stairs, meters climbed and dropped, and the line to draw. */
  function route(a, b, { noStairs = false, pace = 'normal' } = {}) {
    if (!byId[a] || !byId[b] || a === b) return null;
    const { time, via } = from(a, noStairs), way = byId[b].way;
    let best = Infinity, n = -1;
    for (let i = 0; i < way.length; i += 2) if (time[way[i]] + way[i + 1] < best) { best = time[way[i]] + way[i + 1]; n = way[i]; }
    if (n < 0) return null;
    const line = [nodes[n]]; let meters = 0, stairs = 0, up = 0, down = 0;
    while (via[n] >= 0) {
      const p = paths[via[n]], back = p[0] === n, mid = points(p, 8); /* followed from the end, so `back` means the path was walked from p[1] to p[0] */
      line.push(...(back ? mid : mid.reverse())); n = back ? p[1] : p[0]; line.push(nodes[n]);
      meters += p[3]; stairs += p[4] === 1 ? 1 : 0; up += p[back ? 7 : 6] / 10; down += p[back ? 6 : 7] / 10;
    }
    return { secs: best * (PACE[pace] || 1), meters, stairs, up, down, line: line.reverse() };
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
  const ROUTE = [`attribute vec3 p; attribute vec2 s; attribute vec2 d; uniform mat4 m; uniform float w; varying vec2 at; void main() { gl_Position = m * vec4(p.xy + s * w, p.z, 1.0); at = d; }`,
    `precision highp float; varying vec2 at; uniform vec4 col; uniform vec3 lit; uniform float t; uniform float gap;
    void main() { float k = fract((at.x + abs(at.y) * gap * 0.12) / gap - t); float on = smoothstep(0.0, 0.08, k) * (1.0 - smoothstep(0.26, 0.34, k)); gl_FragColor = vec4(mix(col.rgb, lit, on * 0.6), col.a); }`];

  /* ---------- The picture ---------- */
  const FOV = 0.72;
  function scene({ box, canvas, labels, calm, onPick }) {
    const options = { antialias: true, alpha: false, powerPreference: 'low-power' };
    const gl = canvas.getContext('webgl', options);
    if (!gl) return null;
    let solid, ribbon, layers, routes = [], stops = new Map(), routeBuffers = [], colors = {}, land = null, flatShapes = null, sheets = null, around = null, placing = false, running = false, seen = true, frame = 0, drawnAt = 0, dirty = true, flight = null, size = [1, 1], lost = false;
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
      let v = new Float32Array(24576), c = new Uint8ClampedArray(16384), n = 0; /* typed arrays that double when full: there are half a million corners */
      return {
        add(x, y, z, nx, ny, nz, col, a = 1) {
          let i = n * 6, k = n * 4; n++;
          if (i + 6 > v.length) { const V = new Float32Array(v.length * 2), C = new Uint8ClampedArray(c.length * 2); V.set(v); C.set(c); v = V; c = C; }
          v[i] = x; v[++i] = y; v[++i] = z; v[++i] = nx; v[++i] = ny; v[++i] = nz;
          c[k] = col[0] * 255; c[++k] = col[1] * 255; c[++k] = col[2] * 255; c[++k] = a * 255;
        },
        /* `plain` leaves out the colors, for a layer drawn in one color. */
        done(plain) {
          const put = (data) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return b; };
          return { mode, vb: put(v.subarray(0, n * 6)), cb: plain ? null : put(c.subarray(0, n * 4)), n };
        }
      };
    }
    /* The shapes lying on the ground. They never change, so they're cut to fit it once. */
    function layFlat() {
      const strip = (line, w) => { const s = sides(line), t = []; for (let i = 1; i < line.length; i++) { const at = (k, e) => [line[k][0] + s[k][0] * w * e, line[k][1] + s[k][1] * w * e]; t.push(at(i - 1, 1), at(i - 1, -1), at(i, 1), at(i, 1), at(i - 1, -1), at(i, -1)); } return t; };
      const fill = (list) => list.flatMap((f) => triangles(ccw(points(f))));
      flatShapes = { fields: drape(fill(D.fields)), paved: drape([...fill(D.plazas), ...D.paths.filter((p) => p[4] !== 2).flatMap((p) => strip([nodes[p[0]], ...points(p, 8), nodes[p[1]]], 1.1))]), roads: drape(D.roads.flatMap((r) => strip(finer(points(r, 2), 80), r[0] ? 6.5 : 4))) };
      sheets = new Map(places.filter((p) => p.under).map((p) => [p.id, p.shapes.map((s) => ({ fill: drape(triangles(s)), edge: finer([...s, s[0]]) }))]));
    }
    function build(all = true) {
      const dark = document.documentElement.classList.contains('dark'), screen = css('--screen'), hud = css('--hud'), school = css('--school'), bills = css('--bills'), ink = css('--ink'), bezel = css('--bezel'), study = css('--study'), route = css('--shift');
      const base = dark ? mix(screen, [0, 0, 0], 0.25) : css('--well');
      colors = { base, route, dim: dark ? [0, 0, 0] : [0.02, 0.36, 0.52], /* daylight shadows are blue, not grey */ lit: dark ? [1, 1, 1] : mix(route, [1, 1, 1], 0.75) };
      const low = dark ? mix(screen, hud, 0.13) : mix([1, 1, 1], hud, 0.1);
      const tone = { class: dark ? mix(screen, school, 0.34) : mix([1, 1, 1], school, 0.34), garage: dark ? mix(screen, bills, 0.36) : mix([1, 1, 1], bills, 0.36), housing: dark ? mix(screen, study, 0.24) : mix([1, 1, 1], study, 0.24), home: mix(screen, ink, 0.8), other: dark ? mix(screen, ink, 0.22) : mix([1, 1, 1], bezel, 0.6) };
      const edge = { class: school, garage: bills, housing: study, home: ink, other: dark ? mix(screen, ink, 0.6) : mix(bezel, hud, 0.5) };
      let walls = layer(gl.TRIANGLES), lines = layer(gl.LINES);
      if (!flatShapes) layFlat();
      if (all || !land) buildLand({ dark, base, hud, study, ink, bezel });
      const solidShape = (ring, h, fill, line, alpha, upright) => {
        for (const [x, y] of triangles(ring)) walls.add(x, y, h, 0, 0, 1, fill);
        ring.forEach((a, i) => {
          const b = ring[(i + 1) % ring.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!l) return;
          const nx = (b[1] - a[1]) / l, ny = (a[0] - b[0]) / l;
          const za = ground(...a), zb = ground(...b); /* walls go a little below ground, in case it dips between corners */
          for (const [p, z] of [[a, za - 4], [b, zb - 4], [b, h], [a, za - 4], [b, h], [a, h]]) walls.add(p[0], p[1], z, nx, ny, 0, fill);
          lines.add(a[0], a[1], h, 0, 0, 1, line, alpha); lines.add(b[0], b[1], h, 0, 0, 1, line, alpha);
          if (upright) { lines.add(a[0], a[1], za, 0, 0, 1, line, alpha * 0.6); lines.add(a[0], a[1], h, 0, 0, 1, line, alpha * 0.6); }
        });
      };
      const faint = dark ? mix(screen, hud, 0.3) : mix([1, 1, 1], hud, 0.35);
      if (!around) { /* thousands of shapes, so they're only made once and share one color */
        for (const b of town) solidShape(b.ring, b.top, low, faint, 0.7, false);
        around = { walls: walls.done(true), lines: lines.done(true) }; walls = layer(gl.TRIANGLES); lines = layer(gl.LINES);
      }
      around.walls.col = [...low, 1]; around.lines.col = [...faint, 0.7];
      for (const p of everywhere()) {
        const on = stops.has(p.id), e = edge[p.kind], fill = on ? (dark ? mix(screen, e, 0.72) : mix([1, 1, 1], e, 0.72)) : tone[p.kind], line = on ? (dark ? mix(e, [1, 1, 1], 0.5) : mix(e, [0, 0, 0], 0.3)) : e;
        if (!p.under) { p.shapes.forEach((s, i) => solidShape(s, p.tops[i], fill, line, on ? 1 : 0.75, on)); continue; }
        for (const s of sheets.get(p.id)) {
          for (let i = 0; i < s.fill.length; i += 3) walls.add(s.fill[i], s.fill[i + 1], s.fill[i + 2] + 1, 0, 0, 1, fill);
          s.edge.forEach((b, i) => { if (i) for (const q of [s.edge[i - 1], b]) lines.add(q[0], q[1], ground(...q) + 1.1, 0, 0, 1, line, on ? 1 : 0.75); });
        }
      }
      drop(layers); layers = { walls: walls.done(), lines: lines.done() };
      dirty = true;
    }
    const drop = (set) => { if (set) for (const l of Object.values(set)) { gl.deleteBuffer(l.vb); gl.deleteBuffer(l.cb); } };
    /* The ground itself, what's painted on it, and a contour line for every 10 feet of height. */
    function buildLand({ dark, base, hud, study, ink, bezel }) {
      const hill = layer(gl.TRIANGLES), paint = layer(gl.TRIANGLES), rings = layer(gl.LINES), { w, h, step } = G, far = 4000;
      const X = (i) => G.x + i * step, Y = (j) => G.y + j * step, Z = (i, j) => level[j * w + i];
      const shade = (z) => { const k = Math.max(0, Math.min(1, (z / HILL + 14) / 40)); return dark ? mix(base, hud, 0.01 + 0.1 * k) : mix(mix(base, hud, 0.16), [1, 1, 1], 0.75 * k); };
      const tilt = (i, j) => { const a = (Z(Math.max(0, i - 1), j) - Z(Math.min(w - 1, i + 1), j)) / step, b = (Z(i, Math.max(0, j - 1)) - Z(i, Math.min(h - 1, j + 1))) / step, l = Math.hypot(a, b, 1); return [a / l, b / l, 1 / l]; };
      const tilts = level.length ? Array.from({ length: w * h }, (_, k) => tilt(k % w, Math.floor(k / w))) : [], tints = Array.from(level, shade);
      const put = (i, j, x, y) => { const k = j * w + i; if (x === undefined) hill.add(X(i), Y(j), level[k], ...tilts[k], tints[k]); else hill.add(x, y ?? Y(j), 0, 0, 0, 1, shade(0)); };
      for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 0], [1, 1], [0, 1]]) put(i + a, j + b);
      /* Past the edge of the survey the ground levels off, out into the haze. */
      for (const [j, y] of [[0, -far], [h - 1, far]]) for (let i = 0; i < w - 1; i++) { put(i, j); put(i + 1, j); put(i, j, X(i), y); put(i + 1, j); put(i + 1, j, X(i + 1), y); put(i, j, X(i), y); }
      for (const [i, x] of [[0, -far], [w - 1, far]]) { for (let j = 0; j < h - 1; j++) { put(i, j); put(i, j + 1); put(i, j, x); put(i, j + 1); put(i, j + 1, x); put(i, j, x); } for (const [j, y] of [[0, -far], [h - 1, far]]) { put(i, j); put(i, j, x); put(i, j, x, y); put(i, j); put(i, j, x, y); put(i, j, X(i), y); } }
      const flat = (v, col) => { v.tilts ||= Array.from({ length: v.length / 3 }, (_, i) => slope(v[3 * i], v[3 * i + 1])); for (let i = 0; i < v.length; i += 3) { const t = v.tilts[i / 3]; paint.add(v[i], v[i + 1], v[i + 2], t[0], t[1], t[2], col); } };
      flat(flatShapes.fields, mix(base, study, dark ? 0.16 : 0.18)); flat(flatShapes.paved, mix(base, hud, dark ? 0.2 : 0.22)); flat(flatShapes.roads, dark ? mix(base, ink, 0.17) : mix([1, 1, 1], bezel, 0.62));
      const gap = 3.048 * HILL;
      for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) for (const t of [[[i, j], [i + 1, j], [i, j + 1]], [[i + 1, j], [i + 1, j + 1], [i, j + 1]]]) {
        const z = t.map(([a, b]) => Z(a, b));
        for (let k = Math.ceil(Math.min(...z) / gap); k * gap < Math.max(...z); k++) {
          const at = []; for (let e = 0; e < 3; e++) { const f = (e + 1) % 3, a = z[e] - k * gap, b = z[f] - k * gap; if (a < 0 !== b < 0) { const s = a / (a - b); at.push([X(t[e][0] + (t[f][0] - t[e][0]) * s), Y(t[e][1] + (t[f][1] - t[e][1]) * s)]); } }
          if (at.length === 2) for (const [x, y] of at) rings.add(x, y, k * gap + 0.3, 0, 0, 1, hud, dark ? 0.2 : 0.26);
        }
      }
      drop(land); land = { hill: hill.done(), paint: paint.done(), rings: rings.done() };
    }
    function buildRoutes() {
      routeBuffers.forEach((r) => gl.deleteBuffer(r.vb));
      routeBuffers = routes.filter((r) => r.line.length > 1).map((r) => {
        const line = finer(r.line.filter((p, i) => !i || Math.hypot(p[0] - r.line[i - 1][0], p[1] - r.line[i - 1][1]) > 0.05)), s = sides(line), v = []; let d = 0;
        for (let i = 1; i < line.length; i++) {
          const a = line[i - 1], b = line[i], e = d + Math.hypot(b[0] - a[0], b[1] - a[1]), k = (p, sd, at, side) => v.push(p[0], p[1], ground(...p) + 2, sd[0] * side, sd[1] * side, at, side);
          k(a, s[i - 1], d, 1); k(a, s[i - 1], d, -1); k(b, s[i], e, 1); k(b, s[i], e, 1); k(a, s[i - 1], d, -1); k(b, s[i], e, -1); d = e;
        }
        const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
        return { vb, n: v.length / 7, on: r.on };
      });
      dirty = true;
    }
    function start() {
      solid = program(SOLID); ribbon = program(ROUTE); layers = land = around = null; routeBuffers = [];
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthFunc(gl.LEQUAL);
      build(); buildRoutes();
    }

    /* ---------- Camera ---------- */
    function axes() {
      const { x, y, dist, yaw, pitch } = cam, cp = Math.cos(pitch), sp = Math.sin(pitch), sy = Math.sin(yaw), cy = Math.cos(yaw);
      return { eye: [x + dist * sy * cp, y - dist * cy * cp, ground(x, y) + dist * sp], r: [cy, sy, 0], f: [-sy * cp, cy * cp, -sp], u: [-sy * sp, cy * sp, cp] };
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
    const onGround = (px, py) => { const { eye, d } = ray(px, py); if (d[2] > -0.02) return null; const t = (ground(cam.x, cam.y) - eye[2]) / d[2]; return [eye[0] + d[0] * t, eye[1] + d[1] * t]; };
    function limit() {
      cam.dist = Math.min(3400, Math.max(110, cam.dist)); cam.pitch = Math.min(1.5, Math.max(0.3, cam.pitch));
      cam.x = Math.min(1500, Math.max(-1120, cam.x)); cam.y = Math.min(1140, Math.max(-1140, cam.y)); dirty = true; wake();
    }
    function fly(to, now) {
      flight = null;
      if (now || calm()) { Object.assign(cam, to); return limit(); }
      const turn = ((((to.yaw ?? cam.yaw) - cam.yaw + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
      flight = { from: { ...cam }, to: { ...cam, ...to, yaw: cam.yaw + turn }, t0: performance.now() }; wake();
    }
    /* Moves so that all these points are in view, above a card covering this many pixels at the bottom. */
    function fit(pts, now, card = 0) {
      if (!pts.length) return fly(home(), now);
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), x = (Math.min(...xs) + Math.max(...xs)) / 2, y = (Math.min(...ys) + Math.max(...ys)) / 2;
      /* Back away until every point is inside the open part of the picture, keeping them in the middle of it. */
      const low = Math.min(0.3, (2 * card) / size[1] - 0.86), mid = (0.82 + low) / 2;
      const aim = () => { const off = (mid * cam.dist * Math.tan(FOV / 2)) / Math.sin(cam.pitch); cam.x = x + Math.sin(cam.yaw) * off; cam.y = y - Math.cos(cam.yaw) * off; };
      const was = { ...cam }, seenAll = () => { const m = matrix(); return pts.every(([a, b]) => { const z = ground(a, b), w = m[3] * a + m[7] * b + m[11] * z + m[15], u = (m[0] * a + m[4] * b + m[8] * z + m[12]) / w, v = (m[1] * a + m[5] * b + m[9] * z + m[13]) / w; return w > 0 && Math.abs(u) < 0.84 && v < 0.82 && v > low; }); };
      cam.dist = 420; aim();
      while (cam.dist < 3400 && !seenAll()) { cam.dist *= 1.05; aim(); }
      const to = { x: cam.x, y: cam.y, dist: cam.dist }; Object.assign(cam, was);
      fly(to, now);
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
    const pick = (px, py) => hit(px, py)?.id || null;
    /* What's under a point on the screen: the building, if any, and the spot that was touched. */
    function hit(px, py) {
      const { eye, d } = ray(px, py); let best = null;
      if (d[2] >= -0.001) return null;
      /* Where the ray meets the ground. Nothing past that can be seen. */
      const above = (t) => eye[2] + d[2] * t - ground(eye[0] + d[0] * t, eye[1] + d[1] * t);
      let land = 0; while (land < 9000 && above(land) > 0) land += 5;
      for (const p of places) if (p.under && p.shapes.some((s) => inside(eye[0] + d[0] * land, eye[1] + d[1] * land, s))) best = { t: land, id: p.id };
      for (const p of everywhere()) if (!p.under) for (let z = p.top; z >= p.top - 90; z -= 2) {
        const t = (z - eye[2]) / d[2]; if (t < 0) continue;
        if (t > land + 5 || (best && t >= best.t)) break;
        const x = eye[0] + d[0] * t, y = eye[1] + d[1] * t;
        if (p.shapes.some((s, i) => z <= p.tops[i] && inside(x, y, s))) { best = { t, id: p.id }; break; }
      }
      const spotAt = (t) => [eye[0] + d[0] * t, eye[1] + d[1] * t];
      if (placing) for (const b of town) { const t = (b.top - eye[2]) / d[2]; if (t > 0 && t < (best ? best.t : land) && inside(...spotAt(t), b.ring)) best = { t }; }
      return { id: best?.id, at: spotAt(best ? best.t : land) };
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
      if (was && e.type === 'pointerup' && moved <= 5 && e.button === 0) { const h = hit(...was); if (h && (h.id || placing)) onPick(h.id, h.at); }
    };
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaMode ? e.deltaY * 30 : e.deltaY)) * 0.0035), ...spot(e)); }, { passive: false });
    canvas.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const go = { ArrowLeft: () => (e.shiftKey ? turn(-0.15, 0) : pan(50, 0)), ArrowRight: () => (e.shiftKey ? turn(0.15, 0) : pan(-50, 0)), ArrowUp: () => (e.shiftKey ? turn(0, 0.1) : pan(0, 50)), ArrowDown: () => (e.shiftKey ? turn(0, -0.1) : pan(0, -50)), '+': () => zoom(0.8), '=': () => zoom(0.8), '-': () => zoom(1.25), ...(placing && { Enter: () => onPick(undefined, [cam.x, cam.y]) }) }[e.key];
      if (go) { e.preventDefault(); go(); }
    });

    /* ---------- Labels: your stops always, other buildings where there's room ---------- */
    const order = { home: 0, class: 1, garage: 2, other: 3, housing: 4, street: 5 };
    const rank = (t) => (placing && t.spots ? (t.big ? 0.5 : 0.7) : order[t.p.kind]); /* street names come first while you're choosing a spot */
    const tags = [...places, den].map((p) => { const el = document.createElement('span'); el.className = 'map-tag'; el.textContent = p.name; el.style.visibility = 'hidden'; labels.append(el); return { p, el, shown: false, w: 0, h: 0 }; });
    /* Street names. Each one sits at the part of the street nearest the middle of the picture. */
    const names = new Map();
    for (const r of D.roads) if (r[1]) { const line = finer(points(r, 2), 60); names.set(r[1], [...(names.get(r[1]) || []), ...line.filter(([x, y]) => x > -1140 && x < 1520 && y > -1160 && y < 1160)]); }
    for (const [name, spots] of names) if (spots.length) { const el = document.createElement('span'); el.className = 'map-tag street'; el.textContent = name; el.style.visibility = 'hidden'; labels.append(el); tags.push({ p: { id: '', name, kind: 'street', top: 0, at: spots[0] }, spots, big: D.roads.some((r) => r[0] && r[1] === name), el, shown: false, w: 0, h: 0 }); }
    function label() {
      for (const t of tags) { const s = stops.get(t.p.id), text = s ? `${s}${t.p.name}` : t.p.name; t.stop = stops.has(t.p.id); if (t.el.textContent !== text) t.el.textContent = text; t.el.classList.toggle('stop', t.stop); t.w = 0; }
      dirty = true;
    }
    function placeLabels(m) {
      const taken = [{ l: size[0] - 58, r: size[0], t: 0, b: 210 }]; /* the zoom buttons */
      for (const t of [...tags].sort((a, b) => b.stop - a.stop || rank(a) - rank(b))) {
        if (t.spots) { let d = Infinity; for (const s of t.spots) { const e = (s[0] - cam.x) ** 2 + (s[1] - cam.y) ** 2; if (e < d) { d = e; t.p.at = s; } } t.p.top = ground(...t.p.at); }
        if (!t.p.at) { if (t.shown) { t.shown = false; t.el.style.visibility = 'hidden'; } continue; }
        const [x, y] = t.p.at, z = t.p.top + 2, w = m[3] * x + m[7] * y + m[11] * z + m[15];
        const sx = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w / 2 + 0.5) * size[0], sy = (0.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w / 2) * size[1];
        let show = w > 0 && sx > 0 && sy > 0 && sx < size[0] && sy < size[1] && (t.stop || w < (t.spots ? (placing ? 3000 : 420) : 750));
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
        if (l.cb) { gl.bindBuffer(gl.ARRAY_BUFFER, l.cb); gl.enableVertexAttribArray(solid.at.c); gl.vertexAttribPointer(solid.at.c, 4, gl.UNSIGNED_BYTE, true, 4, 0); } else { gl.disableVertexAttribArray(solid.at.c); gl.vertexAttrib4f(solid.at.c, ...l.col); }
        gl.drawArrays(l.mode, 0, l.n);
      };
      gl.enable(gl.DEPTH_TEST); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(2, 2); part(land.hill);
      gl.depthMask(false); gl.polygonOffset(1, 1); part(land.paint); part(land.rings); gl.depthMask(true); part(around.walls); part(layers.walls); gl.disable(gl.POLYGON_OFFSET_FILL); part(around.lines); part(layers.lines);
      for (const l of Object.values(solid.at)) gl.disableVertexAttribArray(l);
      if (routeBuffers.length) {
        gl.useProgram(ribbon.pr); gl.uniformMatrix4fv(ribbon.un.m, false, m); gl.uniform3fv(ribbon.un.lit, colors.lit);
        gl.uniform1f(ribbon.un.gap, Math.max(14, cam.dist * 0.04)); gl.uniform1f(ribbon.un.t, calm() ? 0 : (now / 1400) % 1);
        for (const through of [true, false]) for (const r of [...routeBuffers].sort((a, b) => a.on - b.on)) { /* faint where a building is in front */
          if (through) gl.disable(gl.DEPTH_TEST); else gl.enable(gl.DEPTH_TEST);
          gl.uniform1f(ribbon.un.w, Math.min(9, Math.max(1.6, cam.dist * 0.0052)) * (r.on ? 1 : 0.7)); gl.uniform4f(ribbon.un.col, ...colors.route, (through ? 0.45 : 1) * (r.on ? 1 : 0.4));
          gl.bindBuffer(gl.ARRAY_BUFFER, r.vb);
          [['p', 3, 0], ['s', 2, 12], ['d', 2, 20]].forEach(([k, n, o]) => { gl.enableVertexAttribArray(ribbon.at[k]); gl.vertexAttribPointer(ribbon.at[k], n, gl.FLOAT, false, 28, o); });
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
      show(nextStops, nextRoutes) { stops = nextStops; routes = nextRoutes; if (!lost) { build(false); buildRoutes(); } label(); wake(); },
      /* While you're choosing a spot, a tap gives the spot instead of only buildings, and more streets are named. */
      place(on) { if (on === placing) return; placing = on; if (on) fly(den.at ? { x: den.at[0], y: den.at[1], dist: 450, pitch: 1.2 } : { ...home(), x: 120, y: 0, dist: 2600, yaw: 0, pitch: 1.3 }); dirty = true; wake(); },
      recolor() { if (!lost) build(); wake(); },
      run(on) { if (on === running) return; running = on; if (on) { measure(); dirty = true; wake(); } },
      fit, zoom, turn: (a) => fly({ yaw: cam.yaw + a }), home: () => fly(home()),
      peek: () => ({ ...cam, size, dirty }), pick, screen(id) { const m = matrix(), [x, y] = byId[id].at, z = byId[id].top, w = m[3] * x + m[7] * y + m[11] * z + m[15]; return [((m[0] * x + m[4] * y + m[8] * z + m[12]) / w / 2 + 0.5) * size[0], (0.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w / 2) * size[1]]; }
    };
  }

  return { places, byId, guess, route, scene, triangles, area, ground, drape, setHome, spot, onMap, around: D.around };
})();
