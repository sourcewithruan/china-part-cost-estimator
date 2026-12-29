// Flat geometry: DXF reading, loop building, hole detection, blank size.
// All lengths in millimetres after scaling. No network, no file system.

export const INCH = 25.4;
const D2R = Math.PI / 180;
const ARC_STEP = 2 * D2R; // sampling step for display and area
const hyp = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export class ReadError extends Error {
  constructor(code, data) {
    super(code);
    this.code = code;
    this.data = data || {};
  }
}

/* ---------- entities to polylines with exact length ---------- */

function arcPoints(cx, cy, r, a0, sweep) {
  const n = Math.max(2, Math.ceil(Math.abs(sweep) / ARC_STEP));
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + (sweep * i) / n;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return pts;
}

function bulgeArc(p, q, b) {
  // DXF bulge = tan(sweep / 4)
  const sweep = 4 * Math.atan(b),
    d = hyp(p, q);
  if (d === 0) return null;
  const r = d / (2 * Math.sin(Math.abs(sweep) / 2));
  const mx = (p[0] + q[0]) / 2,
    my = (p[1] + q[1]) / 2;
  const h = d / 2 / Math.tan(sweep / 2);
  const cx = mx - ((q[1] - p[1]) / d) * h,
    cy = my + ((q[0] - p[0]) / d) * h;
  const pts = arcPoints(cx, cy, r, Math.atan2(p[1] - cy, p[0] - cx), sweep);
  pts[0] = p.slice(0, 2);
  pts[pts.length - 1] = q.slice(0, 2);
  return { pts, len: Math.abs(sweep) * r };
}

// Own limits. They keep a drawing of a few hundred bytes from filling the memory with copies.
export const MAX_CURVES = 20000,
  MAX_POINTS = 2e6;
const tooMany = (n, max) => {
  throw new ReadError('too-many', { n, max });
};
function polyline(verts, closed) {
  const pts = [];
  let len = 0;
  const n = verts.length,
    m = closed ? n : n - 1;
  if (!n) return null;
  pts.push(verts[0].slice(0, 2));
  for (let i = 0; i < m; i++) {
    const p = verts[i],
      q = verts[(i + 1) % n],
      b = p[2] || 0;
    if (Math.abs(b) > 1e-9) {
      const a = bulgeArc(p, q, b);
      if (a) {
        pts.push(...a.pts.slice(1));
        len += a.len;
        if (pts.length > MAX_POINTS) tooMany(pts.length, MAX_POINTS);
      }
    } else {
      if (hyp(p, q) > 0) {
        pts.push(q.slice(0, 2));
        len += hyp(p, q);
      }
    }
  }
  return { pts, len };
}

function splinePoints(deg, knots, ctrl, weights) {
  const n = ctrl.length;
  if (n < 2) return ctrl;
  if (knots.length !== n + deg + 1 || deg > 25 || deg < 1) return ctrl;
  const w = weights.length === n ? weights : ctrl.map(() => 1);
  const at = (t) => {
    let k = deg;
    while (k < n - 1 && t >= knots[k + 1]) k++;
    const d = [];
    for (let j = 0; j <= deg; j++) {
      const i = j + k - deg;
      d.push([ctrl[i][0] * w[i], ctrl[i][1] * w[i], w[i]]);
    }
    for (let r = 1; r <= deg; r++)
      for (let j = deg; j >= r; j--) {
        const i = j + k - deg,
          den = knots[i + deg - r + 1] - knots[i],
          a = den ? (t - knots[i]) / den : 0;
        for (let c = 0; c < 3; c++) d[j][c] = (1 - a) * d[j - 1][c] + a * d[j][c];
      }
    return [d[deg][0] / d[deg][2], d[deg][1] / d[deg][2]];
  };
  const pts = [],
    lo = knots[deg],
    hi = knots[n],
    steps = Math.min(2000, Math.max(24, (n - deg) * 24));
  for (let i = 0; i <= steps; i++) pts.push(at(lo + ((hi - lo) * i) / steps));
  return pts;
}

const plen = (pts) => {
  let s = 0;
  for (let i = 1; i < pts.length; i++) s += hyp(pts[i - 1], pts[i]);
  return s;
};

/* ---------- DXF text to entities ---------- */

function pairs(text) {
  const L = text.split(/\r\n|\r|\n/),
    out = [];
  for (let i = 0; i + 1 < L.length; i += 2) {
    const c = parseInt(L[i].trim(), 10);
    if (!Number.isFinite(c)) throw new ReadError('dxf-format', { line: i + 1 });
    out.push([c, L[i + 1].trim()]);
  }
  return out;
}

const NOTE_TYPES = new Set([
  'TEXT',
  'MTEXT',
  'DIMENSION',
  'LEADER',
  'MULTILEADER',
  'HATCH',
  'POINT',
  'ATTRIB',
  'ATTDEF',
  'SOLID',
  'VIEWPORT',
  'IMAGE',
  'WIPEOUT',
  'TOLERANCE',
  'ACAD_TABLE',
  'XLINE',
  'RAY',
]);
// Whole words only for the short ones: "pli" also sits in "splines" and "kant" in "Innenkanten".
// Layer names are read by whole words: MANIFOLD is no fold and BENCHMARK is no mark. A word ends at a sign, a digit, or a capital after a small letter.
const wordsOf = (n) =>
    String(n)
      .split(/[^\p{L}]+|(?<=\p{Ll})(?=\p{Lu})/u)
      .filter(Boolean),
  byWord = (re, zh) => ({ test: (n) => wordsOf(n).some((w) => re.test(w)) || zh.test(n) });
export const BEND_NAME = byWord(
  /^(bend|fold)(s|ing|ed|lines?|up|down|extents?|zones?|limits?|tangents?)?$|^(bieg(e|ung)|abkant)|^(kant|kantung|kantlinien?|pli|plis|pliage)$|^(falt|knick)(ung|linien?|kanten?)?$/i,
  /折|弯/,
);
export const ZONE_NAME = /extent|tangent|zone|bereich|limit|切线|范围|区域/i,
  TANGENT = /tangent|切线/i; // the edges of a bend, not the bend itself
export const SKIP_NAME = byWord(
  /^(dims?|dimensions?|texts?|notes?|title|titles|titleblock|borders?|frames?|defpoints|cent(er|re)s?(lines?|marks?)?|axis|hidden(lines?)?|engrav(e|ed|ing)s?|etch(ed|ing)?|marks?|markings?|construction(lines?)?)$/i,
  /标注|图框|中心|文字|刻/,
);

// Layers that speak of bends and hold none: notes about them, relief cuts, and areas that stay flat.
const NOTE_WORD = byWord(
    /^biege\p{L}*(texte?|infos?|tabellen?|bemerkung(en)?|notiz(en)?|beschriftung(en)?|hinweise?)$|^(no|non|not|dont|never|without|kein|keine|nicht|ohne|sans|notes?|texts?|labels?|tables?|info|infos|dims?|dimensions?|arrows?|symbols?|remarks?|comments?|annotations?|allowances?|deductions?|directions?)$/iu,
    /文字|说明|标注|注释|备注|尺寸|表(?!面)|箭头|([无不非勿禁]|禁止)[折弯]/,
  ),
  RELIEF_WORD = byWord(
    /^(reliefs?|notch(es)?|slots?|cut|cuts|cutouts?|cutting|holes?|openings?|windows?|fenster)$|(freistellung|aussparung|entlastung|öffnung)(en)?$|ausschnitte?$/i,
    /止裂|缺口|开口|开孔|开窗|窗口|工艺[槽孔]|避位|切割/,
  );
