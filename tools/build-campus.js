/* Makes campus-data.js, the map of UC's Uptown campus, from OpenStreetMap and US Geological Survey
   elevations.

   1. Save the raw data (about 7 MB) from https://overpass-api.de/api/interpreter with this query:
      [out:json][timeout:120][bbox:39.1228,-84.5270,39.1442,-84.4957];
      (way[building];relation[building];way[amenity=parking];node[entrance];way[highway];way[leisure~"stadium|pitch|park"];
       way[amenity=university];relation[amenity=university];);out body geom;
   2. Save the ground heights (about 8 MB, public domain) as a GeoTIFF from this address:
      https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage?bbox=-84.5273972,39.1218220,-84.4949704,39.1451780&bboxSR=4326&imageSR=4326&size=1400,1300&format=tiff&pixelType=F32&interpolation=RSP_BilinearInterpolation&compression=None&f=image
   3. Run: node tools/build-campus.js raw.json heights.tif campus-data.js
   4. Raise the ?v= number on the campus files in index.html and sw.js.

   The map data is © OpenStreetMap contributors, under the Open Database License. The page has to keep showing that credit. */
const fs = require('fs');
const raw = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')).elements;

/* Walking speeds in meters a second, for the "normal" pace. */
const SPEED = 1.35, STAIRS = 0.6, CROSSING = 6; /* seconds added for each street crossing */

/* How a slope changes walking speed, from Tobler's hiking function: 1 on the flat, about 0.84 up a 5% grade, and at most 1.1 going down.
   Grades are held to 15%, since anything steeper that isn't stairs is usually a wall beside the path. */
const onSlope = (g) => Math.min(1.1, Math.exp(-3.5 * Math.abs(Math.max(-0.15, Math.min(0.15, g)) + 0.05)) / Math.exp(-0.175));
const RISE = { up: 0.28, down: 0.4 }; /* on stairs, the most height gained or lost each second */

