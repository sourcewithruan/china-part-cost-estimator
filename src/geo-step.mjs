// Solid geometry from STEP: volume, area, sheet unfolding, round stock, milling features.
// OC is the OpenCascade kernel instance. All lengths in millimetres.
import { buildLoops, groupParts, flatPart, signedArea, ReadError } from './geo-flat.mjs';
import { relief, bulge, pressed, stud, sideWall, openings, signature, match } from './geo-relief.mjs';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => {
  const l = norm(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const V = (p) => [p.X(), p.Y(), p.Z()];
const TAU = 2 * Math.PI;

export function loadSolids(OC, bytes) {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 4000));
  if (!bytes.length) throw new ReadError('empty');
  if (!/ISO-10303-21/.test(head)) throw new ReadError('step-format');
  const name = 'in' + Math.random().toString(36).slice(2) + '.step';
  OC.FS.writeFile('/' + name, bytes);
  let shape;
  try {
    const rd = new OC.STEPControl_Reader();
    const st = rd.ReadFile(name);
    if (String(st).indexOf('RetDone') < 0 && st !== 1 && st?.value !== 1) throw new ReadError('step-format');
    rd.TransferRoots();
    shape = rd.OneShape();
    if (!shape || shape.IsNull()) throw new ReadError('no-solid');
  } catch (e) {
    if (e instanceof ReadError) throw e;
    throw new ReadError('step-format', { why: String(e?.message || e) });
  } finally {
    try {
      OC.FS.unlink('/' + name);
    } catch {
      /* already removed */
    }
  }
  const E = OC.TopAbs_ShapeEnum,
    ex = new OC.TopExp_Explorer(shape, E.TopAbs_SOLID, E.TopAbs_SHAPE),
    solids = [];
  for (; ex.More(); ex.Next()) solids.push(ex.Current());
  if (!solids.length) throw new ReadError('no-solid');
  return solids;
}

function readSolid(OC, solid) {
  const E = OC.TopAbs_ShapeEnum;
  const gp = new OC.GProp_GProps();
  OC.BRepGProp.VolumeProperties(solid, gp, false, false, false);
  const volume = Math.abs(gp.Mass()),
    inertia = moments(gp);
  gp.delete();
  const ga = new OC.GProp_GProps();
  OC.BRepGProp.SurfaceProperties(solid, ga, false, false);
  const area = ga.Mass();
  ga.delete();
  const faces = [],
    edges = [],
    buckets = new Map();
  const edgeId = (sh) => {
    const h = OC.ReplicadShapeHasher.HashCode(sh, 2147483647),
      b = buckets.get(h) || [];
    for (const i of b) if (edges[i].sh.IsSame(sh)) return i;
    const e = OC.TopoDS.Edge(sh),
      i = edges.length;
    const rec = { sh, faces: [], degenerate: OC.BRep_Tool.Degenerated(e) };
    if (!rec.degenerate) {
      const c = new OC.BRepAdaptor_Curve(e),
        a = c.FirstParameter(),
        z = c.LastParameter();
      rec.type = String(c.GetType()).replace('GeomAbs_', '');
      let n = 1;
      if (rec.type === 'Circle' || rec.type === 'Ellipse') n = Math.max(2, Math.ceil(Math.abs(z - a) / (Math.PI / 60)));
      else if (rec.type !== 'Line') n = 48;
      rec.pts = [];
      for (let k = 0; k <= n; k++) rec.pts.push(V(c.Value(a + ((z - a) * k) / n)));
      rec.mid = V(c.Value((a + z) / 2));
      if (rec.type === 'Circle') {
        const ci = c.Circle();
        rec.r = ci.Radius();
        rec.c = V(ci.Location());
        rec.sweep = Math.abs(z - a);
      }
      const g = new OC.GProp_GProps();
      OC.BRepGProp.LinearProperties(e, g, false, false);
      rec.len = g.Mass();
      g.delete();
      c.delete();
    }
    edges.push(rec);
    b.push(i);
    buckets.set(h, b);
    return i;
  };
  const fx = new OC.TopExp_Explorer(solid, E.TopAbs_FACE, E.TopAbs_SHAPE);
  for (; fx.More(); fx.Next()) {
    const face = OC.TopoDS.Face(fx.Current()),
      s = new OC.BRepAdaptor_Surface(face, true);
    const f = { i: faces.length, sh: face, type: String(s.GetType()).replace('GeomAbs_', ''), edges: [] };
    const g = new OC.GProp_GProps();
    OC.BRepGProp.SurfaceProperties(face, g, false, false);
    f.area = Math.abs(g.Mass());
    f.cg = V(g.CentreOfMass());
    g.delete();
    f.u = [s.FirstUParameter(), s.LastUParameter()];
    f.v = [s.FirstVParameter(), s.LastVParameter()];
    const pf = new OC.BRepGProp_Face(face, false),
      P = new OC.gp_Pnt(0, 0, 0),
      N = new OC.gp_Vec(0, 0, 0);
    try {
      pf.Normal((f.u[0] + f.u[1]) / 2, (f.v[0] + f.v[1]) / 2, P, N);
      f.p = V(P);
      f.n = unit(V(N));
    } catch {
      f.p = f.cg;
      f.n = [0, 0, 1];
    }
    pf.delete();
    P.delete();
    N.delete();
    try {
      // a face that cannot be read counts as a free surface and stops nothing else
      if (f.type === 'Cylinder') {
        const c = s.Cylinder(),
          a = c.Axis();
        f.o = V(a.Location());
        f.a = unit(V(a.Direction()));
        f.r = c.Radius();
      }
      if (f.type === 'Cone' || f.type === 'Torus') axisOf(s, f);
      if (f.type === 'Sphere') {
        const c = s.Sphere();
        f.o = V(c.Location());
        f.r = c.Radius();
      }
      if (f.type === 'Cylinder') {
        const d = sub(f.p, f.o),
          rad = add(d, f.a, -dot(d, f.a));
        f.concave = dot(rad, f.n) < 0;
        f.sweep = f.u[1] - f.u[0];
      }
      if (f.type === 'Cone') {
        const d = sub(f.p, f.o);
        f.concave = dot(add(d, f.a, -dot(d, f.a)), f.n) < 0;
        f.sweep = f.u[1] - f.u[0];
      }
    } catch {
      f.unread = f.type;
      f.type = 'Other';
    }
    s.delete();
    const ee = new OC.TopExp_Explorer(face, E.TopAbs_EDGE, E.TopAbs_SHAPE);
    for (; ee.More(); ee.Next()) {
      const i = edgeId(ee.Current());
      if (!edges[i].degenerate) {
        f.edges.push(i);
        if (!edges[i].faces.includes(f.i)) edges[i].faces.push(f.i);
        else edges[i].seam = true;
      }
    }
    ee.delete();
    faces.push(f);
  }
  fx.delete();
  return { volume, area, faces, edges, inertia };
}
// Three numbers of the inertia about the centre of mass that do not change when the solid is turned or mirrored.
function moments(gp) {
  try {
    const m = gp.MatrixOfInertia(),
      v = (i, j) => m.Value(i, j),
      [a, b, c, d, e, f] = [v(1, 1), v(2, 2), v(3, 3), v(1, 2), v(1, 3), v(2, 3)];
    m.delete?.();
    const k = [a + b + c, a * b + a * c + b * c - d * d - e * e - f * f, a * b * c + 2 * d * e * f - a * f * f - b * e * e - c * d * d];
    return k.every(Number.isFinite) ? k : null;
  } catch {
    return null;
  }
}
// How many closed rings bound a face: 1 for a full face, 2 for a face with one opening.
function rings(S, f) {
  const E = f.edges.map((j) => S.edges[j]).filter((e) => e.pts),
    k = (p) => p.map((v) => Math.round(v * 200)).join(),
    up = new Map(),
    root = (a) => {
      while (up.get(a) !== a) a = up.get(a);
      return a;
    };
  for (const e of E) {
    const a = k(e.pts[0]),
      b = k(e.pts.at(-1));
    for (const x of [a, b]) if (!up.has(x)) up.set(x, x);
    up.set(root(a), root(b));
  }
  return new Set([...up.keys()].map(root)).size;
}