// Names that can only mean an opening. CUT or SLOT can also hold the outline or the lines of a tray.
const OPENING_NAME = byWord(/^(cutouts?|openings?|windows?|fenster)$|(aussparung|öffnung)(en)?$|ausschnitte?$/i, /开口|开孔|开窗|窗/);
// Words left out before a name is read: "not cut" in its many forms, "no text", a number such as "No. 1", and notes that are joined to the bends by "and", "with" or a sign.
// "Bend lines - no cut" holds bends: the words that say it is not cut are left out. A "no" counts only right before the word for a bend, and "bend lines" stay bend lines after a word like "note".
const NOT_CUT =
  /(?<![a-z])(do[\s_-]*)?(not|no|non|don['’]?t|never|without|nicht|keine?|ohne)[\s_-]*((to|be|for|a|any|zu|laser)[\s_-]*)*(cuts?|cutting|cut[\s_-]?outs?|schneiden|schnitt)(?![a-z])|(禁止|严禁|[不无免勿别非])(需要?|用|要|可以?|能|得|必|参与|做|激光)*切[割断穿]?|切割?时[^\s]{0,2}关闭?/gi;
const NOTES = '(notes?|texts?|labels?|tables?|infos?|dims?|dimensions?|arrows?|symbols?|remarks?|comments?|annotations?|marks?)',
  NO_NOTE = new RegExp(
    `(?<![a-z])(no|not|without|kein|keine|ohne|sans)[\\s_-]+${NOTES}(?![a-z])|(无|没有|不含|不带)(文字|说明|标注|注释|备注)`,
    'gi',
  ),
  NUMBER = /(?<![a-z])n[ro][\s._-]*\d+/gi,
  WITH_NOTE = new RegExp(
    `(?<=(bend|fold|bieg|abkant|kant|falt|knick)[a-z]*([\\s_-]*(lines?|linien?|up|down))*[\\s_-]*)(&|\\+|,|(?<![a-z])(and|und|with|mit|et)(?![a-z]))[\\s_-]*${NOTES}(?![a-z])|(?<=[折弯]线?)[、+和及与带含](文字|说明|标注|注释|备注)`,
    'gi',
  );
const NEGATION = /^(no|non|not|dont|never|without|kein|keine|nicht|ohne|sans)$/i,
  BEND_WORD = /^(bend|fold|bieg|abkant|kant|pli|falt|knick)/i,
  LINE_WORD = /^(lines?|linien?|lignes?)$|lines?$|linien?$/i;
const noteOn = (n) => {
  const w = wordsOf(n),
    k = w.findIndex((x) => BEND_WORD.test(x));
  if (k < 0 || !NOTE_WORD.test(n)) return NOTE_WORD.test(n);
  if (k > 0 && NEGATION.test(w[k - 1])) return true;
  const line = LINE_WORD.test(w[k]) || LINE_WORD.test(w[k + 1] || ''),
    rest = line ? w.slice(k + 1) : w.filter((x) => !NEGATION.test(x));
  return rest.some((x) => NOTE_WORD.test(x) && !NEGATION.test(x));
};
const nameOf = (name) =>
  String(name)
    .replace(/(?<![a-z])don['’]t(?![a-z])/gi, 'dont')
    .replace(NOT_CUT, ' ')
    .replace(NO_NOTE, ' ')
    .replace(NUMBER, ' ')
    .replace(WITH_NOTE, ' ');
const roleOf = (name) => {
  const n = nameOf(name);
  return ZONE_NAME.test(n) && (BEND_NAME.test(n) || TANGENT.test(n))
    ? 'skip'
    : BEND_NAME.test(n)
      ? noteOn(n)
        ? 'skip'
        : RELIEF_WORD.test(n)
          ? 'cut'
          : 'bend'
      : SKIP_NAME.test(n)
        ? 'skip'
        : 'cut';
};
// A name that speaks of bends and of openings, such as WINDOW_FRAME_BEND: its closed shapes are cut, its straight lines from edge to edge are bends.
const bothOf = (name) => {
  const n = nameOf(name);
  return roleOf(name) === 'cut' && BEND_NAME.test(n) && RELIEF_WORD.test(n);
};

export function parseDXF(text) {
  if (!text || !text.trim()) throw new ReadError('empty');
  if (text.startsWith('AutoCAD Binary DXF')) throw new ReadError('dxf-binary');
  if (/^AC10\d\d/.test(text)) throw new ReadError('dwg');
  if (!/SECTION/.test(text) || !/ENTITIES/.test(text)) throw new ReadError('dxf-format');
  const P = pairs(text);
  let insunits = null;
  const blocks = {},
    top = [];
  let i = 0,
    section = null,
    block = null;
  while (i < P.length) {
    const [c, v] = P[i];
    if (c === 9 && v === '$INSUNITS') {
      insunits = parseInt(P[i + 1]?.[1], 10);
      i += 2;
      continue;
    }
    if (c !== 0) {
      i++;
      continue;
    }
    if (v === 'SECTION') {
      section = P[i + 1]?.[1];
      i += 2;
      continue;
    }
    if (v === 'ENDSEC') {
      section = null;
      i++;
      continue;
    }
    if (section !== 'ENTITIES' && section !== 'BLOCKS') {
      i++;
      continue;
    }
    let j = i + 1;
    const g = [];
    while (j < P.length && P[j][0] !== 0) g.push(P[j++]);
    const e = {
      type: v,
      g,
      get: (code, d) => {
        const f = g.find((x) => x[0] === code);
        return f ? f[1] : d;
      },
      num: (code, d = 0) => {
        const f = g.find((x) => x[0] === code);
        return f ? parseFloat(f[1]) : d;
      },
    };
    e.layer = e.get(8, '0');
    e.ltype = e.get(6, '');
    if (v === 'POLYLINE') {
      e.verts = [];
      while (j < P.length && P[j][1] !== 'SEQEND') {
        if (P[j][0] === 0 && P[j][1] === 'VERTEX') {
          const o = {};
          j++;
          while (j < P.length && P[j][0] !== 0) {
            o[P[j][0]] ??= parseFloat(P[j][1]);
            j++;
          }
          if (!((o[70] || 0) & 16)) e.verts.push([o[10] || 0, o[20] || 0, o[42] || 0]);
        } else j++;
      }
      j++;
      while (j < P.length && P[j][0] !== 0) j++;
    }
    if (section === 'BLOCKS') {
      if (v === 'BLOCK') {
        block = { base: [e.num(10), e.num(20)], ents: [] };
        blocks[e.get(2, '')] = block;
      } else if (v === 'ENDBLK') block = null;
      else if (block) block.ents.push(e);
    } else top.push(e);
    i = j;
  }
  // Copies are counted before one line is drawn.
  const memo = new Map(),
    sum = (list, depth) => list.reduce((a, e) => a + (e.type === 'INSERT' ? copies(e, depth) : 1), 0),
    copies = (e, depth) => {
      const b = blocks[e.get(2, '')];
      if (!b || depth > 8) return 0;
      const k = depth + '|' + e.get(2, '');
      if (!memo.has(k)) {
        memo.set(k, 0);
        memo.set(k, sum(b.ents, depth + 1));
      }
      return memo.get(k) * Math.max(1, e.num(70, 1) || 1) * Math.max(1, e.num(71, 1) || 1);
    },
    total = sum(top, 0);
  if (!(total <= MAX_CURVES)) tooMany(total, MAX_CURVES);
  const curves = [],
    skipped = {};
  let points = 0;
  const turn = (d) => {
    const t = 2 * Math.PI,
      r = ((d % t) + t) % t;
    return r > 1e-9 ? r : t;
  };
  const id = (p) => p;
  const emit = (e, tf, sc, layer) => {
    let c = null,
      circle = null;
    const flip = e.num(230, 1) < 0 ? (p) => [-p[0], p[1]] : id; // mirrored extrusion direction
    switch (e.type) {
      case 'LINE': {
        const p = [e.num(10), e.num(20)],
          q = [e.num(11), e.num(21)];
        if (hyp(p, q) > 0) c = { pts: [p, q], len: hyp(p, q) };
        break;
      }
      case 'CIRCLE': {
        const r = e.num(40);
        if (r > 0) {
          c = { pts: arcPoints(e.num(10), e.num(20), r, 0, 2 * Math.PI), len: 2 * Math.PI * r };
          circle = r;
        }
        break;
      }
      case 'ARC': {
        const r = e.num(40),
          a = e.num(50) * D2R;
        const s = turn((e.num(51) - e.num(50)) * D2R);
        if (r > 0) c = { pts: arcPoints(e.num(10), e.num(20), r, a, s), len: r * s };
        break;
      }
      case 'ELLIPSE': {
        const cx = e.num(10),
          cy = e.num(20),
          ax = e.num(11),
          ay = e.num(21),
          k = e.num(40, 1),
          t0 = e.num(41, 0);
        const t1 = t0 + turn(e.num(42, 2 * Math.PI) - t0);
        const pts = [];
        const n = Math.max(8, Math.ceil((t1 - t0) / ARC_STEP));
        for (let q = 0; q <= n; q++) {
          const t = t0 + ((t1 - t0) * q) / n,
            C = Math.cos(t),
            S = Math.sin(t);
          pts.push([cx + ax * C - ay * k * S, cy + ay * C + ax * k * S]);
        }
        c = { pts, len: plen(pts) };
        break;
      }
      case 'LWPOLYLINE': {
        const vs = [];
        let cur = null;
        for (const [code, val] of e.g) {
          if (code === 10) {
            cur = [parseFloat(val), 0, 0];
            vs.push(cur);
          } else if (code === 20 && cur) cur[1] = parseFloat(val);
          else if (code === 42 && cur) cur[2] = parseFloat(val);
        }
        c = polyline(vs, (parseInt(e.get(70, '0'), 10) & 1) === 1);
        break;
      }
      case 'POLYLINE':
        c = polyline(e.verts, (parseInt(e.get(70, '0'), 10) & 1) === 1);
        break;
      case 'SPLINE': {
        const deg = e.num(71, 3),
          kn = [],
          w = [],
          cp = [],
          fp = [];
        let cur = null;
        for (const [code, val] of e.g) {
          const x = parseFloat(val);
          if (code === 40) kn.push(x);
          else if (code === 41) w.push(x);
          else if (code === 10) {
            cur = [x, 0];
            cp.push(cur);
          } else if (code === 11) {
            cur = [x, 0];
            fp.push(cur);
          } else if ((code === 20 || code === 21) && cur) cur[1] = x;
        }
        const pts = cp.length >= 2 ? splinePoints(deg, kn, cp, w) : fp;
        if (pts.length > 1) c = { pts, len: plen(pts) };
        break;
      }
      case 'INSERT': {
        const b = blocks[e.get(2, '')];
        if (!b || sc.depth > 8) return;
        const sx = e.num(41, 1) || 1,
          sy = e.num(42, 1) || 1,
          a = e.num(50, 0) * D2R,
          ox = e.num(10),
          oy = e.num(20),
          C = Math.cos(a),
          S = Math.sin(a);
        const cols = Math.max(1, e.num(70, 1)),
          rows = Math.max(1, e.num(71, 1)),
          dc = e.num(44, 0),
          dr = e.num(45, 0);
        for (let ci = 0; ci < cols; ci++)
          for (let ri = 0; ri < rows; ri++) {
            const f = (p) => {
              const x = (p[0] - b.base[0]) * sx + ci * dc,
                y = (p[1] - b.base[1]) * sy + ri * dr;
              return tf([ox + x * C - y * S, oy + x * S + y * C]);
            };
            for (const q of b.ents)
              emit(
                q,
                f,
                { s: sc.s * Math.abs(sx), even: sc.even && Math.abs(Math.abs(sx) - Math.abs(sy)) < 1e-9, depth: sc.depth + 1 },
                q.layer === '0' ? e.layer : q.layer,
              );
          }
        return;
      }
      default:
        skipped[e.type] = (skipped[e.type] || 0) + 1;
        return;
    }
    if (!c || c.pts.length < 2) return;
    const pts = c.pts.map((p) => tf(flip(p)));
    points += pts.length;
    if (points > MAX_POINTS) tooMany(points, MAX_POINTS);
    if (!pts.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])) || !Number.isFinite(c.len)) {
      skipped['not a number'] = (skipped['not a number'] || 0) + 1;
      return;
    }
    curves.push({ pts, len: sc.even ? c.len * sc.s : plen(pts), layer, ltype: e.ltype, circle: circle && sc.even ? circle * sc.s : null });
  };
  for (const e of top) if (e.num(67, 0) !== 1) emit(e, id, { s: 1, even: true, depth: 0 }, e.layer);
  if (!curves.length) throw new ReadError('no-geometry', { skipped });
  const layers = [...new Set(curves.map((c) => c.layer))].map((n) => ({
    name: n,
    count: curves.filter((c) => c.layer === n).length,
    role: roleOf(n),
    ...(bothOf(n) ? { both: true } : {}),
  }));
  if (!layers.some((l) => l.role === 'cut')) for (const l of layers) if (l.role === 'skip') l.role = 'cut';
  const U = { 1: INCH, 2: 304.8, 4: 1, 5: 10, 6: 1000 };
  return { curves, layers, insunits, unit: U[insunits] ? insunits : null, unitScale: U[insunits] || null, skipped };
}

/* ---------- curves to closed loops to parts ---------- */

const bboxOf = (pts) => {
  let a = Infinity,
    b = Infinity,
    c = -Infinity,
    d = -Infinity;
  for (const [x, y] of pts) {
    if (x < a) a = x;
    if (y < b) b = y;
    if (x > c) c = x;
    if (y > d) d = y;
  }
  return [a, b, c, d];
};
export const signedArea = (pts) => {
  let s = 0;
  for (let i = 0, n = pts.length; i < n; i++) {
    const p = pts[i],
      q = pts[(i + 1) % n];
    s += p[0] * q[1] - q[0] * p[1];
  }
  return s / 2;
};
const inside = (p, poly) => {
  let r = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i],
      b = poly[j];
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) r = !r;
  }
  return r;
};

function dedupe(curves, tol) {
  const seen = new Map(),
    out = [];
  let dup = 0,
    dupLen = 0;
  const k = (v) => Math.round(v / tol);
  for (const c of curves) {
    const a = c.pts[0],
      b = c.pts[c.pts.length - 1],
      m = c.pts[c.pts.length >> 1],
      n = c.pts.length;
    let key;
    if (c.circle) {
      const bb = bboxOf(c.pts);
      key = 'c' + [k((bb[0] + bb[2]) / 2), k((bb[1] + bb[3]) / 2), k(c.circle)];
    } else {
      const s1 = [k(a[0]), k(a[1])],
        s2 = [k(b[0]), k(b[1])];
      const [u, v] = (s1[0] - s2[0] || s1[1] - s2[1]) <= 0 ? [s1, s2] : [s2, s1];
      key = [u, v, n === 2 ? '' : [k(m[0] * 0.1), k(m[1] * 0.1)], k(c.len)].join('|');
    }
    if (seen.has(key)) {
      dup++;
      dupLen += c.len;
      continue;
    }
    seen.set(key, 1);
    out.push(c);
  }
  return { out, dup, dupLen };
}