/* id (saved with your classes, so never change one), name, kind, OpenStreetMap ids, other names, levels if the map doesn't say */
const PLACES = [
  ['aronoff', 'Aronoff Center (DAAP)', 'class', 'w42786531', 'DAAP'], ['alms', 'Alms Building (DAAP)', 'class', 'w42786524'],
  ['wolfson', 'Wolfson Center (DAAP)', 'class', 'r9698465'], ['daa-addition', 'DAA Addition (DAAP)', 'class', 'w1364889263'], ['daap-annex', 'DAAP Annex', 'class', 'w750668396'],
  ['arts-sciences', 'Arts & Sciences Hall', 'class', 'w42785595', 'McMicken Hall,McMicken,A&S Hall,A&S'], ['baldwin', 'Baldwin Hall', 'class', 'w42786509'],
  ['blegen', 'Blegen Library', 'class', 'w42785380'], ['braunstein', 'Braunstein Hall', 'class', 'w1527997193'],
  ['clifton-court', 'Clifton Court Hall', 'class', 'w1340407358', 'CCH'], ['corbett', 'Corbett Center (CCM)', 'class', 'w42785437', 'CCM'],
  ['crc-classrooms', 'Campus Rec Center classrooms', 'class', 'w703785824', 'CRC,CRCREC'], ['dieterle', 'Dieterle Vocal Arts Center', 'class', 'w42785443', 'DVAC'],
  ['edwards', 'Edwards Center', 'class', 'w35263704'], ['mary-emery', 'Mary Emery Hall', 'class', 'w739472015', 'Emery Hall'],
  ['french', 'French Hall', 'class', 'w42786769'], ['geo-physics', 'Geology-Physics Building', 'class', 'w42786498', 'GEOPHYS'],
  ['langsam', 'Langsam Library', 'class', 'w42786678'], ['law', 'College of Law', 'class', 'w941493126'],
  ['lindner', 'Lindner Hall (Business)', 'class', 'r9795766', 'Carl H. Lindner Hall'], ['mantei', 'Mantei Center', 'class', 'w42786515', 'ERC,Engineering Research Center'],
  ['memorial', 'Memorial Hall', 'class', 'w42785444'], ['old-chem', 'Old Chemistry Building', 'class', 'w1395342293', 'OLDCHEM,Old Chem'],
  ['rhodes', 'Rhodes Hall', 'class', 'w42786511'], ['rieveschl', 'Rieveschl Hall', 'class', 'w42786641', 'RIEVSCHL'],
  ['swift', 'Swift Hall', 'class', 'w42786368'], ['teachers', 'Teachers-Dyer Complex', 'class', 'w42785381', 'TDC,Dyer Hall,Teachers College'],
  ['van-wormer', 'Van Wormer Hall', 'class', 'w42785388'], ['charlton-60', '60 West Charlton', 'class', 'w375854484', '60 W Charlton,W Charlton,WCHARLTN'], ['zimmer', 'Zimmer Hall', 'class', 'w42786516'],
  ['biosciences', 'Biosciences Center', 'class', 'w50955246'], ['health-sciences', 'Health Sciences Building', 'class', 'r9947890', 'HSB'],
  ['kettering', 'Kettering Lab Complex', 'class', 'r20266359'], ['kowalewski', 'Kowalewski Hall', 'class', 'w964821990'],
  ['medical-sciences', 'Medical Sciences Building', 'class', 'w293763749', 'MSB'], ['care-crawley', 'CARE/Crawley Building', 'class', 'w293763732'],
  ['procter', 'Procter Hall', 'class', 'w50806578'], ['university-hall', 'University Hall', 'class', 'w50806707'], ['vontz', 'Vontz Center', 'class', 'w475665113'],
  ['probasco', 'Probasco Auditorium', 'class', 'w51133844'],

  ['tuc', 'Tangeman University Center', 'other', 'w42785591', 'TUC'], ['steger', 'Steger Student Life Center', 'other', 'w42786463'],
  ['crc', 'Campus Recreation Center', 'other', 'r9785983'], ['pavilion', 'University Pavilion', 'other', 'w42785392 w732798975'],
  ['lindner-center', 'Richard E. Lindner Center', 'other', 'w59341683'], ['armory', 'Armory Fieldhouse', 'other', 'w42785566'],
  ['shoemaker', 'Fifth Third Arena (Shoemaker)', 'other', 'w1190487906', 'Shoemaker Center'], ['nippert', 'Nippert Stadium', 'other', 'w35263590 w703660989 w703775550'],
  ['sheakley', 'Sheakley Performance Center', 'other', 'w1358723042'], ['marketpointe', 'MarketPointe', 'other', 'r21479042'], ['holmes', 'Holmes Hospital', 'other', 'r415452'],

  ['calhoun-hall', 'Calhoun Hall', 'housing', 'r21479043'], ['siddall', 'Siddall Hall', 'housing', 'w42785504'], ['dabney', 'Dabney Hall', 'housing', 'w42786796'],
  ['daniels', 'Daniels Hall', 'housing', 'w42786803'], ['schneider', 'Schneider Hall', 'housing', 'w42786763'], ['turner', 'Turner Hall', 'housing', 'w330856919'],
  ['spencer', 'Marian Spencer Hall', 'housing', 'w476204072'], ['scioto', 'Scioto Hall', 'housing', 'w42786729'], ['morgens', 'Morgens Hall', 'housing', 'w42786731'],
  ['upa-south', 'University Park Apartments South', 'housing', 'w59341783'], ['upa-north', 'University Park Apartments North', 'housing', 'w59341785'], ['cp-cincy', 'CP Cincy', 'housing', 'r576124'],

  ['g-calhoun', 'Calhoun Garage', 'garage', 'w185574340'], ['g-campus-green', 'Campus Green Garage', 'garage', 'w35264588', '', 4], ['g-ccm', 'CCM Garage', 'garage', 'w209113588'],
  ['g-clifton-court', 'Clifton Court Garage', 'garage', 'w115828134'], ['g-corry', 'Corry Garage', 'garage', 'w703237818'], ['g-eden', 'Eden Avenue Garage', 'garage', 'w50806803'],
  ['g-goodman', 'Goodman Street Garage', 'garage', 'w50807018', '', 5], ['g-sabin', 'Sabin Way Garage', 'garage', 'w50807004', '', 5],
  ['g-stratford', 'Stratford Heights Garage', 'garage', 'w42786965'], ['g-stratford-deck', 'Stratford Heights Parking Deck', 'garage', 'w223230428'],
  ['g-university', 'University Avenue Garage', 'garage', 'w42786737'], ['g-varsity', 'Varsity Village Garage', 'garage', 'w754995611'], ['g-woodside', 'Woodside Garage', 'garage', 'w704408317'],
  ['g-u-square-east', 'U Square East Garage', 'garage', 'w225365545'], ['g-u-square-west', 'U Square West Garage', 'garage', 'w225365472']
];
const UNDERGROUND = new Set(['g-calhoun', 'g-ccm', 'g-clifton-court', 'g-varsity']);
const WEST = 'w225009998', EAST = 'w35264486';