// The slim kernel has no Cone() and no Torus() call. Both are surfaces of revolution around U: three points on one parameter circle give the axis, the centre and the radius.
const circle3 = (a, b, c) => {
  const u = sub(b, a),
    v = sub(c, a),
    n = cross(u, v),
    n2 = dot(n, n);
  if (n2 < 1e-18) return null;
  const k = add(
    cross(n, u).map((x) => x * dot(v, v)),
    cross(v, n),
    dot(u, u),
  );
  return { c: add(a, k, 1 / (2 * n2)), a: unit(n), r: Math.sqrt(dot(k, k)) / (2 * n2) };
};
const onU = (s, [u0, u1], v) => {
  const w = Math.min(u1 - u0, 1.8 * Math.PI),
    q = [0.05, 0.5, 0.95].map((k) => V(s.Value(u0 + w * k, v)));
  return circle3(...q);
};
const onV = (s, u, [v0, v1]) => {
  const w = Math.min(v1 - v0, 1.8 * Math.PI),
    q = [0.05, 0.5, 0.95].map((k) => V(s.Value(u, v0 + w * k)));
  return circle3(...q);
};
function axisOf(s, f) {
  const best = [0.02, 0.5, 0.98]
    .map((k) => onU(s, f.u, f.v[0] + (f.v[1] - f.v[0]) * k))
    .filter(Boolean)
    .sort((a, b) => b.r - a.r)[0];
  if (!best) throw new Error('no axis');
  f.o = best.c;
  f.a = best.a;
  if (f.type === 'Torus') {
    const c = onV(s, (f.u[0] + f.u[1]) / 2, f.v);
    if (!c) throw new Error('no radius');
    f.r = c.r;
  }
}

const normalAt = (f, p) => {
  if (f.type === 'Plane') return f.n;
  if (f.type === 'Cylinder') {
    const d = sub(p, f.o),
      r = unit(add(d, f.a, -dot(d, f.a)));
    return f.concave ? r.map((x) => -x) : r;
  }
  return null;
};

/* ---------- sheet metal ---------- */

function skinFrom(S, f0, sharp, t) {
  const inSkin = new Map([[f0.i, null]]),
    queue = [f0.i],
    links = [];
  let looped = false;
  // A slot or a hole on a bend divides the bend into two faces of one cylinder. The way over both is no closed profile.
  const twin = (i) => {
    const f = S.faces[i];
    return (
      f.type === 'Cylinder' &&
      [...inSkin.keys()].some((k) => {
        const g = S.faces[k];
        return (
          k !== i &&
          g.type === 'Cylinder' &&
          g.concave === f.concave &&
          Math.abs(g.r - f.r) < 1e-3 &&
          Math.abs(dot(g.a, f.a)) > 0.99999 &&
          norm(cross(sub(g.o, f.o), f.a)) < 1e-3
        );
      })
    );
  };
  // A face that touches this side of the sheet and the side behind it is its cut edge, also when it is long: the end of a U or a Z holds the whole profile.
  const rimOf = (f, g) =>
    g.edges.some((j) =>
      S.edges[j].faces.some((q) => {
        const h = S.faces[q];
        return h !== g && h !== f && h.type === 'Plane' && dot(h.n, f.n) < -0.9999 && Math.abs(dot(sub(f.p, h.p), f.n) - t) < 0.02;
      }),
    );
  while (queue.length) {
    const i = queue.shift(),
      f = S.faces[i];
    for (const ei of f.edges) {
      const e = S.edges[ei];
      if (e.seam || e.faces.length !== 2) continue;
      const j = e.faces[0] === i ? e.faces[1] : e.faces[0],
        g = S.faces[j];
      const a = normalAt(f, e.mid),
        b = normalAt(g, e.mid);
      if (!a || !b) continue;
      const c = dot(a, b);
      const smooth = c > 0.9995 && (g.type === 'Plane' || g.type === 'Cylinder');
      const corner =
        !smooth &&
        sharp &&
        f.type === 'Plane' &&
        g.type === 'Plane' &&
        e.type === 'Line' &&
        c > -0.9 &&
        g.area > 3 * t * e.len &&
        f.area > 3 * t * e.len &&
        !rimOf(f, g);
      if (!smooth && !corner) continue;
      if (inSkin.has(j)) {
        if (inSkin.get(j) !== i && inSkin.get(i) !== j && !links.some((l) => l.a === j && l.b === i) && !twin(i) && !twin(j)) looped = true;
        continue;
      }
      inSkin.set(j, i);
      queue.push(j);
      links.push({ a: i, b: j, e: ei, corner, angle: Math.acos(Math.max(-1, Math.min(1, c))), n1: a, n2: b });
    }
  }
  return { ids: [...inSkin.keys()], links, looped };
}