export function buildLoops(curves, tol = 0.05) {
  const loops = [],
    open = [],
    used = new Uint8Array(curves.length);
  const cell = tol * 4,
    grid = new Map();
  const key = (x, y) => Math.floor(x / cell) + ',' + Math.floor(y / cell);
  curves.forEach((c, i) => {
    const a = c.pts[0],
      b = c.pts[c.pts.length - 1];
    if (hyp(a, b) <= tol && c.len > tol * 4) {
      used[i] = 1;
      loops.push({ pts: c.pts.slice(0, -1), len: c.len, circle: c.circle });
      return;
    }
    for (const [e, p] of [
      [0, a],
      [1, b],
    ]) {
      const q = key(...p);
      if (!grid.has(q)) grid.set(q, []);
      grid.get(q).push([i, e, p]);
    }
  });
  const near = (p, self) => {
    let best = null,
      bd = tol;
    const gx = Math.floor(p[0] / cell),
      gy = Math.floor(p[1] / cell);
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (const h of grid.get(gx + dx + ',' + (gy + dy)) || []) {
          if (used[h[0]] || h[0] === self) continue;
          const d = hyp(p, h[2]);
          if (d <= bd) {
            bd = d;
            best = h;
          }
        }
    return best;
  };
  for (let i = 0; i < curves.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    let pts = curves[i].pts.slice(),
      len = curves[i].len,
      closed = false;
    for (const end of [1, 0]) {
      while (!closed) {
        const tip = end ? pts[pts.length - 1] : pts[0];
        if (pts.length > 2 && hyp(pts[0], pts[pts.length - 1]) <= tol) {
          closed = true;
          break;
        }
        const h = near(tip, -1);
        if (!h) break;
        used[h[0]] = 1;
        const c = curves[h[0]];
        len += c.len;
        let q = c.pts;
        if (end ? h[1] === 1 : h[1] === 0) q = q.slice().reverse();
        pts = end ? pts.concat(q.slice(1)) : q.slice(0, -1).concat(pts);
      }
    }
    if (pts.length > 2 && hyp(pts[0], pts[pts.length - 1]) <= tol) loops.push({ pts: pts.slice(0, -1), len, circle: null });
    else open.push({ pts, len, gap: hyp(pts[0], pts[pts.length - 1]) });
  }
  return { loops, open };
}

// Lines that hang loose at one end (centre lines, extension lines, an outline with a gap) are set aside,
// so that they cannot pull a closed outline open where they touch a corner.
export function splitLoose(curves, tol = 0.05) {
  const n = curves.length,
    cell = tol * 4,
    grid = new Map(),
    key = (x, y) => x + ',' + y,
    at = (p) => [Math.floor(p[0] / cell), Math.floor(p[1] / cell)];
  const ends = curves.map((c) => [c.pts[0], c.pts[c.pts.length - 1]]),
    self = curves.map((c, i) => hyp(...ends[i]) <= tol && c.len > tol * 4),
    live = new Uint8Array(n).fill(1);
  ends.forEach((e, i) => {
    if (!self[i])
      e.forEach((p, k) => {
        const q = key(...at(p));
        if (!grid.has(q)) grid.set(q, []);
        grid.get(q).push([i, k, p]);
      });
  });
  const nb = ends.map((e, i) =>
    self[i]
      ? null
      : e.map((p, k) => {
          const [x, y] = at(p),
            o = [];
          for (let a = -1; a <= 1; a++)
            for (let b = -1; b <= 1; b++)
              for (const h of grid.get(key(x + a, y + b)) || []) if ((h[0] !== i || h[1] !== k) && hyp(p, h[2]) <= tol) o.push(h[0]);
          return o;
        }),
  );
  const queue = curves.map((_, i) => i).filter((i) => !self[i]);
  while (queue.length) {
    const i = queue.pop();
    if (!live[i] || nb[i].every((o) => o.some((j) => live[j]))) continue;
    live[i] = 0;
    for (const o of nb[i]) for (const j of o) if (live[j]) queue.push(j);
  }
  return { core: curves.filter((_, i) => live[i]), loose: curves.filter((_, i) => !live[i]) };
}

// The free ends of open curves, paired with the nearest other end: where the gaps are.
function gapsAt(open, scale) {
  const E = open
      .flatMap((o, i) => [
        [i, o.pts[0]],
        [i, o.pts[o.pts.length - 1]],
      ])
      .slice(0, 400),
    used = new Set(),
    out = [];
  const all = [];
  for (let i = 0; i < E.length; i++) for (let k = i + 1; k < E.length; k++) all.push([hyp(E[i][1], E[k][1]), i, k]);
  for (const [d, i, k] of all.sort((a, b) => a[0] - b[0])) {
    if (used.has(i) || used.has(k) || (E[i][0] === E[k][0] && open.length > 1 && hyp(open[E[i][0]].pts[0], open[E[i][0]].pts.at(-1)) > 5))
      continue;
    used.add(i);
    used.add(k);
    if (d > 0.05) out.push({ mm: d, from: E[i][1].map((v) => v / scale), to: E[k][1].map((v) => v / scale) });
    if (out.length === 3) break;
  }
  return out;
}
// Smallest gap size that closes at least one loop of the wanted kind, up to 5 mm.
function closable(open, want) {
  for (const t of [0.1, 0.2, 0.5, 1, 2, 3, 5]) {
    const hit = buildLoops(
      open.map((o) => ({ pts: o.pts, len: o.len })),
      t * 1.0001,
    ).loops.filter((l) => want(l.pts));
    if (hit.length) {
      const one = open.filter((o) => o.gap <= t && want(o.pts)).map((o) => o.gap);
      return { n: hit.length, mm: one.length === hit.length ? Math.max(...one) : t };
    }
  }
  return null;
}

// Circles on one centre inside a part are a thread or a countersink: only the smallest is cut.
function holeMarks(loops) {
  const c = [];
  loops.forEach((l, i) => {
    const d = circleOf(l);
    if (d) {
      const b = bboxOf(l.pts);
      c.push({ i, d, x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2, b });
    }
  });
  c.sort((a, b) => a.d - b.d);
  const drop = new Set(),
    done = new Set();
  let n = 0;
  for (const a of c) {
    if (done.has(a.i)) continue;
    const g = c.filter((o) => !done.has(o.i) && o.d >= a.d && Math.hypot(o.x - a.x, o.y - a.y) < 0.1);
    g.forEach((o) => done.add(o.i));
    if (g.length < 2) continue;
    const big = g[g.length - 1],
      ids = new Set(g.map((o) => o.i));
    if (big.d > 40 || a.d < 0.25 * big.d) continue;
    if (
      !loops.some(
        (l, i) => !ids.has(i) && inside([big.x, big.y], l.pts) && inside([big.b[0], big.y], l.pts) && inside([big.b[2], big.y], l.pts),
      )
    )
      continue;
    n++;
    for (const o of g) if (o !== a) drop.add(o.i);
  }
  return { loops: loops.filter((_, i) => !drop.has(i)), n };
}

function circleOf(l) {
  if (l.circle) return 2 * l.circle;
  const b = bboxOf(l.pts),
    w = b[2] - b[0],
    h = b[3] - b[1];
  if (Math.abs(w - h) > 0.01 * Math.max(w, h) || l.pts.length < 12) return null;
  const c = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2],
    r = (w + h) / 4;
  return l.pts.every((p) => Math.abs(hyp(p, c) - r) < 0.01 * r) ? 2 * r : null;
}

export function finishLoop(l) {
  const a = Math.abs(l.areaExact ?? signedArea(l.pts)),
    d = circleOf(l),
    b = bboxOf(l.pts);
  return { pts: l.pts, len: l.len, area: d ? (Math.PI * d * d) / 4 : a, d, bb: b, c: [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2] };
}

export function minRect(pts) {
  // smallest enclosing rectangle over hull directions
  const s = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (q) => {
    const h = [];
    for (const p of q) {
      while (h.length > 1 && cr(h[h.length - 2], h[h.length - 1], p) <= 1e-12) h.pop();
      h.push(p);
    }
    h.pop();
    return h;
  };
  const H = half(s).concat(half(s.slice().reverse()));
  let best = null;
  for (let i = 0; i < H.length; i++) {
    const p = H[i],
      q = H[(i + 1) % H.length],
      L = hyp(p, q);
    if (L < 1e-9) continue;
    const u = [(q[0] - p[0]) / L, (q[1] - p[1]) / L];
    let a = Infinity,
      b = -Infinity,
      c = Infinity,
      d = -Infinity;
    for (const h of H) {
      const x = h[0] * u[0] + h[1] * u[1],
        y = -h[0] * u[1] + h[1] * u[0];
      a = Math.min(a, x);
      b = Math.max(b, x);
      c = Math.min(c, y);
      d = Math.max(d, y);
    }
    const A = (b - a) * (d - c);
    if (!best || A < best.A * (1 - 1e-9)) best = { A, w: Math.max(b - a, d - c), h: Math.min(b - a, d - c) };
  }
  return best;
}

function segDist(p, a, b) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    L = dx * dx + dy * dy;
  const t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

const DOWN = /(^|[^a-z])(down|dn|unten|bas)([^a-z]|$)|down$|向?下[折弯]|[折弯]下/i;
export function groupParts(loops, bendLines) {
  const L = loops.map(finishLoop).sort((a, b) => b.area - a.area);
  const depth = L.map((l, i) => {
    let d = 0,
      parent = -1;
    for (let j = 0; j < i; j++) {
      const o = L[j];
      if (
        l.bb[0] >= o.bb[0] - 1e-6 &&
        l.bb[1] >= o.bb[1] - 1e-6 &&
        l.bb[2] <= o.bb[2] + 1e-6 &&
        l.bb[3] <= o.bb[3] + 1e-6 &&
        inside(l.pts[0], o.pts)
      ) {
        d++;
        parent = j;
      }
    }
    return { d, parent };
  });
  const parts = [],
    of = new Map();
  L.forEach((l, i) => {
    if (depth[i].d % 2 === 0) {
      const p = { outer: l, inners: [], bends: [] };
      parts.push(p);
      of.set(i, p);
    } else of.get(depth[i].parent)?.inners.push(l);
  });
  for (const b of bendLines) {
    const p0 = b.pts[0],
      p1 = b.pts[b.pts.length - 1],
      m = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2];
    const host = parts.filter((p) => inside(m, p.outer.pts)).sort((x, y) => x.outer.area - y.outer.area)[0],
      down = DOWN.test(b.layer || '');
    // The middle lies between two tabs or on the outline: the pieces that cross the part from edge to edge count.
    if (!b.circle && (!host || touches(m, host.outer.pts, 0.1)) && cornersOf(b.pts, false).length === 2) {
      const X = crossings([b], parts);
      if (X.length) {
        for (const x of X) x.part.bends.push(...x.lines.map((s) => ({ ...s, down })));
        continue;
      }
    }
    if (host) host.bends.push({ p: p0, q: p1, len: hyp(p0, p1), angle: 90, down });
  }
  return parts.map(flatPart);
}