/* ---------- shapes, in meters east and north of the middle of campus ---------- */
const LAT = 39.1335, LON = -84.5135, M = 111320, COS = Math.cos((LAT * Math.PI) / 180);
const xy = (g) => [(g.lon - LON) * M * COS, (g.lat - LAT) * M];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const area = (r) => r.reduce((s, [x, y], i) => { const [a, b] = r[(i + 1) % r.length]; return s + x * b - a * y; }, 0) / 2;
const inside = (p, r) => { let c = false; for (let i = 0, k = r.length - 1; i < r.length; k = i++) { const [a, b] = r[i], [x, y] = r[k]; if (b > p[1] !== y > p[1] && p[0] < ((x - a) * (p[1] - b)) / (y - b) + a) c = !c; } return c; };
const onSeg = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0; return { t, p: [a[0] + t * dx, a[1] + t * dy] }; };
const toRing = (p, r) => Math.min(...r.map((a, i) => dist(p, onSeg(p, a, r[(i + 1) % r.length]).p)));
function simplify(line, tol) {
  if (line.length < 3) return line;
  let far = 0, at = 0;
  for (let i = 1; i < line.length - 1; i++) { const d = dist(line[i], onSeg(line[i], line[0], line[line.length - 1]).p); if (d > far) { far = d; at = i; } }
  return far > tol ? [...simplify(line.slice(0, at + 1), tol).slice(0, -1), ...simplify(line.slice(at), tol)] : [line[0], line[line.length - 1]];
}
function simplifyRing(r, tol) {
  let far = 0, at = 0; r.forEach((p, i) => { if (dist(p, r[0]) > far) { far = dist(p, r[0]); at = i; } });
  return [...simplify(r.slice(0, at + 1), tol).slice(0, -1), ...simplify([...r.slice(at), r[0]], tol).slice(0, -1)];
}
const el = Object.fromEntries(raw.map((e) => [e.type[0] + e.id, e]));
/* A building's outlines. Relations come as pieces that have to be joined end to end. */
function rings(e) {
  if (e.geometry) return [{ outer: e.geometry.slice(0, -1).map(xy), holes: [] }];
  const join = (role) => {
    const left = e.members.filter((m) => m.role === role && m.geometry).map((m) => m.geometry.map(xy)), out = [];
    while (left.length) {
      const r = left.shift();
      for (let more = true; more && dist(r[0], r[r.length - 1]) > 0.01;) {
        more = false;
        for (let i = 0; i < left.length; i++) { const l = left[i], end = r[r.length - 1]; if (dist(l[0], end) < 0.01 || dist(l[l.length - 1], end) < 0.01) { r.push(...(dist(l[0], end) < 0.01 ? l : [...l].reverse()).slice(1)); left.splice(i, 1); more = true; break; } }
      }
      out.push(r.slice(0, -1));
    }
    return out;
  };
  const inner = join('inner');
  return join('outer').map((outer) => ({ outer, holes: inner.filter((h) => inside(h[0], outer)) }));
}
/* Joins holes to the outline with a double cut, so each shape is one ring the page can fill. */
function oneRing({ outer, holes }, tol) {
  let r = simplifyRing(outer, tol); if (area(r) < 0) r.reverse();
  const cross = (a, b, c, d) => { const o = (p, q, s) => Math.sign((q[0] - p[0]) * (s[1] - p[1]) - (q[1] - p[1]) * (s[0] - p[0])); return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b); };
  const hs = holes.map((h) => { const s = simplifyRing(h, tol); if (area(s) > 0) s.reverse(); return s; }).filter((h) => Math.abs(area(h)) > 40);
  hs.forEach((h, k) => {
    let best = null;
    const walls = [r, ...hs.slice(k)].flatMap((q) => q.map((p, i) => [p, q[(i + 1) % q.length]]));
    r.forEach((p, i) => h.forEach((q, j) => { const d = dist(p, q); if ((!best || d < best.d) && !walls.some(([a, b]) => a !== p && b !== p && a !== q && b !== q && cross(p, q, a, b))) best = { d, i, j }; }));
    r = [...r.slice(0, best.i + 1), ...h.slice(best.j), ...h.slice(0, best.j + 1), ...r.slice(best.i)];
  });
  return r;
}