const coneSize = (S, f) => {
  let lo = Infinity,
    hi = 0,
    a = Infinity,
    z = -Infinity;
  for (const j of f.edges)
    for (const p of S.edges[j].pts) {
      const d = sub(p, f.o),
        h = dot(d, f.a),
        r = norm(add(d, f.a, -h));
      lo = Math.min(lo, r);
      hi = Math.max(hi, r);
      a = Math.min(a, h);
      z = Math.max(z, h);
    }
  return [lo, hi, z - a];
};
function trySheet(S) {
  const planes = S.faces
    .filter((f) => f.type === 'Plane')
    .sort((a, b) => b.area - a.area)
    .slice(0, 8);
  let best = null,
    tube = null;
  const sunk = S.faces
    .filter((f) => f.type === 'Cone' && f.concave)
    .reduce((s, f) => {
      const [lo, hi, h] = coneSize(S, f);
      return lo > 0.3 && hi > 1.25 * lo ? s + (Math.PI * h * ((hi * hi + hi * lo + lo * lo) / 3 - lo * lo) * f.sweep) / TAU : s;
    }, 0); // what countersinks take away
  for (const f0 of planes) {
    const ds = [];
    for (const g of S.faces)
      if (g !== f0 && g.type === 'Plane' && dot(g.n, f0.n) < -0.9999) {
        const d = dot(sub(f0.p, g.p), f0.n);
        if (d > 0.05 && d <= 20) ds.push(+d.toFixed(4));
      }
    for (const t of [...new Set(ds)].sort((a, b) => a - b).slice(0, 6))
      for (const sharp of [false, true]) {
        const k = skinFrom(S, f0, sharp, t);
        let v = 0,
          ok = true,
          skin = 0;
        for (const i of k.ids) {
          const f = S.faces[i];
          skin += f.area;
          if (f.type === 'Plane') v += f.area * t;
          else {
            const m = f.concave ? f.r + t / 2 : f.r - t / 2;
            if (m <= t / 2 - 1e-6) ok = false;
            v += ((f.area * m) / f.r) * t;
          }
        }
        // The outer side of a sharp corner is longer than the metal, the inner side is shorter.
        for (const l of k.links)
          if (l.corner)
            v -= t * t * S.edges[l.e].len * Math.tan(l.angle / 2) * (dot(sub(S.faces[l.b].p, S.faces[l.a].p), l.n1) < 0 ? 1 : -1);
        if (!ok || t > 0.5 * Math.sqrt(skin)) continue;
        const err = Math.min(Math.abs(v - S.volume), Math.abs(v - sunk - S.volume)) / S.volume;
        if (k.looped) {
          if (err < 0.12 && (2 * S.volume) / t > 0.8 * S.area) tube = { t };
          continue;
        } // a tube has two skins. A block with a pocket has not.
        if (err < 0.04 && (!best || err < best.err - 0.002 || (Math.abs(err - best.err) <= 0.002 && !sharp && best.sharp)))
          best = { f0, t, err, sharp, ...k };
      }
  }
  return { best, tube: best ? null : tubeOf(S, tube) };
}
const spread = (S, ids) => {
  const P = ids.flatMap((i) => S.faces[i].edges.flatMap((j) => S.edges[j].pts || [])),
    b = [0, 1, 2].map((k) => {
      let lo = Infinity,
        hi = -Infinity;
      for (const p of P) {
        lo = Math.min(lo, p[k]);
        hi = Math.max(hi, p[k]);
      }
      return hi - lo;
    });
  return norm(b);
};
// Many flanged holes or studs add more than 4% to the volume. Then the two skins themselves have to be there: faces at one even distance behind most of the skin.
// even: the whole solid has this one thickness, as a pressed cover with a large raised panel has. Then the flat rest may be small. The widest skin is the sheet, not the top of the panel.
function coveredSheet(S) {
  const planes = S.faces
    .filter((f) => f.type === 'Plane')
    .sort((a, b) => b.area - a.area)
    .slice(0, 6);
  let best = null;
  for (const f0 of planes) {
    const ds = [];
    for (const g of S.faces)
      if (g !== f0 && g.type === 'Plane' && dot(g.n, f0.n) < -0.9999) {
        const d = dot(sub(f0.p, g.p), f0.n);
        if (d > 0.3 && d <= 6.05) ds.push(+d.toFixed(4));
      }
    for (const t of [...new Set(ds)].sort((a, b) => a - b).slice(0, 6)) {
      const k = skinFrom(S, f0, false, t);
      if (k.looped) continue;
      let own = 0,
        back = 0;
      for (const i of k.ids) {
        const f = S.faces[i];
        if (f.type !== 'Plane') continue;
        own += f.area;
        let b = 0;
        for (const g of S.faces)
          if (g.type === 'Plane' && dot(g.n, f.n) < -0.9999 && Math.abs(dot(sub(f.p, g.p), f.n) - t) < 0.02) b += g.area;
        back += Math.min(f.area, b);
      }
      const rim = S.area - (2 * S.volume) / t,
        even = rim > 0 && rim < 0.2 * S.area && own > 0.06 * S.area;
      if (back < 0.75 * own || own * t > 1.05 * S.volume || (!even && (2 * own < 0.55 * S.area || own * t < 0.6 * S.volume))) continue;
      const wide = spread(S, k.ids);
      if (!best || wide > best.wide * 1.01 || (wide > best.wide * 0.99 && own > best.own))
        best = { f0, t, own, wide, even, err: Math.abs(own * t - S.volume) / S.volume, sharp: false, ...k };
    }
  }
  return best;
}
// A tube is one section drawn out along an axis: only its two ends stand across it, and their area is twice the volume over the length. A block with a pocket has end walls or a floor as well.
// Its section holds a ring. Without a ring it is an open profile or a plate with ribs. A piece shorter than its section is only called a tube when the skins say so as well.
function tubeOf(S, skins) {
  const dirs = [];
  for (const f of S.faces) {
    const d = f.type === 'Plane' ? f.n : f.type === 'Cylinder' ? f.a : null;
    if (d && !dirs.some((k) => Math.abs(dot(k, d)) > 0.999)) dirs.push(d);
  }
  return dirs.slice(0, 40).some((d) => {
    if (!S.faces.some((f) => f.type === 'Plane' && Math.abs(dot(f.n, d)) > 0.999 && rings(S, f) > 1)) return false;
    let lo = Infinity,
      hi = -Infinity,
      across = 0;
    for (const e of S.edges)
      for (const p of e.pts || []) {
        const h = dot(p, d);
        lo = Math.min(lo, h);
        hi = Math.max(hi, h);
      }
    for (const f of S.faces)
      if (f.type === 'Plane' ? Math.abs(dot(f.n, d)) > 0.05 : !(f.type === 'Cylinder' && Math.abs(dot(f.a, d)) > 0.999)) across += f.area;
    if (!(hi > lo && across < (1.35 * 2 * S.volume) / (hi - lo))) return false;
    if (skins) return true;
    const end = S.faces
        .filter((f) => f.type === 'Plane' && Math.abs(dot(f.n, d)) > 0.999 && rings(S, f) > 1)
        .sort((a, b) => b.area - a.area)[0],
      P = end.edges.flatMap((j) => S.edges[j].pts || []),
      wide = Math.max(...P.map((p) => norm(sub(p, P[0]))));
    return hi - lo > wide && (2 * S.volume) / S.area < 0.12 * wide;
  })
    ? skins || {}
    : null;
}