export function mergeBends(bends) {
  // collinear bend segments are made in one press stroke
  const g = [];
  for (const b of bends) {
    const L = hyp(b.p, b.q);
    if (!L) continue;
    let u = [(b.q[0] - b.p[0]) / L, (b.q[1] - b.p[1]) / L];
    if (u[0] < -1e-9 || (Math.abs(u[0]) <= 1e-9 && u[1] < 0)) u = [-u[0], -u[1]];
    const off = -b.p[0] * u[1] + b.p[1] * u[0];
    const hit = g.find((x) => Math.abs(x.u[0] * u[1] - x.u[1] * u[0]) < 0.005 && Math.abs(x.off - off) < 0.3);
    if (hit) {
      hit.len += L;
      hit.parts.push(b);
    } else g.push({ u, off, len: L, angle: b.angle, parts: [b] });
  }
  return g;
}

// How far the sheet reaches beside a bend line, at the deepest of three places. The corners of a relief notch at the end of the line do not count as its edge.
const depthAt = (P, b, u, side) =>
  Math.max(
    ...[0.25, 0.5, 0.75].map((f) => {
      const o = [b.p[0] + f * (b.q[0] - b.p[0]), b.p[1] + f * (b.q[1] - b.p[1])],
        n = [-side * u[1], side * u[0]];
      let best = Infinity;
      for (let i = 0; i < P.length; i++) {
        const a = P[i],
          c = P[(i + 1) % P.length],
          x = (a[0] - o[0]) * u[0] + (a[1] - o[1]) * u[1],
          y = (c[0] - o[0]) * u[0] + (c[1] - o[1]) * u[1];
        if (x > 0 === y > 0) continue;
        const k = x / (x - y),
          d = (a[0] + k * (c[0] - a[0]) - o[0]) * n[0] + (a[1] + k * (c[1] - a[1]) - o[1]) * n[1];
        if (d > 0.01 && d < best) best = d;
      }
      return Number.isFinite(best) ? best : 0;
    }),
  );
export const pairsWithin = (bends, mm) =>
  bends.filter((a, i) =>
    bends.some(
      (b, k) =>
        k > i &&
        Math.abs(a.u[0] * b.u[1] - a.u[1] * b.u[0]) < 0.005 &&
        Math.abs(a.off - b.off) < mm &&
        Math.abs(a.len - b.len) < 0.05 * Math.max(a.len, b.len),
    ),
  ).length;
export function flatPart(p) {
  const rect = p.outer.d ? { w: p.outer.d, h: p.outer.d } : minRect(p.outer.pts),
    bends = mergeBends(p.bends);
  const area = p.areaExact ?? p.outer.area - p.inners.reduce((s, x) => s + x.area, 0);
  const cut = p.outer.len + p.inners.reduce((s, x) => s + x.len, 0);
  const holes = p.inners.filter((x) => x.d);
  let holeToBend = Infinity;
  for (const h of p.inners)
    for (const b of p.bends) {
      const r = h.d ? h.d / 2 : 0;
      holeToBend = Math.min(holeToBend, h.d ? segDist(h.c, b.p, b.q) - r : Math.min(...h.pts.map((q) => segDist(q, b.p, b.q))));
    }
  let flange = Infinity;
  for (const b of p.bends) {
    const u = [(b.q[0] - b.p[0]) / b.len, (b.q[1] - b.p[1]) / b.len];
    let lo = 0,
      hi = 0;
    for (const q of p.outer.pts) {
      const s = (q[0] - b.p[0]) * u[0] + (q[1] - b.p[1]) * u[1];
      if (s < -1 || s > b.len + 1) continue;
      const d = -(q[0] - b.p[0]) * u[1] + (q[1] - b.p[1]) * u[0];
      lo = Math.min(lo, d);
      hi = Math.max(hi, d);
    }
    if (hi > 0.01 && -lo > 0.01)
      flange = Math.min(flange, Math.max(hi, depthAt(p.outer.pts, b, u, 1)), Math.max(-lo, depthAt(p.outer.pts, b, u, -1)));
  }
  // Two bend lines side by side and equally long are often the edges of one bend.
  return {
    outer: p.outer,
    inners: p.inners,
    bends,
    bendPairs: pairsWithin(bends, 6),
    bendSegs: p.bends,
    area,
    cut,
    pierces: 1 + p.inners.length,
    holes: holes.length,
    minHole: holes.length ? Math.min(...holes.map((h) => h.d)) : null,
    holeToBend: Number.isFinite(holeToBend) ? holeToBend : null,
    flange: Number.isFinite(flange) ? flange : null,
    blank: [rect.w, rect.h],
    bb: bboxOf(p.outer.pts),
  };
}

/* ---------- lines across a part ---------- */

// The corners of a curve without the points that lie on a straight line between their neighbours.
const cornersOf = (pts, closed) => {
  const o = [];
  for (const p of pts) {
    while (o.length > 1 && segDist(o[o.length - 1], o[o.length - 2], p) < 0.02) o.pop();
    if (!o.length || hyp(o[o.length - 1], p) > 1e-6) o.push(p);
  }
  if (closed) {
    while (o.length > 3 && segDist(o[o.length - 1], o[o.length - 2], o[0]) < 0.02) o.pop();
    while (o.length > 3 && segDist(o[0], o[o.length - 1], o[1]) < 0.02) o.shift();
  }
  return o;
};
const sidesOf = (c, closed) =>
  c
    .map((p, i) => [p, c[(i + 1) % c.length]])
    .slice(0, closed ? c.length : -1)
    .map(([p, q]) => ({ p, q, len: hyp(p, q), angle: 90 }));
const touches = (p, loop, d) => loop.some((a, i) => segDist(p, a, loop[(i + 1) % loop.length]) < d);

// Straight lines that cross a part from edge to edge. They may be a little too long, a little short (5 mm or a tenth, our own limit), or dashed. One entry per line: the pieces inside the part, and the curves it was drawn with.
// centres: a line through the middle of a round part is its centre line. So is one through the middle of a hole or slot, unless it runs exactly from edge to edge. Holes under 6 mm at the ends of a bend line are relief holes and do not count (our own limit).
const isSlot = (h) => {
  if (h.d) return false;
  const r = minRect(h.pts),
    w = (h.len / 2 - Math.sqrt(Math.max(0, (h.len * h.len) / 4 - Math.PI * h.area))) / (Math.PI / 2);
  return Math.abs(w - r.h) < 0.03 * r.h && r.w > 1.02 * r.h;
};
// Drawn as a centre line, it is the axis of the hole even when it runs exactly from edge to edge. This counts where a layer is only read as bends (centres = 'drawn').
// most: how far a line may end before the edge, in mm. Without it a line may miss the edge by 5 mm or a tenth of its length.
const AXIS_TYPE = /cent|mitte|中心|dash\s*dot|strichpunkt/i;
export function crossings(curves, parts, centres = false, most = null) {
  const g = [];
  for (const c of curves
    .flatMap((c) => {
      const k = cornersOf(c.pts, false);
      return k.length < 2 || k.length > 12 ? [] : sidesOf(k, false).map((s) => ({ ...s, c }));
    })
    .sort((a, b) => b.len - a.len)
    .slice(0, 2000)) {
    if (c.len < 0.5) continue;
    const u = [(c.q[0] - c.p[0]) / c.len, (c.q[1] - c.p[1]) / c.len],
      hit = g.find(
        (x) =>
          Math.abs(x.u[0] * u[1] - x.u[1] * u[0]) < 0.01 &&
          Math.abs(-(c.p[0] - x.o[0]) * x.u[1] + (c.p[1] - x.o[1]) * x.u[0]) < 0.3 &&
          Math.abs(-(c.q[0] - x.o[0]) * x.u[1] + (c.q[1] - x.o[1]) * x.u[0]) < 0.3,
      );
    if (hit) hit.on.push(c);
    else g.push({ u, o: c.p, on: [c] });
  }
  const out = [];
  for (const x of g)
    for (const p of parts) {
      const { u, o } = x,
        along = (q) => (q[0] - o[0]) * u[0] + (q[1] - o[1]) * u[1],
        off = (q) => -(q[0] - o[0]) * u[1] + (q[1] - o[1]) * u[0],
        at = (t, d = 0) => [o[0] + t * u[0] - d * u[1], o[1] + t * u[1] + d * u[0]],
        P = p.outer.pts,
        ink = x.on.map((s) => [along(s.p), along(s.q)].sort((a, b) => a - b));
      let best = null;
      // The line may run along an edge of a corner notch. So the part is also cut a little beside the line.
      for (const d of [0, 0.3, -0.3]) {
        const T = [];
        for (let i = 0; i < P.length; i++) {
          const a = off(P[i]) - d,
            b = off(P[(i + 1) % P.length]) - d;
          if (a > 0 !== b > 0) {
            const s = along(P[i]),
              e = along(P[(i + 1) % P.length]);
            T.push(s + ((e - s) * a) / (a - b));
          }
        }
        T.sort((a, b) => a - b);
        const pieces = [];
        for (let i = 0; i + 1 < T.length; i += 2) {
          const [a, b] = [T[i], T[i + 1]],
            L = b - a,
            m = (a + b) / 2;
          if (L < 3 || !inside(at(m, 0.6), P) || !inside(at(m, -0.6), P)) continue;
          const k = ink.map(([s, e]) => [Math.max(a, s), Math.min(b, e)]).filter(([s, e]) => e - s > 1e-6);
          if (!k.length) continue;
          const lo = Math.min(...k.map((v) => v[0])),
            hi = Math.max(...k.map((v) => v[1])),
            miss = Math.max(lo - a, b - hi),
            sum = k.reduce((s, v) => s + v[1] - v[0], 0);
          if (miss > (most ?? Math.max(5, (centres ? 0.15 : 0.1) * L)) || sum < 0.4 * L) continue;
          const whole = ink.filter(([s, e]) => Math.min(b, e) - Math.max(a, s) > 1e-6),
            exact = Math.abs(Math.min(...whole.map((v) => v[0])) - a) < 0.1 && Math.abs(Math.max(...whole.map((v) => v[1])) - b) < 0.1;
          if (
            centres &&
            ((p.outer.d && Math.abs(off(p.outer.c)) < 0.1) ||
              ((!exact || (centres === 'drawn' && x.on.some((s) => AXIS_TYPE.test(s.c.ltype || '')))) &&
                p.inners.some((h) => {
                  if (Math.abs(off(h.c)) > 0.1 || along(h.c) < a || along(h.c) > b || (!h.d && !isSlot(h))) return false;
                  const w = h.d || minRect(h.pts).h;
                  return h.d >= 6 || (along(h.c) - a > 1.5 * w && b - along(h.c) > 1.5 * w);
                })))
          )
            continue;
          if (miss > 0.5 && p.inners.some((h) => h.d && Math.abs(off(h.c)) < 0.1 && along(h.c) > a && along(h.c) < b)) continue; // the centre mark of a hole
          pieces.push({ p: at(a), q: at(b), len: L, angle: 90, miss });
        }
        if (
          pieces.length &&
          (!best || pieces.length > best.length || Math.max(...pieces.map((v) => v.miss)) < Math.max(...best.map((v) => v.miss)) - 1e-6)
        )
          best = pieces;
      }
      if (best) out.push({ part: p, lines: best.map(({ miss, ...b }) => b), curves: [...new Set(x.on.map((s) => s.c))] });
    }
  return out;
}