/* ---------- ground heights, in meters above sea level ---------- */
function readHeights(file) {
  const b = fs.readFileSync(file), tag = {}, size = { 3: 2, 4: 4, 12: 8 };
  if (b.toString('latin1', 0, 2) !== 'II') throw new Error('not a GeoTIFF: ' + file);
  const dir = b.readUInt32LE(4);
  for (let i = 0; i < b.readUInt16LE(dir); i++) {
    const e = dir + 2 + i * 12, type = b.readUInt16LE(e + 2), n = b.readUInt32LE(e + 4); if (!size[type]) continue;
    const from = size[type] * n <= 4 ? e + 8 : b.readUInt32LE(e + 8);
    tag[b.readUInt16LE(e)] = Array.from({ length: n }, (_, k) => (type === 3 ? b.readUInt16LE(from + 2 * k) : type === 4 ? b.readUInt32LE(from + 4 * k) : b.readDoubleLE(from + 8 * k)));
  }
  const [W, H, tw, th] = [256, 257, 322, 323].map((t) => tag[t][0]), across = Math.ceil(W / tw), [sx, sy] = tag[33550], [, , , west, north] = tag[33922];
  if (tag[259][0] !== 1 || tag[258][0] !== 32) throw new Error('expected uncompressed 32-bit heights');
  const px = (x, y) => b.readFloatLE(tag[324][Math.floor(y / th) * across + Math.floor(x / tw)] + 4 * ((y % th) * tw + (x % tw)));
  /* The server may widen the area you ask for, so positions come from the file, not the address above. */
  return ([x, y]) => {
    const hold = (w, n) => Math.max(0, Math.min(n - 1.001, w)); /* streets that run off the edge use the nearest height */
    const u = hold((LON + x / (M * COS) - west) / sx - 0.5, W), v = hold((north - LAT - y / M) / sy - 0.5, H), i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j;
    return (px(i, j) * (1 - f) + px(i + 1, j) * f) * (1 - g) + (px(i, j + 1) * (1 - f) + px(i + 1, j + 1) * f) * g;
  };
}
const height = readHeights(process.argv[3]);
/* The height at any distance along a line. It's evened out along the line, not across it, so a wall beside a path doesn't count as a hill.
   `known` has a height for each point of a bridge or tunnel, where the survey measured the ground under or over it. */
function profile(line, known) {
  const at = [0]; line.forEach((p, i) => { if (i) at.push(at[i - 1] + dist(p, line[i - 1])); });
  const total = at[at.length - 1], n = Math.max(1, Math.ceil(total / 3)), step = total / n;
  const point = (d) => { let i = 1; while (i < at.length - 1 && at[i] < d) i++; const f = at[i] > at[i - 1] ? (d - at[i - 1]) / (at[i] - at[i - 1]) : 0; return [line[i - 1][0] + f * (line[i][0] - line[i - 1][0]), line[i - 1][1] + f * (line[i][1] - line[i - 1][1])]; };
  if (known) return (d) => { let i = 1; while (i < at.length - 1 && at[i] < d) i++; const f = at[i] > at[i - 1] ? Math.max(0, Math.min(1, (d - at[i - 1]) / (at[i] - at[i - 1]))) : 0; return known[i - 1] + f * (known[i] - known[i - 1]); };
  const z = Array.from({ length: n + 1 }, (_, i) => height(point(i * step)));
  const even = z.map((_, i) => { const r = Math.min(2, i, n - i); let s = 0; for (let k = i - r; k <= i + r; k++) s += z[k]; return s / (2 * r + 1); });
  return (d) => { const u = Math.max(0, Math.min(n, step ? d / step : 0)), i = Math.min(n - 1, Math.floor(u)); return even[i] + (even[i + 1] - even[i]) * (u - i); };
}