export function unfold(S, sh, kf = 0.42, feats = []) {
  if (Array.isArray(kf)) {
    const T = kf,
      x = sh.t;
    let i = T.findIndex((q) => x <= q[0]);
    if (i < 0) i = T.length - 1;
    const a = T[Math.max(0, i - 1)],
      b = T[i];
    kf = a === b || x >= b[0] ? b[1] : x <= a[0] ? a[1] : a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
  } // a table by thickness
  const t = sh.t,
    place = new Map(),
    bends = [],
    raw = [];
  let trimmed = 0;
  const local = (f) => {
    if (f.type === 'Plane') {
      const x = unit(Math.abs(f.n[0]) < 0.9 ? cross(f.n, [1, 0, 0]) : cross(f.n, [0, 1, 0])),
        y = cross(f.n, x);
      return (p) => {
        const d = sub(p, f.p);
        return [dot(d, x), dot(d, y)];
      };
    }
    const ri = f.concave ? f.r : f.r - t,
      rn = ri + kf * t,
      d0 = sub(f.p, f.o),
      X = unit(add(d0, f.a, -dot(d0, f.a))),
      Y = cross(f.a, X);
    const s = f.concave ? 1 : -1; // keeps the frame right-handed as seen from outside
    return (p) => {
      const d = sub(p, f.o);
      return [dot(d, f.a), s * rn * Math.atan2(dot(d, Y), dot(d, X))];
    };
  };
  const rigid = (P, Q, p, q) => {
    const a = Math.atan2(q[1] - p[1], q[0] - p[0]) - Math.atan2(Q[1] - P[1], Q[0] - P[0]),
      c = Math.cos(a),
      s = Math.sin(a);
    return (v) => {
      const x = v[0] - P[0],
        y = v[1] - P[1];
      return [p[0] + x * c - y * s, p[1] + x * s + y * c];
    };
  };
  const l0 = local(sh.f0);
  place.set(sh.f0.i, l0);
  for (const l of sh.links) {
    const e = S.edges[l.e],
      A = place.get(l.a),
      B = local(S.faces[l.b]),
      p0 = e.pts[0],
      p1 = e.pts[e.pts.length - 1];
    let m = rigid(B(p0), B(p1), A(p0), A(p1));
    if (l.corner) {
      // drawn with sharp corners: assume inside radius = thickness
      const ri = t,
        ba = l.angle * (ri + kf * t),
        d = 2 * (ri + t) * Math.tan(l.angle / 2) - ba,
        cb = m(B(S.faces[l.b].p)),
        a = A(p0),
        b = A(p1),
        L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      let nx = -(b[1] - a[1]) / L,
        ny = (b[0] - a[0]) / L;
      if ((cb[0] - a[0]) * nx + (cb[1] - a[1]) * ny < 0) {
        nx = -nx;
        ny = -ny;
      }
      const outside = dot(sub(S.faces[l.b].p, S.faces[l.a].p), l.n1) < 0,
        k = outside ? -d : ba - 2 * ri * Math.tan(l.angle / 2),
        m0 = m;
      m = (v) => {
        const q = m0(v);
        return Math.abs((q[0] - a[0]) * nx + (q[1] - a[1]) * ny) < 1e-4 ? q : [q[0] + nx * k, q[1] + ny * k];
      };
      trimmed += k * L; // points on the bend line stay joined to the first face
      bends.push({ p: a, q: b, len: L, angle: (l.angle * 180) / Math.PI, ri });
    }
    place.set(l.b, (p) => m(B(p)));
  }
  // The rim of a dent, a bump or a pocket is no cut edge: there is material below it.
  // Holes that go through the feature stay holes: they are looked for one by one.
  const deep = feats
      .filter((g) => g.kind !== 'edge' && place.has(g.host.f.i))
      .map((g) => ({ g, holes: openings(S, g, buildLoops) }))
      .filter((d) => d.g.closed || d.holes.length),
    shut = new Set(deep.flatMap((d) => d.g.rims)),
    rims = [],
    bored = deep.flatMap((d) =>
      d.holes.flatMap((h) =>
        h.map((j) => {
          const e = S.edges[j],
            M = place.get(d.g.host.f.i);
          return { pts: e.pts.map(M), len: e.len, circle: e.type === 'Circle' && e.sweep > TAU - 1e-6 ? e.r : null };
        }),
      ),
    );
  let cutLen = 0,
    area = trimmed;
  for (const i of sh.ids) {
    const f = S.faces[i],
      M = place.get(i),
      k = f.type === 'Cylinder' ? ((f.concave ? f.r : f.r - t) + kf * t) / f.r : 1;
    area += f.area * k;
    if (f.type === 'Cylinder') {
      const ri = f.concave ? f.r : f.r - t,
        ax = f.edges.map((j) => S.edges[j]).filter((e) => e.type === 'Line');
      let lo = Infinity,
        hi = -Infinity;
      for (const j of f.edges)
        for (const q of S.edges[j].pts) {
          const d = dot(sub(q, f.o), f.a);
          lo = Math.min(lo, d);
          hi = Math.max(hi, d);
        }
      const d0 = sub(f.p, f.o),
        rad = add(d0, f.a, -dot(d0, f.a)),
        at = (d) => M(add(add(f.o, f.a, d), rad));
      if (ax.length) bends.push({ p: at(lo), q: at(hi), len: hi - lo, angle: (f.sweep * 180) / Math.PI, ri });
    }
    for (const j of f.edges) {
      const e = S.edges[j];
      if (e.seam || e.faces.filter((x) => sh.ids.includes(x)).length > 1) continue;
      const pts = e.pts.map(M);
      let len = 0;
      for (let q = 1; q < pts.length; q++) len += Math.hypot(pts[q][0] - pts[q - 1][0], pts[q][1] - pts[q - 1][1]);
      if (f.type === 'Plane' && !(trimmed && e.type === 'Line')) len = e.len;
      const full = e.type === 'Circle' && e.sweep > TAU - 1e-6,
        piece = { pts, len, circle: full && f.type === 'Plane' ? e.r : null };
      if (shut.has(j)) {
        rims.push(piece);
        continue;
      }
      cutLen += len;
      raw.push(piece);
    }
  }
  if (rims.length) {
    let r = buildLoops(rims, 0.05);
    if (r.open.length) r = buildLoops(rims, 0.002);
    if (r.open.length || !raw.length) {
      raw.push(...rims);
      cutLen += rims.reduce((s, x) => s + x.len, 0);
    } else area += r.loops.reduce((s, l) => s + (l.circle ? Math.PI * l.circle ** 2 : Math.abs(signedArea(l.pts))), 0);
  }
  if (bored.length) {
    raw.push(...bored);
    cutLen += bored.reduce((s, x) => s + x.len, 0);
    area -= buildLoops(bored, 0.05).loops.reduce((s, l) => s + (l.circle ? Math.PI * l.circle ** 2 : Math.abs(signedArea(l.pts))), 0);
  }
  const { loops, open } = buildLoops(raw, 0.05),
    parts = loops.length ? groupParts(loops, []) : [];
  if (!parts.length) return null;
  const main = parts.sort((a, b) => b.area - a.area)[0];
  const merged = groupParts(
    [main.outer, ...main.inners].map((l) => ({ pts: l.pts, len: l.len, circle: l.d ? l.d / 2 : null })),
    [],
  )[0];
  merged.bendSegs = bends;
  // keep real angles: rebuild bend groups from the measured lines
  const withBends = groupPartsWithBends(merged, bends);
  withBends.area = area;
  withBends.cut = cutLen;
  withBends.complete = open.length === 0;
  withBends.minRi = bends.length ? Math.min(...bends.map((b) => b.ri)) : null;
  withBends.sharp = !!sh.links.some((l) => l.corner);
  return withBends;
}