// A relief cut may be drawn a little past the edge of the plate. The parts of its two ends that stick out by at most this length are cut off at the edge.
function trimEnds(l, o, most) {
  const P = l.pts,
    meet = (p, q) => {
      let f = null;
      P.forEach((a, i) => {
        const c = P[(i + 1) % P.length],
          r = [q[0] - p[0], q[1] - p[1]],
          s = [c[0] - a[0], c[1] - a[1]],
          k = r[0] * s[1] - r[1] * s[0];
        if (Math.abs(k) < 1e-12) return;
        const t = ((a[0] - p[0]) * s[1] - (a[1] - p[1]) * s[0]) / k,
          u = ((a[0] - p[0]) * r[1] - (a[1] - p[1]) * r[0]) / k;
        if (t >= 0 && t <= 1 && u >= 0 && u <= 1 && (f == null || t > f)) f = t;
      });
      return f;
    };
  let pts = o.pts,
    off = 0;
  for (let end = 0; end < 2; end++) {
    pts = pts.slice().reverse();
    if (inside(pts[0], P) || touches(pts[0], P, 0.05)) continue;
    let gone = 0,
      i = 0,
      t = null;
    for (; i + 1 < pts.length; i++) {
      t = meet(pts[i], pts[i + 1]);
      const d = hyp(pts[i], pts[i + 1]);
      gone += t == null ? d : t * d;
      if (t != null || gone > most) break;
    }
    if (t == null || gone > most) return null;
    pts = [[pts[i][0] + t * (pts[i + 1][0] - pts[i][0]), pts[i][1] + t * (pts[i + 1][1] - pts[i][1])], ...pts.slice(i + 1)];
    off += gone;
  }
  return off && pts.length > 2 ? { ...o, pts, len: o.len - off, gap: hyp(pts[0], pts[pts.length - 1]) } : null;
}
// An open notch whose two ends lie on a closed line belongs to that line: the short way between its ends is replaced by the notch.
function notchInto(l, o) {
  const P = l.pts,
    at = [];
  let sum = 0;
  const S = P.map((p, i) => {
    const s = sum;
    sum += hyp(p, P[(i + 1) % P.length]);
    return s;
  });
  for (const p of [o.pts[0], o.pts[o.pts.length - 1]]) {
    let b = null;
    P.forEach((a, i) => {
      const c = P[(i + 1) % P.length],
        d = segDist(p, a, c);
      if (!b || d < b.d) b = { d, s: S[i] + Math.min(hyp(a, p), hyp(a, c)) };
    });
    at.push(b.s);
  }
  const on = (from, to) => {
      const L = (to - from + sum) % sum;
      return P.map((p, i) => [(S[i] - from + sum) % sum, p])
        .filter((x) => x[0] > 1e-6 && x[0] < L - 1e-6)
        .sort((a, b) => a[0] - b[0])
        .map((x) => x[1]);
    },
    d = (at[1] - at[0] + sum) % sum,
    short = d <= sum - d;
  return {
    pts: short ? [...o.pts, ...on(at[1], at[0])] : [...o.pts.slice().reverse(), ...on(at[0], at[1])],
    len: l.len - Math.min(d, sum - d) * (l.len / sum) + o.len,
    circle: null,
  };
}

// A line that cuts off only one corner of the plate: between its two ends the outline has a single corner.
function cutsCorner(o, plate) {
  const P = plate.outer.pts,
    C = cornersOf(P, true),
    at = (p) => {
      let sum = 0,
        b = null;
      P.forEach((a, i) => {
        const c = P[(i + 1) % P.length],
          d = segDist(p, a, c);
        if (!b || d < b.d) b = { d, s: sum + Math.min(hyp(a, p), hyp(a, c)) };
        sum += hyp(a, c);
      });
      return b.s;
    };
  const [a, z] = [at(o.pts[0]), at(o.pts[o.pts.length - 1])].sort((x, y) => x - y),
    between = C.map(at).filter((s) => s > a + 0.5 && s < z - 0.5).length,
    onEnd = C.map(at).filter((s) => Math.abs(s - a) <= 0.5 || Math.abs(s - z) <= 0.5).length;
  return between === 1 || C.length - between - onEnd === 1;
}