/* ---------- footpaths ---------- */
const WALK = { footway: 1, path: 1, steps: 1, pedestrian: 1, corridor: 1, cycleway: 1, service: 1.1, residential: 1.1, unclassified: 1.1, tertiary: 1.25, secondary: 1.5, primary: 1.6 };
const pts = [], index = new Map(), segs = [];
const node = (p) => { const k = p[0].toFixed(2) + ',' + p[1].toFixed(2); if (!index.has(k)) { index.set(k, pts.length); pts.push(p); } return index.get(k); };
const used = new Map();
const ways = raw.filter((e) => e.type === 'way' && e.tags && WALK[e.tags.highway] && e.tags.foot !== 'no' && !(/^(private|no)$/.test(e.tags.access || '') && !/^(yes|designated|permissive)$/.test(e.tags.foot || '')));
/* Bridges are often mapped in several pieces, so their heights come from every place the whole bridge meets the ground. */
const raised = (t) => !!(t.bridge || t.tunnel || t.indoor || t.highway === 'corridor' || (t.layer && t.layer !== '0')), isSteps = (t) => t.highway === 'steps' || t['area:highway'] === 'steps';
const deck = new Map(), landed = new Set();
for (const w of ways) w.geometry.map(xy).forEach((p, i, line) => {
  const n = node(p); if (!raised(w.tags)) return landed.add(n);
  if (!deck.has(n)) deck.set(n, []);
  if (i) { const a = node(line[i - 1]), m = Math.max(0.5, dist(p, line[i - 1])); if (a !== n) { deck.get(n).push([a, 1 / m]); deck.get(a).push([n, 1 / m]); } }
});
const deckHeight = new Map([...deck.keys()].filter((n) => landed.has(n)).map((n) => [n, height(pts[n])]));
for (let todo = [...deckHeight.keys()]; todo.length;) { const n = todo.shift(); for (const [k] of deck.get(n)) if (!deckHeight.has(k)) { deckHeight.set(k, deckHeight.get(n)); todo.push(k); } }
for (const n of deck.keys()) if (!deckHeight.has(n)) deckHeight.set(n, height(pts[n]));
for (let k = 0, most = 1; k < 20000 && most > 0.001; k++) { most = 0; for (const [n, list] of deck) if (!landed.has(n) && list.length) { const z = list.reduce((s, [a, w]) => s + deckHeight.get(a) * w, 0) / list.reduce((s, [, w]) => s + w, 0); most = Math.max(most, Math.abs(z - deckHeight.get(n))); deckHeight.set(n, z); } }
const ride = (line, t) => profile(line, raised(t) && line.map((p) => deckHeight.get(node(p))));
for (const w of ways) {
  const t = w.tags, steps = isSteps(t), line = w.geometry.map(xy), crossing = t.footway === 'crossing' ? CROSSING : 0;
  const z = ride(line, t); let along = 0;
  const total = line.reduce((s, p, i) => s + (i ? dist(p, line[i - 1]) : 0), 0);
  line.forEach((p, i) => {
    const n = node(p); used.set(n, (used.get(n) || 0) + 1);
    if (!i) return;
    const m = dist(p, line[i - 1]), a = node(line[i - 1]);
    if (a !== n) segs.push({ a, b: n, m, k: WALK[t.highway] || 1, wait: total ? crossing / total : 0, steps, z, d: along, private: /^(driveway|parking_aisle|drive-through)$/.test(t.service || '') });
    along += m;
  });
}
/* Plazas can be crossed, not just walked around. */
for (const w of ways) if (w.tags.area === 'yes') {
  const r = w.geometry.slice(0, -1).map(xy), doors = [...new Set(r.map(node))].filter((n) => used.get(n) > 1);
  for (let i = 0; i < doors.length; i++) for (let j = i + 1; j < doors.length; j++) {
    const p = pts[doors[i]], q = pts[doors[j]], m = dist(p, q), n = Math.ceil(m / 2);
    if (m > 1 && Array.from({ length: n - 1 }, (_, k) => (k + 1) / n).every((f) => { const x = [p[0] + f * (q[0] - p[0]), p[1] + f * (q[1] - p[1])]; return inside(x, r) || toRing(x, r) < 0.5; })) segs.push({ a: doors[i], b: doors[j], m, k: 1, wait: 0, steps: isSteps(w.tags), open: true, z: ride([p, q], w.tags), d: 0 });
  }
}

const places = PLACES.map(([id, name, kind, ids, aka = '', levels]) => {
  const els = ids.split(' ').map((i) => { if (!el[i]) throw new Error('missing ' + i + ' ' + name); return el[i]; });
  const shapes = els.flatMap((e) => rings(e)), lv = Math.max(...els.map((e) => parseFloat(e.tags['building:levels']) || 0)) || levels || 4;
  return { id, name, kind, aka, shapes, high: id === 'nippert' ? 14 : UNDERGROUND.has(id) ? 1.5 : kind === 'garage' ? lv * 3.2 : lv * 3.8, way: [] };
});