const groupPartsWithBends = (p, bends) => flatPart({ outer: p.outer, inners: p.inners, bends });

/* ---------- solid stock ---------- */

function cloud(S) {
  const out = [];
  for (const e of S.edges) if (!e.degenerate) for (const p of e.pts) out.push(p);
  for (const f of S.faces) if (f.type === 'Sphere' || f.type === 'Torus' || f.type === 'BSplineSurface') out.push(f.p);
  if (S.cloud) for (let i = 0; i < S.cloud.length; i += 3) out.push([S.cloud[i], S.cloud[i + 1], S.cloud[i + 2]]);
  return out;
}

function boxIn(pts, x, y, z) {
  const b = [x, y, z].map((d) => {
    let lo = Infinity,
      hi = -Infinity;
    for (const p of pts) {
      const v = dot(p, d);
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    return [lo, hi];
  });
  return { axes: [x, y, z], b, size: b.map((r) => r[1] - r[0]), vol: b.reduce((s, r) => s * (r[1] - r[0]), 1) };
}

function stockBox(S) {
  const pts = cloud(S);
  let best = boxIn(pts, [1, 0, 0], [0, 1, 0], [0, 0, 1]);
  for (const f of S.faces
    .filter((f) => f.type === 'Plane')
    .sort((a, b) => b.area - a.area)
    .slice(0, 4)) {
    for (const j of f.edges
      .map((i) => S.edges[i])
      .filter((e) => e.type === 'Line')
      .sort((a, b) => b.len - a.len)
      .slice(0, 3)) {
      const x = unit(sub(j.pts[1], j.pts[0])),
        z = f.n,
        c = boxIn(pts, x, cross(z, x), z);
      if (c.vol < best.vol * 0.999) best = c;
    }
  }
  return best;
}

// A round part is measured along its own axis and across it, so its size does not depend on how it lies in the file.
function roundBox(S, box, r) {
  if (!r) return box;
  const k = box.axes.findIndex((x) => Math.abs(dot(x, r.axis)) > 0.99999);
  if (k >= 0) {
    const size = box.size.map((v, i) => (i === k ? r.l : r.d));
    return size.every((v, i) => Math.abs(v - box.size[i]) < 0.05) ? { ...box, size, vol: r.d * r.d * r.l } : box;
  }
  const a = r.axis,
    side = S.faces.find(
      (f) => (f.type === 'Plane' ? f.n : f.type === 'Cylinder' && f.a) && Math.abs(dot(f.type === 'Plane' ? f.n : f.a, a)) < 1e-3,
    ),
    x = unit(side ? (side.type === 'Plane' ? side.n : side.a) : Math.abs(a[0]) < 0.9 ? cross(a, [1, 0, 0]) : cross(a, [0, 1, 0])),
    b = boxIn(cloud(S), a, x, cross(a, x));
  return { ...b, size: [r.l, r.d, r.d], vol: r.d * r.d * r.l };
}

// A feature in the middle of a round part: a hub or a collar, turned with the rest.
const onAxis = (g, r) => {
  const { f, x, y } = g.host,
    u = (g.b[0] + g.b[2]) / 2,
    v = (g.b[1] + g.b[3]) / 2,
    c = add(add(f.p, x, u), y, v);
  return norm(cross(sub(c, r.o), r.axis)) < 0.05;
};
function tryRound(S) {
  let cyl = S.faces.filter((f) => f.type === 'Cylinder' || f.type === 'Cone' || f.type === 'Torus');
  if (!cyl.length && S.faces.every((f) => f.type === 'Sphere' || f.type === 'Plane'))
    cyl = S.faces.filter((f) => f.type === 'Sphere').map((f) => ({ ...f, a: S.faces.find((g) => g.type === 'Plane')?.n || [0, 0, 1] }));
  if (!cyl.length) return null;
  const axes = [];
  for (const f of cyl) {
    const h = axes.find((x) => Math.abs(dot(x.a, f.a)) > 0.99999 && norm(cross(sub(f.o, x.o), x.a)) < 0.01);
    if (h) h.area += f.area;
    else axes.push({ a: f.a, o: f.o, area: f.area });
  }
  axes.sort((a, b) => b.area - a.area);
  const { a, o } = axes[0];
  let on = 0;
  for (const f of S.faces) {
    if (f.type === 'Plane') {
      if (Math.abs(dot(f.n, a)) > 0.9999) on += f.area;
    } else if (f.a && Math.abs(dot(f.a, a)) > 0.9999 && norm(cross(sub(f.o, o), a)) < 0.01) on += f.area;
    else if (f.type === 'Sphere' && norm(cross(sub(f.o, o), a)) < 0.01) on += f.area;
  }
  let R = 0,
    lo = Infinity,
    hi = -Infinity;
  for (const p of cloud(S)) {
    const d = sub(p, o),
      h = dot(d, a);
    lo = Math.min(lo, h);
    hi = Math.max(hi, h);
    R = Math.max(R, norm(add(d, a, -h)));
  }
  // The largest radius must belong to a surface that turns around this axis, for at least half a turn. Otherwise it is a block with round corners.
  const coax = (f) =>
      f.type === 'Sphere'
        ? norm(cross(sub(f.o, o), a)) < 0.01
        : f.a && Math.abs(dot(f.a, a)) > 0.9999 && norm(cross(sub(f.o, o), a)) < 0.01,
    reach = (f) => {
      let m = 0;
      const at = (p) => {
        const d = sub(p, o);
        m = Math.max(m, norm(add(d, a, -dot(d, a))));
      };
      for (const j of f.edges) S.edges[j].pts.forEach(at);
      at(f.p);
      return m;
    };
  const rim = S.faces
      .filter((f) => coax(f) && !f.concave && f.type !== 'Plane')
      .map((f) => ({ r: f.type === 'Cylinder' || f.type === 'Sphere' ? f.r : reach(f), w: f.type === 'Sphere' ? TAU : f.u[1] - f.u[0] })),
    outer = rim.reduce((m, f) => Math.max(m, f.r), 0),
    swept = rim.filter((f) => f.r > outer - 0.01).reduce((s, f) => s + f.w, 0);
  if (on / S.area < 0.8 || outer < R - 0.05 || swept < Math.PI) return null;
  const offAxis =
    S.faces.some((f) => f.type === 'Cylinder' && f.concave && !(Math.abs(dot(f.a, a)) > 0.9999 && norm(cross(sub(f.o, o), a)) < 0.01)) ||
    on / S.area < 0.995;
  return { d: 2 * R, l: hi - lo, offAxis, axis: a, o };
}

function findHoles(S) {
  const g = [];
  for (const f of S.faces)
    if (f.type === 'Cylinder' && f.concave) {
      const h = g.find((x) => Math.abs(x.r - f.r) < 1e-4 && Math.abs(dot(x.a, f.a)) > 0.99999 && norm(cross(sub(f.o, x.o), x.a)) < 0.005);
      let lo = Infinity,
        hi = -Infinity;
      const o = h ? h.o : f.o,
        a = h ? h.a : f.a;
      for (const j of f.edges)
        for (const p of S.edges[j].pts) {
          const d = dot(sub(p, o), a);
          lo = Math.min(lo, d);
          hi = Math.max(hi, d);
        }
      if (h) {
        h.sweep += f.sweep * (hi - lo);
        h.lo = Math.min(h.lo, lo);
        h.hi = Math.max(h.hi, hi);
      } else g.push({ r: f.r, a: f.a, o: f.o, sweep: f.sweep * (hi - lo), lo, hi });
    }
  const holes = [],
    corners = [];
  for (const h of g) {
    const L = h.hi - h.lo;
    if (h.sweep >= 0.9 * TAU * L) holes.push({ d: 2 * h.r, depth: L, a: h.a, o: h.o });
    else corners.push({ r: h.r, depth: L, a: h.a });
  }
  return { holes, corners };
}

// Wide cones around a hole. The tip of a drill and a broken edge do not count.
// In a thin sheet the cone can go all the way through, and no cylinder is left. A dimple is no such hole: there the sheet itself is formed, and a second cone stands behind the first.
function countSinks(S, holes, sh) {
  const on = [],
    faces = new Set();
  for (const f of S.faces)
    if (f.type === 'Cone' && f.concave) {
      const [lo, hi, tall] = coneSize(S, f);
      const h = holes.find(
        (x) =>
          hi > (1.5 * x.d) / 2 && hi - lo > 0.8 && lo > 0.3 && Math.abs(dot(x.a, f.a)) > 0.9999 && norm(cross(sub(f.o, x.o), x.a)) < 0.02,
      );
      if (h) faces.add(f.i);
      if (h && !on.some((x) => x.h === h && dot(x.n, f.n) > 0)) on.push({ h, n: f.n });
      const deep = Math.abs(hi - lo) > 0.8 && lo > 0.3 && sh && !h,
        near = (x, y) => Math.abs(dot(x.a, y.a)) > 0.9999 && norm(cross(sub(x.o, y.o), y.a)) < 0.02;
      if (
        deep &&
        Math.abs(tall - sh.t) < 0.02 &&
        S.faces.filter((x) => x.type === 'Cone' && x.concave && near(x, f)).reduce((s, x) => s + x.sweep, 0) > 0.98 * TAU &&
        !S.faces.some((x) => x.type === 'Cone' && !x.concave && near(x, f)) &&
        !holes.some((x) => near(x, f))
      ) {
        faces.add(f.i);
        if (!on.some((x) => x.cone && near(x.cone, f))) on.push({ cone: f, n: f.n });
      }
    }
  return { n: on.length, faces };
}

function countSetups(S, box) {
  const dirs = [];
  const push = (d) => {
    if (!dirs.some((x) => dot(x, d) > 0.999)) dirs.push(d);
  };
  for (const x of box.axes) {
    push(x);
    push(x.map((v) => -v));
  }
  for (const f of S.faces) if (f.type === 'Plane') push(f.n);
  const need = [];
  for (const f of S.faces) {
    if (f.type === 'Plane') {
      const k = box.axes.findIndex((x) => Math.abs(dot(x, f.n)) > 0.9999);
      if (k >= 0) {
        const v = dot(f.p, box.axes[k]);
        if (Math.abs(v - box.b[k][0]) < 0.01 || Math.abs(v - box.b[k][1]) < 0.01) continue;
      }
      const narrow = f.area / Math.max(...f.edges.map((j) => S.edges[j].len)) < 3;
      need.push((d) => {
        const c = dot(f.n, d);
        return c > 0.999 || Math.abs(c) < 0.001 || (narrow && c > 0.3);
      });
    } // a narrow slope is a chamfer, cut from above
    else if (f.type === 'Cylinder')
      need.push((d) => {
        const c = Math.abs(dot(f.a, d));
        if (c > 0.999) return true;
        return c < 0.001 && f.sweep < Math.PI - 0.01 && dot(normalAt(f, f.p), d) > 0;
      });
    else if (f.type === 'Cone' && f.sweep > Math.PI)
      need.push((d) => {
        const c = dot(f.a, d);
        return Math.abs(c) > 0.999 && dot(f.n, d) > -0.001;
      }); // a countersink or a turned edge is cut along its axis
    else need.push((d) => dot(f.n, d) > -0.001);
  }
  let left = need.slice(),
    used = [];
  while (left.length && used.length < 6) {
    let b = null,
      n = -1;
    for (const d of dirs) {
      const c = left.filter((q) => q(d)).length;
      if (c > n) {
        n = c;
        b = d;
      }
    }
    if (n <= 0) break;
    used.push(b);
    left = left.filter((q) => !q(b));
  }
  if (used.length < 2) return 2; // the clamped side is always cleaned in a second setup
  return Math.min(6, used.some((d) => used.some((e) => dot(d, e) < -0.999)) ? used.length : used.length + 1);
}

// A free surface that was saved as small planes: how many directions the planes of a part take that lie neither along nor across an axis of its block. 0 as soon as one round or free face is left.
function facetsOf(S, box) {
  if (S.faces.some((f) => f.type !== 'Plane')) return 0;
  const seen = [];
  for (const f of S.faces) {
    if (
      box.axes.some((a) => {
        const c = Math.abs(dot(a, f.n));
        return c > 0.9999 || c < 0.01;
      })
    )
      continue;
    if (!seen.some((n) => dot(n, f.n) > 0.9999)) seen.push(f.n);
  }
  return seen.length;
}

/* ---------- one solid to one part record ---------- */

export function analyseSolid(OC, solid, { mesh = true, kf = 0.42 } = {}) {
  const S = readSolid(OC, solid);
  if (!(S.volume > 0)) throw new ReadError('no-solid');
  const shown = meshOf(OC, solid, S);
  S.cloud = shown.pos;
  const round = tryRound(S),
    box = roundBox(S, stockBox(S), round),
    size = box.size.slice().sort((a, b) => b - a),
    { best, tube } = trySheet(S),
    sh = best || (tube ? null : coveredSheet(S)),
    holes = findHoles(S),
    sinks = countSinks(S, holes.holes, sh);
  const out = {
    kind: 'solid',
    volume: S.volume,
    area: S.area,
    size,
    faces: S.faces.length,
    freeform: S.faces.filter((f) => /BSpline|Bezier|Other|Offset|Revolution|Extrusion/.test(f.type)).length,
  };
  // A sheet has two skins and a cut edge, and without bends it is as high as it is thick. A milled tray can match the volume by chance.
  // Flanged holes, dents and bumps stand out of a sheet as well. Then the part is still a sheet, and they are named.
  // Solid pins and bosses alone say nothing: a machined plate with bosses looks the same. Such a part stays machined, and the price as sheet stands beside it.
  if (sh) {
    const flat = unfold(S, sh, kf);
    if (flat) {
      const t = sh.t,
        feats = relief(S, sh, sinks.faces),
        up = feats.filter((g) => g.kind === 'raised'),
        own = feats.some((g) => g.kind !== 'edge') ? unfold(S, sh, kf, feats) || flat : flat,
        skins = (2 * flat.area + flat.cut * t) / S.area,
        high = !flat.bends.length && size[2] > t * 1.05 + 0.05,
        even = best && skins > 0.9 && skins < 1.1,
        folded = flat.bends.length > 0 && !flat.sharp,
        tooled = up.filter((g) => pressed(g, t, folded)),
        cover = up.reduce((s, g) => s + g.solid + g.hollow + g.open, 0) / own.area,
        extra = Math.max(0, S.volume / (own.area * t) - 1),
        waves = up.length > 0 && up.every(bulge);
      const about = round && up.length > 0 && up.every((g) => onAxis(g, round)),
        formed =
          up.length > 0 &&
          !about &&
          up.every((g) => tooled.includes(g) || (t <= 3.2 && stud(g, t))) &&
          (tooled.length > 0 || folded) &&
          ((sh.even && waves) || (skins > 0.6 && cover < 0.5)) &&
          cover < 0.95;
      const sheet = {
        ...own,
        t,
        err: sh.err,
        volume: S.volume,
        relief: {
          raised: up.length,
          high: +Math.max(0, ...up.map((g) => Math.max(g.up, g.down))).toFixed(2),
          pressed: tooled.length,
          plain: up.filter((g) => !bulge(g)).length,
          studs: up.filter((g) => !tooled.includes(g) && stud(g, t)).length,
          extra: folded && !up.length && extra > 0.02 && extra < 0.3 ? +extra.toFixed(3) : 0,
          steps: feats.filter((g) => g.kind === 'step').length,
          edges: feats.filter((g) => g.kind === 'edge').length,
        },
      };
      if ((even && !high) || formed) out.sheet = sheet;
      else
        out.notSheet = {
          t,
          high: size[2],
          bends: flat.bends.length,
          ...((even || !best) && up.every((g) => !g.far && !sideWall(g, t)) && up.reduce((s, g) => s + g.w * g.h, 0) < 0.5 * own.area
            ? { sheet }
            : {}),
        };
    }
  }
  if (round) out.round = round;
  out.sinks = sinks.n;
  out.unread = S.faces.filter((f) => f.unread).length;
  out.solid = {
    stock: size,
    stockVol: box.vol,
    removed: Math.max(0, box.vol - S.volume),
    setups: countSetups(S, box),
    holes: holes.holes,
    minCorner: holes.corners.length ? Math.min(...holes.corners.map((c) => c.r)) : null,
    cornerDepth: holes.corners.length ? Math.max(...holes.corners.map((c) => c.depth / c.r)) : 0,
  };
  const thin = out.sheet && out.sheet.t <= 6.05 && out.sheet.t < size[1] / 3;
  // Two sharp bends in metal thicker than 3.2 mm, the thickest sheet with a published price: rather a milled channel. The price as bent sheet stands beside it.
  const channel = !!out.sheet?.sharp && out.sheet.bends.length > 1 && out.sheet.t > 3.2;
  out.process = round && !(thin && round.d > 8 * out.sheet?.t) ? 'turn' : thin && !channel ? 'sheet' : 'mill';
  if (tube && !round) out.tube = tube;
  out.sig = signature(S);
  out.inertia = S.inertia;
  const curved = S.faces.filter((f) => /BSpline|Bezier|Other|Offset|Revolution|Extrusion/.test(f.type)).reduce((s, f) => s + f.area, 0);
  out.shape = { left: S.volume / box.vol, wall: (2 * S.volume) / S.area, curved: curved / S.area, facets: facetsOf(S, box) };
  if (mesh) out.mesh = shown;
  return out;
}

function meshOf(OC, solid, S) {
  const d = Math.max(0.02, norm(sub(S.faces[0].p, S.faces[S.faces.length - 1].p)) / 800);
  const m = new OC.BRepMesh_IncrementalMesh(solid, d, false, 0.35, false),
    pos = [],
    nor = [],
    lines = [];
  for (const f of S.faces) {
    const loc = new OC.TopLoc_Location(),
      t = OC.BRep_Tool.Triangulation(f.sh, loc, 0);
    if (!t) {
      loc.delete();
      continue;
    }
    const tr = loc.Transformation(),
      n = t.NbNodes(),
      P = [];
    for (let i = 1; i <= n; i++) {
      const a = t.Node(i),
        b = a.Transformed(tr);
      P.push(V(b));
      a.delete();
      b.delete();
    }
    const rev = String(f.sh.Orientation?.()).includes('REVERSED');
    for (let i = 1; i <= t.NbTriangles(); i++) {
      const q = t.Triangle(i),
        a = P[q.Value(1) - 1],
        b = P[q.Value(rev ? 3 : 2) - 1],
        c = P[q.Value(rev ? 2 : 3) - 1],
        N = unit(cross(sub(b, a), sub(c, a)));
      pos.push(...a, ...b, ...c);
      nor.push(...N, ...N, ...N);
      q.delete?.();
    }
    loc.delete();
  }
  for (const e of S.edges)
    if (!e.degenerate && !e.seam) {
      const smooth =
        e.faces.length === 2 &&
        (() => {
          const a = normalAt(S.faces[e.faces[0]], e.mid),
            b = normalAt(S.faces[e.faces[1]], e.mid);
          return a && b && dot(a, b) > 0.9995;
        })();
      for (let i = 1; i < e.pts.length; i++) (smooth ? (lines.soft ||= []) : lines).push(...e.pts[i - 1], ...e.pts[i]);
    }
  m.delete();
  return {
    pos: Float32Array.from(pos),
    nor: Float32Array.from(nor),
    lines: Float32Array.from(lines),
    soft: Float32Array.from(lines.soft || []),
  };
}

// Identical solids in one file are one part made several times.
export function analyseFile(OC, bytes, opt) {
  const list = [],
    out = [];
  let bad = 0,
    why = '';
  for (const s of loadSolids(OC, bytes))
    try {
      list.push(analyseSolid(OC, s, opt));
    } catch (e) {
      bad++;
      why ||= String(e?.message || e?.code || e).slice(0, 160);
    } // one solid that fails does not stop the others
  if (!list.length) throw new ReadError('solid-fault', { why });
  if (bad) list[0].failed = { n: bad, why };
  // Equal numbers are not enough: a left and a right hand have the same volume, area and size, and need two programs.
  for (const p of list) {
    let kin = null;
    const h = out.find((q) => {
      if (!(
        Math.abs(q.volume - p.volume) < 1e-6 * p.volume &&
        Math.abs(q.area - p.area) < 1e-6 * p.area &&
        q.size.every((v, i) => Math.abs(v - p.size[i]) < 1e-3)
      ))
        return false;
      const m =
        match(q.sig, p.sig, p.size[0]) ||
        (q.inertia && p.inertia && q.inertia.every((v, i) => Math.abs(v - p.inertia[i]) <= 1e-5 * Math.abs(v)) ? 'unsure' : null);
      if (m === 'unsure') q.hands = true;
      if (m === 'mirror') kin ??= out.indexOf(q) + 1;
      return m === 'same' || m === 'unsure';
    });
    if (h) h.count++;
    else {
      p.count = 1;
      if (kin) p.mirrorOf = kin;
      out.push(p);
    }
  }
  for (const p of list) {
    delete p.sig;
    delete p.inertia;
  }
  return out;
}