// scale: mm per drawing unit. layers: {name: 'cut' | 'bend' | 'skip'}. closeGaps: join gaps up to this size in mm. bends: the number of bends that the buyer stated, or null. flat: the material or the process allows no bends.
export function partsFromDXF(doc, { scale, layers = {}, closeGaps = 0, bends = null, flat = false } = {}) {
  const own = (n) => Object.hasOwn(layers, n),
    role = (n) => (own(n) ? layers[n] : doc.layers.find((l) => l.name === n)?.role || 'cut');
  const sc = (c) => ({
    pts: c.pts.map((p) => [p[0] * scale, p[1] * scale]),
    len: c.len * scale,
    circle: c.circle ? c.circle * scale : null,
    layer: c.layer,
    ltype: c.ltype,
  });
  let cutsRaw = doc.curves.filter((c) => role(c.layer) === 'cut').map(sc);
  const issues = [],
    read = {};
  let bendsRaw = doc.curves.filter((c) => role(c.layer) === 'bend').map(sc);
  const loopsOf = (list) => buildLoops(dedupe(list, 0.02).out, 0.05).loops.filter((l) => Math.abs(signedArea(l.pts)) > 1);
  // One unbroken straight line from edge to edge cannot be an opening: it would cut the part in two. It is a bend line when nothing else in the drawing speaks against it:
  // no other layer holds bend lines, no number of bends is stated, the outline lies on another layer, and the material can be bent. Both ends reach the edge within 1 mm (our own limit), and more than a corner lies on each side.
  // The axis of a hole is no bend line, and lines that cross each other inside the plate are none: a sheet cannot be bent along both. Bend lines of a tray meet in its cut corners, within 2 mm of the outline (our own limit).
  // In all other cases the layer is read as cut lines, and the answer asks about lines from edge to edge.
  const asked = !flat && bends == null && !bendsRaw.length ? doc.layers.filter((l) => l.both && !own(l.name)).map((l) => l.name) : [],
    both = new Set(asked);
  const plates = asked.length ? groupParts(loopsOf(cutsRaw.filter((c) => !both.has(c.layer))), []) : [],
    holed = plates.map((p) => ({
      ...p,
      inners: [
        ...p.inners,
        ...loopsOf(cutsRaw.filter((c) => both.has(c.layer)))
          .map(finishLoop)
          .filter((l) => l.area < 0.9 * p.outer.area && l.pts.every((q) => inside(q, p.outer.pts))),
      ],
    }));
  const found = asked
    .map((n) => {
      const mine = cutsRaw.filter((c) => c.layer === n),
        shapes = loopsOf(mine);
      if (
        !plates.length ||
        shapes.some((l) => !plates.some((p) => l.pts.every((q) => inside(q, p.outer.pts) || touches(q, p.outer.pts, 0.1))))
      )
        return null;
      return {
        n,
        mine,
        shapes,
        lines: buildLoops(dedupe(mine, 0.02).out, 0.05)
          .open.filter((o) => cornersOf(o.pts, false).length === 2)
          .map((o) => ({
            o: {
              ...o,
              ltype: mine.find(
                (c) => AXIS_TYPE.test(c.ltype || '') && c.pts.every((p) => segDist(p, o.pts[0], o.pts[o.pts.length - 1]) < 0.06),
              )?.ltype,
            },
          }))
          .map(({ o }) => ({ o, X: crossings([o], holed, 'drawn', 1).filter((x) => !cutsCorner(o, x.part)) }))
          .filter((k) => k.X.length),
      };
    })
    .filter(Boolean);
  const all0 = found.flatMap((f) => f.lines),
    meet = (a, b) => {
      const r = [a.q[0] - a.p[0], a.q[1] - a.p[1]],
        s = [b.q[0] - b.p[0], b.q[1] - b.p[1]],
        k = r[0] * s[1] - r[1] * s[0];
      if (Math.abs(k) < 1e-6 * a.len * b.len) return null;
      const t = ((b.p[0] - a.p[0]) * s[1] - (b.p[1] - a.p[1]) * s[0]) / k,
        u = ((b.p[0] - a.p[0]) * r[1] - (b.p[1] - a.p[1]) * r[0]) / k;
      return t > 0 && t < 1 && u > 0 && u < 1 ? [a.p[0] + t * r[0], a.p[1] + t * r[1]] : null;
    };
  const crossed = (k) =>
    all0.some(
      (m) =>
        m !== k &&
        m.X.some((x) =>
          k.X.some(
            (y) =>
              x.part === y.part &&
              x.lines.some((a) =>
                y.lines.some((b) => {
                  const c = meet(a, b);
                  return c && !touches(c, x.part.outer.pts, 2);
                }),
              ),
          ),
        ),
    );
  const bent = found.map((f) => ({ ...f, lines: f.lines.filter((k) => !crossed(k)) }));
  for (const { n, mine, shapes, lines } of bent) {
    const on = new Map(),
      hit = lines.map((k) => k.o),
      gone = mine.filter((c) => hit.some((o) => c.pts.every((p) => segDist(p, o.pts[0], o.pts[o.pts.length - 1]) < 0.06)));
    if (!gone.length) continue;
    for (const k of lines) for (const x of k.X) on.set(x.part, [...(on.get(x.part) || []), ...x.lines]);
    cutsRaw = cutsRaw.filter((c) => !gone.includes(c));
    bendsRaw.push(...gone);
    read[n] = 'bend';
    issues.push({ code: 'lines-as-bends', layer: n, n: hit.length, bends: [...on.values()].reduce((s, l) => s + mergeBends(l).length, 0) });
    if (shapes.length) issues.push({ code: 'bend-layer-shapes', layer: n, n: shapes.length, outline: false });
  }
  // A small closed shape on a bend layer is a cutout, not a bend: up to 5% of the plate, or 15 mm on a small part (our own limits). A large box with straight sides along the outline is the bend lines of a tray, drawn as one shape or as four lines.
  // It is an opening when it lies in another such box or beside other bend lines, or covers less than a quarter of the plate, unless its corners meet the corner notches or one of its sides runs on the outline. Beside other bend lines the corners must lie within 5 mm of the outline, and those of a small shape within 2 mm (our own limits).
  const all = bboxOf([...cutsRaw, ...bendsRaw].flatMap((c) => c.pts)),
    plate = (all[2] - all[0]) * (all[3] - all[1]);
  const outlines = loopsOf(cutsRaw).map((l) => ({ pts: l.pts, sides: sidesOf(cornersOf(l.pts, true), true).filter((s) => s.len > 3) })),
    along = (s) =>
      outlines.some((o) =>
        o.sides.some((e) => Math.abs((s.q[0] - s.p[0]) * (e.q[1] - e.p[1]) - (s.q[1] - s.p[1]) * (e.q[0] - e.p[0])) < 0.02 * s.len * e.len),
      ),
    size = (pts) => {
      const b = bboxOf(pts);
      return [b[2] - b[0], b[3] - b[1]];
    },
    small = (pts) => {
      const [w, h] = size(pts);
      return w * h < 0.05 * plate || (Math.max(w, h) <= 15 && w * h < 0.2 * plate);
    };
  const onEdge = (s, self) =>
    outlines.some(
      (o) =>
        !(self && self.every((p) => touches(p, o.pts, 0.01)) && o.pts.every((p) => touches(p, self, 0.01))) &&
        [0.02, 0.25, 0.5, 0.75, 0.98].every((f) => touches([s.p[0] + f * (s.q[0] - s.p[0]), s.p[1] + f * (s.q[1] - s.p[1])], o.pts, 0.1)),
    );
  const aroundOf = (l, d) => {
    const b = bboxOf(l.pts);
    return outlines.find((o) => {
      const a = bboxOf(o.pts);
      return (
        o.pts !== l.pts &&
        b[0] >= a[0] - d &&
        b[1] >= a[1] - d &&
        b[2] <= a[2] + d &&
        b[3] <= a[3] + d &&
        Math.abs(signedArea(o.pts)) > 1.02 * Math.abs(signedArea(l.pts))
      );
    });
  };
  // The long straight sides of a closed shape when they make up its length and run along the outline. Rounded corners may lie between them.
  const boxOf = (l) => {
    const s = sidesOf(cornersOf(l.pts, true), true).filter((x) => x.len >= 5);
    return !l.circle && s.length > 2 && s.length < 10 && s.reduce((a, x) => a + x.len, 0) > 0.85 * l.len && s.every(along) ? s : null;
  };
  // Corners of a box that meet the corner notches of the outline: the outline comes closer to them than half the margin.
  const meets = (l, sides, most = Infinity) => {
    const o = aroundOf(l, 5.1);
    if (!o) return 0;
    const a = bboxOf(o.pts),
      C = [...new Set(sides.flatMap((s) => [s.p, s.q]).map((p) => p.map((v) => v.toFixed(2)).join()))].map((k) => k.split(',').map(Number));
    return C.filter((p) => {
      const m = Math.min(p[0] - a[0], a[2] - p[0], 1e9),
        k = Math.min(p[1] - a[1], a[3] - p[1]);
      return m > 0.5 && k > 0.5 && (!inside(p, o.pts) || touches(p, o.pts, Math.min(most, 0.5 * Math.min(m, k))));
    }).length;
  };
  for (const n of new Set(bendsRaw.map((c) => c.layer)))
    if (!own(n)) {
      // An open notch: its two ends lie on the outline, and it is no straight line. It is cut.
      const chains = buildLoops(
          dedupe(
            bendsRaw.filter((c) => c.layer === n),
            0.02,
          ).out,
          0.05,
        ).open.filter(
          (o) =>
            small(o.pts) &&
            cornersOf(o.pts, false).length > 3 &&
            outlines.some((l) => touches(o.pts[0], l.pts, 0.5) && touches(o.pts[o.pts.length - 1], l.pts, 0.5)),
        ),
        notch = bendsRaw.filter((c) => c.layer === n && chains.some((o) => c.pts.every((p) => o.pts.some((q) => hyp(p, q) < 0.06))));
      if (notch.length) {
        cutsRaw.push(...notch);
        bendsRaw = bendsRaw.filter((c) => !notch.includes(c));
      }
    }
  for (const n of new Set(bendsRaw.map((c) => c.layer))) {
    const mine = bendsRaw.filter((c) => c.layer === n),
      cutBoxes = loopsOf(cutsRaw).map((l) => bboxOf(l.pts)),
      bare = (l, d = 0.1) => {
        const b = bboxOf(l.pts);
        return !cutBoxes.some((k) => b[0] >= k[0] - d && b[1] >= k[1] - d && b[2] <= k[2] + d && b[3] <= k[3] + d);
      },
      on = (c, l) => c.pts.every((p) => l.pts.some((q) => hyp(p, q) < 0.06));
    const all = loopsOf(mine).map((l) => {
        const sides = boxOf(l);
        return {
          l,
          sides,
          one: mine.some((c) => c.pts.length > 2 && on(c, l)),
          few: small(l.pts) && !(sides && meets(l, sides, 2) === sides.length),
        };
      }),
      frames = [],
      shapes = [];
    for (const k of all) {
      const good = k.sides && !k.few && !bare(k.l, 5.1);
      if (own(n) && !(good && k.one)) continue;
      if (!good) {
        if (k.one || k.few || bare(k.l)) shapes.push(k.l);
        continue;
      }
      const b = bboxOf(k.l.pts),
        within = (z) => b[0] > z[0] + 0.5 && b[1] > z[1] + 0.5 && b[2] < z[2] - 0.5 && b[3] < z[3] - 0.5,
        held = all.some((o) => o !== k && o.sides && !o.few && within(bboxOf(o.l.pts))),
        edge = k.sides.some((e) => onEdge(e)),
        rest = mine.filter((c) => !all.some((o) => on(c, o.l))),
        [w, h] = size(k.l.pts);
      const beside = () =>
        (rest.length > 0 && within(bboxOf(rest.flatMap((c) => c.pts)))) ||
        (rest.length > 0 &&
          crossings(
            rest,
            outlines.map((o) => ({ outer: { pts: o.pts }, inners: [] })),
          ).length > 0);
      const amid = held || (k.one && beside()),
        firm = edge || meets(k.l, k.sides, amid ? 5 : Infinity) > 2;
      // On a layer stated as bend lines the box is split all the same, and the answer says so when it looks like an opening.
      // Stated without bends, the box is an opening.
      const opening = !firm && (amid || (k.one && w * h < 0.25 * plate));
      if ((opening || (bends === 0 && k.one)) && !own(n)) shapes.push(k.l);
      else if (k.one) frames.push({ ...k, opening });
    }
    if (frames.length) {
      const gone = mine.filter((c) => frames.some((k) => on(c, k.l))),
        lines = frames.flatMap((k) => k.sides).filter((s) => !onEdge(s));
      bendsRaw = bendsRaw
        .filter((c) => !gone.includes(c))
        .concat(lines.map((s) => ({ pts: [s.p, s.q], len: s.len, circle: null, layer: n, ltype: gone[0].ltype })));
      if (!own(n) || frames.some((k) => k.opening)) issues.push({ code: 'bend-frame', layer: n, n: lines.length });
    }
    if (shapes.length) {
      const move = mine.filter((c) => shapes.some((l) => on(c, l)));
      cutsRaw.push(...move);
      bendsRaw = bendsRaw.filter((c) => !move.includes(c));
      issues.push({ code: 'bend-layer-shapes', layer: n, n: shapes.length, outline: shapes.some((l) => bare(l)) });
    }
  }
  // An open line with corners, such as three sides of a tray: every long side along the outline is a bend.
  bendsRaw = bendsRaw.flatMap((c) => {
    if (c.circle || c.pts.length < 3 || small(c.pts) || hyp(c.pts[0], c.pts[c.pts.length - 1]) < 0.05) return [c];
    const s = sidesOf(cornersOf(c.pts, false), false).filter((x) => x.len >= 5);
    return s.length > 1 && s.length < 10 && s.reduce((a, x) => a + x.len, 0) > 0.85 * c.len && s.every(along)
      ? s.map((x) => ({ ...c, pts: [x.p, x.q], len: x.len }))
      : [c];
  });
  // A line that runs on the outline is no bend, unless it also crosses tabs.
  bendsRaw = bendsRaw.filter(
    (c) =>
      c.circle ||
      crossings(
        [c],
        outlines.map((o) => ({ outer: { pts: o.pts }, inners: [] })),
      ).length > 0 ||
      hyp(c.pts[0], c.pts[c.pts.length - 1]) < 5 ||
      cornersOf(c.pts, false).length > 2 ||
      !onEdge({ p: c.pts[0], q: c.pts[c.pts.length - 1] }),
  );
  // The same box on a cut layer: its corners meet the notches of the outline within 10 mm (our own limit), or it is drawn as a centre line. It is cut, and the answer says so. When the buyer states as many bends as the part has with its sides, the sides are bend lines. Inside counted bend lines it is an ordinary window.
  const foldBox = bendsRaw.length ? bboxOf(bendsRaw.flatMap((c) => c.pts)) : null,
    amidBends = (l) => {
      const b = bboxOf(l.pts);
      return foldBox && b[0] > foldBox[0] + 0.5 && b[1] > foldBox[1] + 0.5 && b[2] < foldBox[2] - 0.5 && b[3] < foldBox[3] - 0.5;
    };
  // On a layer that is named after openings the box is one, unless the layer also holds the outline: then the name is that of the part, such as WINDOW_SILL.
  // It is no opening when its corners meet the cut corners within 2 mm, as bend lines do, or when it is drawn as a centre line or dashed (our own limits).
  const opening = (n) => OPENING_NAME.test(n) && !doc.layers.find((l) => l.name === n)?.both;
  // If all the stated bends already join the tray's cut corners, a rectangle strictly
  // inside them is a window even on a generic cut layer. Do not promote it to bends.
  const insideTray = (l) =>
    bends === 4 &&
    outlines.some((frame) => {
      if (frame.sides.length !== bends || cornersOf(frame.pts, true).length !== bends) return false;
      if (!l.pts.every((p) => inside(p, frame.pts) && !touches(p, frame.pts, 0.5))) return false;
      const plate = aroundOf(frame, 0);
      return plate && frame.sides.every(({ p }) => touches(p, plate.pts, 0.1));
    });
  for (const n of new Set(cutsRaw.map((c) => c.layer)))
    if (!own(n)) {
      const mine = cutsRaw.filter((c) => c.layer === n),
        drawn = (l) =>
          mine.some(
            (c) =>
              /cent|dash|phantom|hidden|mitte|strich|verdeckt|中心|虚线/i.test(c.ltype || '') &&
              c.pts.every((p) => l.pts.some((q) => hyp(p, q) < 0.06)),
          ),
        like = loopsOf(mine).filter((l) => {
          const s = boxOf(l),
            o = s && !small(l.pts) && aroundOf(l, 5.1);
          return (
            o &&
            !amidBends(l) &&
            !s.every((e) => onEdge(e, l.pts)) &&
            !cornersOf(l.pts, true).every((p) => touches(p, o.pts, 0.1)) &&
            (meets(l, s, 10) > 2 || drawn(l)) &&
            !insideTray(l)
          );
        }),
        pane = (l) =>
          opening(n) &&
          !mine.some((c) => c.pts.every((p) => touches(p, aroundOf(l, 5.1).pts, 0.06))) &&
          !drawn(l) &&
          meets(l, boxOf(l), 2) < 3,
        hit = like.filter((l) => !pane(l));
      const folds = (l) => {
          const o = bboxOf(aroundOf(l, 5.1).pts),
            mid = (c) => [0, 1].map((k) => (c.pts[0][k] + c.pts[c.pts.length - 1][k]) / 2),
            own = boxOf(l).filter((e) => !onEdge(e, l.pts)),
            there = bendsRaw
              .filter((c) => {
                const m = mid(c);
                return !c.circle && m[0] > o[0] && m[1] > o[1] && m[0] < o[2] && m[1] < o[3];
              })
              .map((c) => ({ p: c.pts[0], q: c.pts[c.pts.length - 1] }));
          return { own, n: mergeBends([...there, ...own]).length };
        },
        F = hit.map(folds);
      if (hit.length && bends > 0 && F.every((f) => f.n === bends)) {
        const gone = mine.filter((c) => hit.some((l) => c.pts.every((p) => l.pts.some((q) => hyp(p, q) < 0.06))));
        for (const c of gone) cutsRaw.splice(cutsRaw.indexOf(c), 1);
        bendsRaw.push(
          ...F.flatMap((f) => f.own).map((s) => ({ pts: [s.p, s.q], len: s.len, circle: null, layer: n, ltype: gone[0].ltype })),
        );
        hit.forEach((l, k) => issues.push({ code: 'box-as-bends', layer: n, n: F[k].own.length, w: size(l.pts)[0], h: size(l.pts)[1] }));
        continue;
      }
      // Bends are stated, and the drawing holds no line for them: the answer names the opening that lies where bend lines can lie.
      const shown = hit.length ? hit : bends > 0 && !bendsRaw.length ? like : [];
      if (shown.length)
        issues.push({
          code: 'box-on-cut',
          layer: n,
          box: bboxOf(shown[0].pts),
          total: hit.length && F.every((f) => f.n === F[0].n) ? F[0].n : null,
          w: size(shown[0].pts)[0],
          h: size(shown[0].pts)[1],
          alone: !loopsOf(mine).some((l) => !shown.some((k) => k.pts.every((p, i) => l.pts[i] && hyp(p, l.pts[i]) < 1e-6))),
        });
    }
  const { out, dup, dupLen } = dedupe(cutsRaw, 0.02);
  if (dup) issues.push({ code: 'duplicates', n: dup, mm: dupLen });
  const { core, loose } = splitLoose(out, 0.05),
    a = buildLoops(core, 0.05),
    b = buildLoops(loose, 0.05);
  let loops = a.loops.concat(b.loops),
    open = a.open.concat(b.open);
  if (open.length && closeGaps > 0) {
    let notches = 0;
    open = open
      .map((o) => {
        if (o.pts.length < 3) return o;
        for (const l of loops)
          if (inside(o.pts[o.pts.length >> 1], l.pts)) {
            const t = trimEnds(l, o, closeGaps);
            if (t) return t;
          }
        return o;
      })
      .filter((o) => {
        const a = o.pts[0],
          b = o.pts[o.pts.length - 1],
          m = o.pts[o.pts.length >> 1];
        if (o.pts.length < 3 || o.gap > closeGaps * 1.0001 || !loops.some((l) => inside(m, l.pts))) return true;
        const i = loops.findIndex((l) => touches(a, l.pts, 0.05) && touches(b, l.pts, 0.05) && !touches(m, l.pts, 0.05));
        if (i < 0) return true;
        loops[i] = notchInto(loops[i], o);
        notches++;
        return false;
      });
    if (notches) issues.push({ code: 'closed-gaps', n: notches, mm: closeGaps });
    const r = buildLoops(
      open.map((o) => ({ pts: o.pts, len: o.len })),
      closeGaps * 1.0001,
    );
    const closedNow = r.loops.length;
    for (const l of r.loops) {
      l.len += 0;
      loops.push(l);
    }
    if (closedNow && !notches) issues.push({ code: 'closed-gaps', n: closedNow, mm: closeGaps });
    open = r.open;
  }
  open = open.filter((o) => o.len > 0.5);
  const marks = holeMarks(loops);
  if (marks.n) issues.push({ code: 'marks', n: marks.n });
  let parts = marks.loops.length ? groupParts(marks.loops, bendsRaw) : [];
  const polygons = parts.map((p) => p.outer).filter((l) => !l.d),
    foldLoops = new Set(),
    folds = [];
  for (const p of parts) {
    if (p.outer.d && !p.inners.length) continue;
    const on = (q) => touches(q, p.outer.pts, 0.1),
      corners = (l) => {
        const c = l.pts.filter((q, k) => {
          const a = l.pts[(k + l.pts.length - 1) % l.pts.length],
            b = l.pts[(k + 1) % l.pts.length];
          return hyp(q, a) > 0.01 && Math.abs((q[0] - a[0]) * (b[1] - q[1]) - (q[1] - a[1]) * (b[0] - q[0])) > 1e-3 * hyp(a, q) * hyp(q, b);
        });
        return !l.d && c.length >= 3 && c.length <= 8 && c.every(on) ? c : null;
      },
      // A loop starting exactly on a cut corner can fall outside the point-in-polygon test.
      touching = polygons.filter((l) => {
        if (l.area >= p.outer.area || !l.bb.every((v, k) => (k < 2 ? v > p.bb[k] : v < p.bb[k]))) return false;
        return (
          on(l.pts[0]) &&
          l.pts.every((a, k) => {
            const b = l.pts[(k + 1) % l.pts.length];
            return inside([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], p.outer.pts);
          })
        );
      }),
      hit = p.inners
        .concat(touching)
        .map((l) => ({ l, c: corners(l) }))
        .filter((k) => k.c);
    if (!hit.length) continue;
    const more = hit
      .flatMap(({ c }) => sidesOf(c, true))
      .filter((b) => ![0.25, 0.5, 0.75].every((f) => on([b.p[0] + f * (b.q[0] - b.p[0]), b.p[1] + f * (b.q[1] - b.p[1])])));
    for (const { l } of hit) foldLoops.add(l.pts);
    for (const { p, q } of more) folds.push({ pts: [p, q] });
  }
  if (foldLoops.size) {
    // A loop of bends is not a cut. Recompute nesting without it so that holes and windows
    // belong to the tray, and a separate piece inside a window stays a separate piece.
    parts = groupParts(
      marks.loops.filter((l) => !foldLoops.has(l.pts)),
      [...bendsRaw, ...folds],
    );
  }
  if (folds.length) issues.push({ code: 'corner-lines', n: folds.length });
  for (const i of issues)
    if (i.code === 'box-on-cut') {
      i.as = parts.some((p) => p.bb.every((v, k) => Math.abs(v - i.box[k]) < 0.05)) ? 'part' : 'opening';
      delete i.box;
    }
  const big = open
    .map((o) => {
      const b = bboxOf(o.pts);
      return { ...o, w: b[2] - b[0], h: b[3] - b[1] };
    })
    .sort((a, b) => b.len - a.len);
  // An open curve that encloses or exceeds the closed shapes is the outline itself: the closed shapes are holes, not parts.
  const maxClosed = parts.reduce((m, p) => Math.max(m, p.outer.area), 0);
  const outline = big.filter((o) => o.w * o.h > maxClosed * 1.05 && o.pts.length > 2);
  if (outline.length) {
    const top = outline.reduce((m, o) => (o.w * o.h > m.w * m.h ? o : m)),
      all = bboxOf(outline.flatMap((o) => o.pts)),
      box = (all[2] - all[0]) * (all[3] - all[1]);
    const fix = closable(big, (pts) => {
      const q = bboxOf(pts),
        A = (q[2] - q[0]) * (q[3] - q[1]);
      return A > 0.9 * Math.min(box, Math.max(top.w * top.h, maxClosed * 1.05)) && Math.abs(signedArea(pts)) > 0.1 * A;
    });
    issues.push({ code: 'open-outline', n: outline.length, mm: fix ? fix.mm : null, at: gapsAt(outline, scale), block: true });
  } else if (big.length) {
    const hole = (pts) => pts.length > 2 && Math.abs(signedArea(pts)) > 1 && parts.some((p) => inside(pts[0], p.outer.pts)),
      atEdge = (o) =>
        o.pts.length > 2 && parts.some((p) => touches(o.pts[0], p.outer.pts, 0.05) && touches(o.pts[o.pts.length - 1], p.outer.pts, 0.05)),
      notch = big.filter(atEdge),
      free = big.filter((o) => !notch.includes(o)); // notches lie at the edge of the plate, windows inside it
    const fix = closable(big, hole),
      pane = notch.length && free.length ? closable(free, hole) : null;
    const X = crossings(big, parts),
      across = X.length,
      used = new Set(X.flatMap((x) => x.curves));
    const edge = notch.length;
    if (pane) {
      const k = closable(notch, hole);
      issues.push(
        { code: 'open-cutout', n: pane.n, mm: pane.mm, at: gapsAt(free, scale) },
        { code: 'open-cutout', n: edge, mm: k ? k.mm : Math.max(...notch.map((o) => o.gap)), at: gapsAt(notch, scale), edge },
      );
    } else if (fix)
      issues.push({ code: 'open-cutout', n: Math.max(fix.n, edge), mm: fix.mm, at: gapsAt(big, scale), ...(edge ? { edge } : {}) });
    else
      issues.push({
        code: 'open-lines',
        n: big.length,
        mm: big.reduce((s, o) => s + o.len, 0),
        across,
        rest: big.filter((o) => !used.has(o)).length,
        restMm: big.filter((o) => !used.has(o)).reduce((s, o) => s + o.len, 0),
        lines: X.flatMap((x) => x.lines),
      });
  }
  if (!parts.length && !outline.length)
    throw new ReadError('no-closed', { n: big.length, layers: doc.layers.map((l) => [l.name, role(l.name)]) });
  // Closed shapes on a layer that was ignored because of its name: they may belong to the part.
  const box = (pts) => {
      const b = bboxOf(pts);
      return (b[2] - b[0]) * (b[3] - b[1]);
    },
    most = Math.max(0, ...parts.map((p) => box(p.outer.pts))),
    left = [];
  // The edges of a bend zone lie beside a bend line that is counted. They are no bends of their own.
  const beside = ([a, z]) =>
    parts.some((p) =>
      p.bendSegs.some((b) => {
        const L = hyp(b.p, b.q),
          u = [(b.q[0] - b.p[0]) / L, (b.q[1] - b.p[1]) / L],
          away = (q) => Math.abs((q[0] - b.p[0]) * u[1] - (q[1] - b.p[1]) * u[0]);
        return away(a) < 15 && away(z) < 15 && Math.abs(away(a) - away(z)) < 0.5;
      }),
    );
  const across2 = [];
  for (const l of doc.layers)
    if (role(l.name) === 'skip' && !own(l.name)) {
      const mine = doc.curves.filter((c) => c.layer === l.name).map(sc),
        X = crossings(mine, parts, true).filter((x) => !x.lines.some((s) => beside([s.p, s.q])));
      if (X.length) across2.push({ layer: l.name, n: X.length, lines: X.flatMap((x) => x.lines) });
      const used = new Set(X.flatMap((x) => x.curves)),
        shapes = loopsOf(mine).filter((s) => !mine.every((c) => used.has(c) || !c.pts.every((p) => s.pts.some((q) => hyp(p, q) < 0.06)))),
        big2 = (pts) => box(pts) > most * 1.001;
      if (shapes.length) left.push({ layer: l.name, n: shapes.length, larger: shapes.some((x) => big2(x.pts)) });
      // An outline with a gap on such a layer, or with one side missing. And an opening of 10 mm or more: its one line lacks up to 5 mm and a twentieth of its length, or closing it gives a rectangle (our own limits). Three lines alone can be a dimension and are left out, one polyline with four corners is not.
      // A narrow L, a triangle or a plate that stands on a corner fills less than half of its upright box. It is an outline when everything that is priced lies inside it.
      const O = buildLoops(dedupe(mine, 0.02).out, 0.05).open,
        slit = O.filter((o) => {
          const [w, h] = size(o.pts);
          const A = Math.abs(signedArea(o.pts)),
            one = () =>
              mine.some(
                (c) =>
                  c.pts.length > 3 &&
                  c.pts.length === o.pts.length &&
                  [0, c.pts.length - 1].every((i) => o.pts.some((p) => hyp(p, c.pts[i]) < 0.06)),
              );
          return (
            o.pts.length > 3 &&
            !big2(o.pts) &&
            Math.min(w, h) >= 10 &&
            (o.gap <= Math.min(5, 0.05 * o.len)
              ? A > 0.5 * box(o.pts)
              : A > 0.98 * box(o.pts) && o.gap < 0.6 * o.len && (o.pts.length > 4 || one())) &&
            parts.some((p) => o.pts.every((q) => inside(q, p.outer.pts)))
          );
        });
      if (slit.length)
        left.push({
          layer: l.name,
          n: slit.length,
          larger: false,
          slit: true,
          gap: Math.max(...slit.map((o) => o.gap)),
          closes: slit.every((o) => o.gap <= 5),
        });
      if (!shapes.some((x) => big2(x.pts))) {
        const want = (pts) => {
            if (pts.length < 3 || !big2(pts)) return false;
            const A = Math.abs(signedArea(pts)) / box(pts);
            return (
              (pts.length > 3 && A > 0.5 && parts.some((p) => inside(p.outer.c, pts))) ||
              (A > 0.1 && parts.every((p) => p.outer.pts.every((q) => inside(q, pts))))
            );
          },
          fix = closable(O, want),
          one = fix ? null : O.find((o) => want(o.pts) && o.gap < 0.6 * o.len);
        if (fix || one) left.push({ layer: l.name, n: 1, larger: true, gap: fix ? fix.mm : one.gap, closes: !!fix });
      }
    }
  if (across2.length)
    issues.push({
      code: 'ignored-lines',
      layers: across2,
      n: across2.reduce((s, x) => s + x.n, 0),
      lines: across2.flatMap((x) => x.lines),
    });
  if (left.length)
    issues.push({ code: 'ignored-shapes', layers: left, n: left.reduce((s, x) => s + x.n, 0), larger: left.some((x) => x.larger) });
  return { parts: outline.length ? [] : parts, open: big, issues, read };
}