/* How you get from each building to the footpaths: doors where a path meets the wall, then the nearest paths for a small cost. */
const splits = new Map();
for (const pl of places) {
  const doors = new Set();
  for (const { outer, holes } of pl.shapes) for (const r of [outer, ...holes]) for (const p of r) { const k = p[0].toFixed(2) + ',' + p[1].toFixed(2); if (index.has(k)) doors.add(index.get(k)); }
  const mapped = new Set(raw.filter((e) => e.type === 'node' && e.tags?.entrance).map((e) => { const p = xy(e); return index.get(p[0].toFixed(2) + ',' + p[1].toFixed(2)); }));
  pl.way = [...doors].map((n) => [n, mapped.has(n) ? 0 : 4]);
  pl.doors = doors.size;
  for (const reach of doors.size ? [12] : [30, 60, 110]) {
    const near = [];
    segs.forEach((g, i) => {
      if (g.steps) return;
      const a = pts[g.a], b = pts[g.b]; let best = null;
      for (const { outer } of pl.shapes) for (let k = 0; k < outer.length; k++) {
        const c = outer[k], d = outer[(k + 1) % outer.length];
        for (const [p, q] of [[c, onSeg(c, a, b)], [a, { t: 0, p: onSeg(a, c, d).p, at: a }], [b, { t: 1, p: onSeg(b, c, d).p, at: b }]]) { const m = dist(p, q.p); if (!best || m < best.m) best = { m, t: q.t, on: q.at || q.p }; }
      }
      if (best && best.m <= reach) near.push({ ...best, i });
    });
    const take = [];
    for (const n of near.sort((x, y) => x.m - y.m)) if (take.length < 8 && take.every((t) => dist(t.on, n.on) > 18)) take.push(n);
    for (const n of take) { const id = node(n.on), g = segs[n.i]; if (id !== g.a && id !== g.b) splits.set(n.i, [...(splits.get(n.i) || []), { id, t: n.t }]); pl.way.push([id, (n.m * 1.3) / SPEED + 12]); }
    if (take.length) break;
  }
}
for (const [i, list] of splits) {
  const g = segs[i], stops = [{ id: g.a, t: 0 }, ...list.sort((a, b) => a.t - b.t), { id: g.b, t: 1 }]; g.dead = true;
  for (let k = 1; k < stops.length; k++) { const f = stops[k].t - stops[k - 1].t; if (stops[k].id !== stops[k - 1].id) segs.push({ ...g, dead: false, a: stops[k - 1].id, b: stops[k].id, m: g.m * f, d: g.d + g.m * stops[k - 1].t }); }
}
const live = segs.filter((g) => !g.dead), links = pts.map(() => []);
/* Seconds each way: s is from a to b, and back is from b to a. */
for (const g of live) {
  const n = Math.max(1, Math.ceil(g.m / 3)), step = g.m / n; g.s = g.back = g.wait * g.m;
  if (g.steps) { const up = g.z(g.d + g.m) - g.z(g.d), least = (g.m * g.k) / STAIRS, t = (r) => Math.max(least, r > 0 ? r / RISE.up : -r / RISE.down); g.s += t(up); g.back += t(-up); }
  else for (let i = 0; i < n; i++) { const up = step ? (g.z(g.d + (i + 1) * step) - g.z(g.d + i * step)) / step : 0, flatTime = (step * g.k) / SPEED; g.s += flatTime / onSlope(up); g.back += flatTime / onSlope(-up); }
}
live.forEach((g, i) => { links[g.a].push([g.b, i, g.s]); links[g.b].push([g.a, i, g.back]); });