// The same outline, openings and bend lines after a move and a turn: 'same'. After a flip as well: 'mirror'. A flat part without bends can be turned over, so its mirror image is the same part. So is a mirror image with every bend the other way.
const FACTS = new WeakMap(),
  factsOf = (s) => {
    let f = FACTS.get(s);
    if (f) return f;
    const P = s.outer.pts,
      A = signedArea(P);
    let x = 0,
      y = 0;
    for (let i = 0; i < P.length; i++) {
      const p = P[i],
        q = P[(i + 1) % P.length],
        w = p[0] * q[1] - q[0] * p[1];
      x += (p[0] + q[0]) * w;
      y += (p[1] + q[1]) * w;
    }
    const c = s.outer.d ? s.outer.c : [x / 6 / A, y / 6 / A],
      corners = s.outer.d ? null : cornersOf(P, true);
    f = {
      c,
      marks: s.outer.d ? [...s.inners.map((l) => l.c), ...s.bendSegs.flatMap((e) => [e.p, e.q])] : corners,
      sides: corners ? sidesOf(corners, true) : [],
      away: s.inners.map((l) => hyp(l.c, c)).sort((p, q) => p - q),
    };
    FACTS.set(s, f);
    return f;
  };
export function sameFlat(a, b) {
  const near = (x, y, k = 0.001) => Math.abs(x - y) <= 0.02 + k * Math.abs(x);
  if (
    a.inners.length !== b.inners.length ||
    a.bendSegs.length !== b.bendSegs.length ||
    !near(a.area, b.area) ||
    !near(a.cut, b.cut) ||
    !near(a.blank[0], b.blank[0]) ||
    !near(a.blank[1], b.blank[1]) ||
    !!a.outer.d !== !!b.outer.d
  )
    return null;
  if (a.outer.d && !a.inners.length && !a.bendSegs.length) return 'same';
  const fa = factsOf(a),
    fb = factsOf(b),
    ca = fa.c,
    cb = fb.c,
    A = fa.marks,
    B = fb.marks;
  if (fa.away.some((v, i) => Math.abs(v - fb.away[i]) > 0.13)) return null; // each opening may lie 0.06 mm off, and the two middles a little
  if (!A.length || A.length > 4000 || B.length > 4000) return null;
  const from = A.reduce((m, p) => (hyp(p, ca) > hyp(m, ca) ? p : m)),
    r = hyp(from, ca);
  if (r < 0.05) return null;
  const on = (p, l) => (l.d ? Math.abs(hyp(p, l.c) - l.d / 2) < 0.05 : touches(p, l.pts, 0.05)),
    few = (pts) => {
      const k = Math.max(1, Math.floor(pts.length / 80));
      return pts.filter((_, i) => i % k === 0);
    };
  // The openings are compared before the outline: they are fewer.
  const corners = few(a.outer.d ? [] : A),
    fits = (T, over) => {
      const outer = b.outer,
        free = b.inners.slice();
      for (const l of a.inners) {
        const c = T(l.c),
          k = free.findIndex(
            (m) =>
              near(l.area, m.area, 0.002) &&
              near(l.len, m.len, 0.002) &&
              (l.d ? m.d && hyp(c, m.c) < 0.06 : few(l.pts).every((p) => on(T(p), m))),
          );
        if (k < 0) return false;
        free.splice(k, 1);
      }
      if (!corners.every((p) => on(T(p), outer))) return false;
      const segs = b.bendSegs.slice();
      for (const s of a.bendSegs) {
        const p = T(s.p),
          q = T(s.q),
          k = segs.findIndex(
            (m) =>
              (!!m.down === (over ? !s.down : !!s.down) && hyp(p, m.p) < 0.06 && hyp(q, m.q) < 0.06) ||
              (!!m.down === (over ? !s.down : !!s.down) && hyp(p, m.q) < 0.06 && hyp(q, m.p) < 0.06),
          );
        if (k < 0) return false;
        segs.splice(k, 1);
      }
      return true;
    };
  // Angles to try: the farthest corner on its likes, and the longest straight side on its likes. Points on an arc depend on where the drawing starts, the ends of a side do not.
  const angle = (p, q) => Math.atan2(q[1] - p[1], q[0] - p[0]),
    to = B.filter((p) => Math.abs(hyp(p, cb) - r) < 0.06)
      .slice(0, 60)
      .map((t) => [angle(cb, t), angle(ca, from)]);
  if (!a.outer.d) {
    const sa = fa.sides.reduce((m, s) => (s.len > m.len ? s : m));
    for (const s of fb.sides.filter((s) => Math.abs(s.len - sa.len) < 0.06).slice(0, 60))
      to.push([angle(s.p, s.q), angle(sa.p, sa.q)], [angle(s.q, s.p), angle(sa.p, sa.q)]);
  }
  for (const [flip, over] of [
    [1, false],
    [-1, true],
    [-1, false],
  ])
    for (const [wb, wa] of to) {
      const w = wb - flip * wa,
        c = Math.cos(w),
        s = Math.sin(w);
      if (
        fits((p) => {
          const x = p[0] - ca[0],
            y = flip * (p[1] - ca[1]);
          return [cb[0] + c * x - s * y, cb[1] + s * x + c * y];
        }, over)
      )
        return flip > 0 || over || !a.bendSegs.length ? 'same' : 'mirror';
    }
  return null;
}

export function guessUnit(doc) {
  // only used when the file states no unit
  let a = Infinity,
    b = -Infinity,
    c = Infinity,
    d = -Infinity;
  for (const q of doc.curves)
    for (const p of q.pts) {
      a = Math.min(a, p[0]);
      b = Math.max(b, p[0]);
      c = Math.min(c, p[1]);
      d = Math.max(d, p[1]);
    }
  const size = Math.max(b - a, d - c);
  return { unit: size < 20 ? 1 : 4, scale: size < 20 ? INCH : 1, size };
}

/* ---------- outside size after bending ---------- */

// From the bend lines: in each direction the widest strip is the base and the strips beside it stand up.
export function foldedBox(s) {
  const dirs = [];
  for (const b of s.bendSegs || []) {
    const l = hyp(b.p, b.q);
    if (!l) continue;
    const u = [(b.q[0] - b.p[0]) / l, (b.q[1] - b.p[1]) / l];
    let d = dirs.find((x) => Math.abs(x.u[0] * u[1] - x.u[1] * u[0]) < 0.03);
    if (!d) dirs.push((d = { u, at: [] }));
    d.at.push(-b.p[0] * d.u[1] + b.p[1] * d.u[0]);
  }
  if (!dirs.length || dirs.length > 2 || (dirs.length === 2 && Math.abs(dirs[0].u[0] * dirs[1].u[0] + dirs[0].u[1] * dirs[1].u[1]) > 0.03))
    return null;
  const span = (x, y) => {
    let a = Infinity,
      b = -Infinity;
    for (const p of s.outer.pts) {
      const v = p[0] * x + p[1] * y;
      a = Math.min(a, v);
      b = Math.max(b, v);
    }
    return [a, b];
  };
  const r = dirs.map((d) => {
    const [a, b] = span(-d.u[1], d.u[0]),
      cuts = [
        a,
        ...d.at
          .slice()
          .sort((x, y) => x - y)
          .filter((v, i, q) => !i || v - q[i - 1] > 0.3),
        b,
      ],
      w = cuts.slice(1).map((v, i) => v - cuts[i]),
      k = w.indexOf(Math.max(...w));
    return { base: w[k], up: Math.max(w[k - 1] || 0, w[k + 1] || 0) };
  });
  if (r.length === 2) return [r[0].base, r[1].base, Math.max(r[0].up, r[1].up)].sort((a, b) => b - a);
  const [a, b] = span(...dirs[0].u);
  return [r[0].base, b - a, r[0].up].sort((x, y) => y - x);
}
// Without bend lines: one bend makes an equal L, two make a U, more make a tray. Sides stand up by a fifth of the shorter side.
export function assumedBox(w, h, n) {
  const u = 0.2 * Math.min(w, h),
    l = Math.max(w, h),
    k = Math.min(w, h);
  return (n === 1 ? [l / 2, k, l / 2] : n === 2 ? [l - 2 * u, k, u] : [l - 2 * u, k - 2 * u, u]).sort((a, b) => b - a);
}

/* ---------- simple shapes without a file ---------- */

// share: metal that remains of the rectangle, in percent. cut: total cut length in mm, when openings or notches are not in the holes.
export function rectanglePart({ w, h, holes = 0, d = 5, bends = 0, share = null, cut = null }) {
  const outer = {
      pts: [
        [0, 0],
        [w, 0],
        [w, h],
        [0, h],
      ],
      len: 2 * (w + h),
    },
    inn = [],
    bd = [];
  const cols = Math.ceil(Math.sqrt((holes * w) / h)) || 1,
    rows = Math.ceil(holes / cols) || 1;
  for (let i = 0; i < holes; i++) {
    const x = (w * ((i % cols) + 0.5)) / cols,
      y = (h * (Math.floor(i / cols) + 0.5)) / rows;
    inn.push({ pts: arcPoints(x, y, d / 2, 0, 2 * Math.PI).slice(0, -1), len: Math.PI * d, circle: d / 2 });
  }
  for (let i = 0; i < bends; i++) {
    const x = (w * (i + 1)) / (bends + 1);
    bd.push({ p: [x, 0], q: [x, h], len: h, angle: 90 });
  }
  const s = flatPart({ outer: finishLoop(outer), inners: inn.map(finishLoop), bends: bd });
  if (share != null) s.area = Math.min(s.area, (w * h * share) / 100);
  if (cut != null) s.cut = cut;
  return s;
}