/* Shortest times from one place to everywhere. */
function reach(from, noSteps) {
  const time = new Float64Array(pts.length).fill(Infinity), via = new Int32Array(pts.length).fill(-1), heap = [];
  const push = (t, n) => { let i = heap.push([t, n]) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; for (let i = 0; ;) { let k = 2 * i + 1; if (k >= heap.length) break; if (k + 1 < heap.length && heap[k + 1][0] < heap[k][0]) k++; if (heap[k][0] >= heap[i][0]) break; [heap[k], heap[i]] = [heap[i], heap[k]]; i = k; } } return top; };
  for (const [n, s] of from.way) if (s < time[n]) { time[n] = s; push(s, n); }
  while (heap.length) { const [t, n] = pop(); if (t > time[n]) continue; for (const [m, i, s] of links[n]) { if (noSteps && live[i].steps) continue; if (t + s < time[m] - 1e-9) { time[m] = t + s; via[m] = i; push(time[m], m); } } }
  return { time, via };
}
/* Keep only the paths that some route between two of these places uses. */
const keep = new Set(), bad = [];
for (const noSteps of [false, true]) for (const a of places) {
  const { time, via } = reach(a, noSteps);
  for (const b of places) if (b !== a) {
    const end = b.way.map(([n, s]) => [time[n] + s, n]).sort((x, y) => x[0] - y[0])[0];
    if (!end || end[0] === Infinity) { bad.push(`${a.name} to ${b.name}${noSteps ? ' without stairs' : ''}`); continue; }
    for (let n = end[1]; via[n] >= 0;) { const g = live[via[n]]; keep.add(g); n = g.a === n ? g.b : g.a; }
  }
}
/* The streets and paths around campus too, so a walk can start from an apartment. Driveways and short dead ends are left out. */
const AREA = { w: -1140, e: 1520, s: -1160, n: 1160 }, within = ([x, y]) => x > AREA.w && x < AREA.e && y > AREA.s && y < AREA.n;
const joined = reach(places[0], false).time, more = new Set(live.filter((g) => !keep.has(g) && !g.open && !g.private && joined[g.a] < Infinity && within(pts[g.a]) && within(pts[g.b])));
for (let cut = true; cut;) {
  cut = false; const deg = new Map(); for (const g of [...keep, ...more]) for (const n of [g.a, g.b]) deg.set(n, [...(deg.get(n) || []), g]);
  for (const [n, list] of deg) if (list.length === 1 && more.has(list[0])) {
    const run = []; let g = list[0], c = n, m = 0;
    for (;;) { run.push(g); m += g.m; c = g.a === c ? g.b : g.a; const on = deg.get(c); if (on.length !== 2) break; g = on.find((x) => x !== g); if (!g || !more.has(g) || run.includes(g)) break; }
    if (m < 30) { run.forEach((x) => more.delete(x)); cut = true; }
  }
}
/* Join runs of path with no junction into one line. */
const stay = new Set(places.flatMap((p) => p.way.map(([n]) => n))), at = new Map();
for (const g of [...keep, ...more]) for (const n of [g.a, g.b]) at.set(n, [...(at.get(n) || []), g]);
const junction = (n) => stay.has(n) || at.get(n).length !== 2 || at.get(n)[0].steps !== at.get(n)[1].steps || !at.get(n)[0].open !== !at.get(n)[1].open || more.has(at.get(n)[0]) !== more.has(at.get(n)[1]);
const lines = [], done = new Set();
for (const n of at.keys()) if (junction(n)) for (const first of at.get(n)) if (!done.has(first)) {
  const line = [pts[n]]; let g = first, c = n, m = 0, s = 0, back = 0; const zs = [];
  for (;;) { const on = g.a === c, k = Math.max(1, Math.ceil(g.m / 3)); done.add(g); m += g.m; s += on ? g.s : g.back; back += on ? g.back : g.s; for (let i = 0; i <= k; i++) zs.push(g.z(g.d + g.m * (on ? i / k : 1 - i / k))); c = on ? g.b : g.a; line.push(pts[c]); if (junction(c)) break; g = at.get(c).find((x) => x !== g); }
  /* Climb and drop, ignoring bumps under 30 cm. */
  let last = zs[0], up = 0, down = 0; zs.forEach((z, i) => { if (Math.abs(z - last) >= 0.3 || i === zs.length - 1) { if (z > last) up += z - last; else down += last - z; last = z; } });
  lines.push({ a: n, b: c, m, s, back, up, down, steps: first.steps, open: first.open, more: more.has(first), line: simplify(line, more.has(first) ? 1.5 : 0.8) });
}
const ends = new Set(lines.flatMap((l) => [l.a, l.b])), num = new Map([...ends].map((n, i) => [n, i]));

/* ---------- the rest of the picture ---------- */
const q = (v) => Math.round(v * 2), flat = (r) => r.flatMap(([x, y]) => [q(x), q(y)]); /* half meters */
const zones = [WEST, EAST].map((i) => el[i].geometry.map(xy)), near = (p, d) => zones.some((z) => inside(p, z) || toRing(p, z) < d);
const mine = new Set(PLACES.flatMap((p) => p[3].split(' '))), mid = (r) => [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length];
const around = raw.filter((e) => e.tags?.building && !mine.has(e.type[0] + e.id) && e.tags.building !== 'roof' && (e.geometry || e.members?.some((m) => m.role === 'outer' && m.geometry)))
  .flatMap((e) => rings(e).map((r) => ({ r: simplifyRing(r.outer, near(mid(r.outer), 90) ? 1.8 : 2.5), h: Math.min(60, (parseFloat(e.tags['building:levels']) || 2.5) * 3.4) })))
  .filter((b) => b.r.length > 2 && Math.abs(area(b.r)) > 70 && within(mid(b.r)) && !places.some((p) => p.shapes.some((s) => inside(mid(b.r), s.outer))));
const roads = raw.filter((e) => /^(primary|secondary|tertiary|residential|unclassified)$/.test(e.tags?.highway || '')).map((e) => ({ name: e.tags.name || '', big: /^(primary|secondary)$/.test(e.tags.highway), line: simplify(e.geometry.map(xy), 1.2) })).filter((r) => r.line.some(within));
const fields = raw.filter((e) => e.type === 'way' && /^(pitch|park)$/.test(e.tags?.leisure || '')).map((e) => simplifyRing(e.geometry.slice(0, -1).map(xy), 1.2)).filter((r) => r.length > 2 && near(mid(r), 60));
const plazas = ways.filter((w) => w.tags.area === 'yes').map((w) => simplifyRing(w.geometry.slice(0, -1).map(xy), 0.8)).filter((r) => r.length > 2 && near(mid(r), 60));
/* Ground heights for the picture: every 20 meters from the southwest corner, row by row. Each is two base-36 digits of decimeters above `low`. */
const GRID = { x: -1180, y: -1200, step: 20, w: 138, h: 121, low: 155 };
let ground = '';
for (let j = 0; j < GRID.h; j++) for (let i = 0; i < GRID.w; i++) {
  let s = 0, n = 0; for (const u of [-6, 0, 6]) for (const v of [-6, 0, 6]) { s += height([GRID.x + i * GRID.step + u, GRID.y + j * GRID.step + v]); n++; }
  const d = Math.round((s / n - GRID.low) * 10); if (d < 0 || d > 1295) throw new Error('height out of range'); ground += d.toString(36).padStart(2, '0');
}
/* from, to, tenths of a second, meters, 1 for stairs or 2 for crossing an open plaza, tenths of a second going back, decimeters up, decimeters down, then the points between */
const pathRow = (l) => [num.get(l.a), num.get(l.b), Math.round(l.s * 10), Math.round(l.m), l.steps ? 1 : l.open ? 2 : 0, Math.round(l.back * 10), Math.round(l.up * 10), Math.round(l.down * 10), ...flat(l.line.slice(1, -1))];
const data = {
  places: places.map((p) => ({ id: p.id, name: p.name, kind: p.kind, ...(p.aka ? { aka: p.aka.split(',') } : {}), h: +p.high.toFixed(1), shapes: p.shapes.map((s) => flat(oneRing(s, 0.7))),
    way: [...p.way.filter(([n]) => num.has(n)).reduce((m, [n, s]) => m.set(num.get(n), Math.min(m.get(num.get(n)) ?? 1e9, Math.round(s))), new Map())].flat() })),
  nodes: flat([...ends].map((n) => pts[n])),
  /* `streets` are only for walks to and from an apartment */
  paths: lines.filter((l) => !l.more).map(pathRow), streets: lines.filter((l) => l.more).map(pathRow),
  around: around.map((b) => [Math.round(b.h), ...flat(b.r)]), roads: roads.map((r) => [r.big ? 1 : 0, r.name, ...flat(r.line)]), fields: fields.map(flat), plazas: plazas.map(flat), ground: { ...GRID, z: ground }
};
const text = `/* Made by tools/build-campus.js. Map data © OpenStreetMap contributors, ODbL: https://www.openstreetmap.org/copyright. Heights from the US Geological Survey 3D Elevation Program. */\nwindow.CAMPUS_DATA = ${JSON.stringify(data)};\n`;
fs.writeFileSync(process.argv[4], text);
console.log(`${places.length} places, ${data.paths.length} paths, ${data.streets.length} streets, ${ends.size} junctions, ${around.length} other buildings, ${roads.length} roads, ${fields.length} fields, ${Math.round(text.length / 1024)} KB`);
console.log('No mapped door:', places.filter((p) => !p.doors).map((p) => `${p.name} (${Math.min(...p.way.map((w) => w[1])).toFixed(0)} s)`).join(', '));
console.log('No route:', bad.length ? bad.length + ' ' + bad.slice(0, 5).join('; ') : 'none');
