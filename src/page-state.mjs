// Between the pages and the shared functions: page state to request, request to page state, and both into and out of project.json. Pure.
import {
  PROCESS,
  MATERIAL,
  FINISH,
  HEAT,
  BATTERY,
  COVERS,
  MODE,
  CUSTOMS,
  DUTY_KIND,
  PART,
  ITEM,
  COST_REQUEST,
  back,
} from './cost-fields.mjs';
import { setProcess, fromForm, linesAsBends } from './cost-parts.mjs';
import { finishOK, MATERIALS, FINISHES, DESTS as CDESTS, EU_OTHER } from './cost-rates.mjs';
import { STAGE, PMODE, PDEST, RISK, FLAG, PLAN_REQUEST } from './plan-api.mjs';
import { LANES, DUR } from './plan-data.mjs';
import { INCH } from './geo-flat.mjs';
import { Checker, obj, toMM } from './check.mjs';
import { N } from './text.mjs';
import { PLACE as PLACE_SAY } from './people.mjs';
import { lineOf, known, costFromProject, planFromProject, twinWarnings } from './project.mjs';
import { PROCESSES, countryCode, portOf, against, AGAINST } from './project-fields.mjs';

const ONE_PART = obj(PART, ''),
  ONE_ITEM = obj(ITEM, '');
const given = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '')),
  word = (n) => (n == null ? '' : typeof n === 'string' ? n : n.en);
const read = (spec, v) => {
    const ck = new Checker(),
      o = v === undefined ? undefined : ck.run(spec, v);
    return { o, errors: ck.errors };
  },
  METAL = ['mill', 'turn'],
  ROLE = { circuit_board: 'pcba', cable: 'cable', packaging: 'packaging', bought: 'fastener', other: 'other' };

// Fields that could not be read, with what stood there: destination ("Japan").
export const oddNames = (odd, l) =>
  [
    ...new Set(
      odd.map((e) => {
        const k = e.pointer.replace(/^\/|\/$/g, ''),
          v = e.got;
        return v == null || typeof v === 'object' ? k : l === 'zh' ? `${k}（写的是「${v}」）` : `${k} ("${v}")`;
      }),
    ),
  ].join(l === 'zh' ? '、' : ', ');

/* ---------- cost page ---------- */
export function partRequest(p, i) {
  const f = p.src.form,
    s = p.src,
    sheet = p.process === 'sheet',
    flat = p.geo.kind === 'flat',
    dims =
      (f &&
        {
          sheet: {
            length_mm: f.w,
            width_mm: f.h,
            volume_percent: f.share,
            cut_length_mm: f.cut,
            holes: f.holes,
            hole_diameter_mm: f.holes ? f.d : null,
          },
          mill: { length_mm: f.w, width_mm: f.h, height_mm: f.z, volume_percent: f.fill, holes: f.holes, sides_machined: f.setups },
          turn: { diameter_mm: f.d, length_mm: f.l, volume_percent: f.fill, holes: f.holes },
        }[f.kind === 'laser' ? 'sheet' : f.kind]) ||
      (f && { length_mm: f.w, width_mm: f.h, height_mm: f.z, volume_percent: f.fill });
  return given({
    id: p.rid || `part${i + 1}`,
    name: p.auto ? null : p.name,
    file: s.key || (f ? null : s.name),
    body: p.body,
    ...dims,
    drawing_unit: s.type !== 'dxf' || s.guessed || s.scale === s.doc.unitScale ? null : s.scale === INCH ? 'inch' : 'mm',
    close_gaps_mm: s.closeGaps || null,
    dxf_layers:
      s.layers && Object.keys(s.layers).length
        ? Object.fromEntries(Object.entries(s.layers).map(([k, v]) => [k, v === 'skip' ? 'ignore' : v]))
        : null,
    process: back(PROCESS, p.process),
    material: p.asks.material ? null : back(MATERIAL, p.material),
    finish: back(FINISH, p.finish),
    pre_finish: p.pre && p.finish !== 'none' && finishOK(p.pre, p.process, p.material) ? back(FINISH, p.pre) : null,
    quantity_per_product: p.per,
    thickness_mm: (sheet || p.process === 'laser') && flat && !p.asks.t ? p.t : null,
    bends: sheet ? (p.bends ?? (f ? f.bends || 0 : p.bendsSaid ? p.geo.sheet.bends.length : null)) : null,
    folded_size_mm: sheet && flat && (p.bends ?? p.geo.sheet.bends.length) ? p.folded : null,
    tapped_holes: ['sheet', ...METAL].includes(p.process) ? p.taps : null,
    ...(sheet ? { countersinks: p.sinks, pressed_hardware: p.pems, weld_length_mm: p.weld, spot_welds: p.spots } : {}),
    tolerance_mm: METAL.includes(p.process) ? p.tol || 'standard' : null,
    heat_treatment: p.heat ? back(HEAT, p.heat) : null,
    laser_marking: p.mark,
    silk_screen_colors: p.silk,
    measurement_report: p.cmm,
    wire_cut_mm2: METAL.includes(p.process) ? p.wire : null,
    side_actions: p.process === 'mold' ? p.sideActions : null,
    sheet_price_cny_per_m2: p.process === 'laser' ? p.sheetPrice : null,
  });
}
export const itemRequest = (i) => {
  const on = i.unit > 0 || i.once > 0 || (i.minutes > 0 && i.kind === 'assembly');
  return given({
    id: i.id,
    name: word(i.name) || 'Item',
    kind: i.kind || 'bought',
    unit_price_usd: on && !(i.minutes > 0 && i.unit == null) ? i.unit || 0 : null,
    one_time_usd: on ? i.once : null,
    quantity_per_product: i.per,
    weight_kg: i.kg,
    minutes_per_product: i.kind === 'assembly' ? i.minutes : null,
    customs_material: back(DUTY_KIND, i.duty),
  });
};
// The quantity that is shown large on the page comes first.
export function costRequest(st, over, parts = st.parts) {
  const q = st.qty[st.pickQ] ?? st.qty[0],
    none = st.mode === 'none',
    far = st.dest === 'XX',
    own = st.cls === 'own' || far,
    m = st.more || {};
  return given({
    name: word(st.name),
    seller: st.seller || null,
    parts: parts.map((p) => partRequest(p, st.parts.indexOf(p))),
    bought_items: st.items.map(itemRequest),
    quantities: [q, ...new Set(st.qty.filter((x) => x !== q))],
    destination: st.dest ? { country: far || st.dest === 'EU' ? st.country || st.dest : st.dest } : given({ country: st.country }),
    freight: given({
      mode: back(MODE, st.mode),
      quoted_usd: none ? null : st.freightOwn,
      ...(none ? {} : m.freight),
      quoted_for_quantity: none || st.freightOwn == null ? null : (st.freightFor ?? st.qty[st.pickQ]),
      quote_includes: none || st.freightOwn == null ? null : st.freightScope,
    }),
    customs: none ? null : given({ class: back(CUSTOMS, st.cls), duty_rate_percent: own ? st.ownRate : null }),
    chinese_vat: m.chinese_vat,
    first_order: m.first_order,
    rate_overrides: Object.keys(over).length ? { ...over } : null,
  });
}
// Dimensions of a request as the form of the page. null: something is missing.
export function formOf(r) {
  const k = PROCESS[r.process] || (r.diameter_mm != null ? 'turn' : r.thickness_mm != null && r.height_mm == null ? 'sheet' : null),
    need = {
      sheet: ['length_mm', 'width_mm', 'thickness_mm'],
      laser: ['length_mm', 'width_mm', 'thickness_mm'],
      turn: ['diameter_mm', 'length_mm'],
    }[k] || ['length_mm', 'width_mm', 'height_mm'];
  if (!k || need.some((x) => r[x] == null)) return null;
  const board = k === 'sheet' || k === 'laser';
  return {
    kind: k,
    name: r.name || '',
    share: board ? (r.volume_percent ?? null) : null,
    cut: board ? (r.cut_length_mm ?? null) : null,
    w: r.length_mm,
    h: r.width_mm,
    t: r.thickness_mm,
    z: r.height_mm,
    d: k === 'turn' ? r.diameter_mm : (r.hole_diameter_mm ?? 5),
    l: r.length_mm,
    fill: r.volume_percent ?? 60,
    holes: r.holes ?? 0,
    bends: r.bends ?? 0,
    setups: r.sides_machined ?? 2,
  };
}
// Puts the fields of a checked request on a part of the page. Returns the names of the fields that do not suit the part.
export function applyPart(p, r) {
  const odd = [],
    proc = PROCESS[r.process];
  if (r.id) p.rid = r.id;
  if (r.name && !p.src.form) {
    p.name = r.name;
  }
  if (proc && proc !== p.process) {
    if (
      ((proc === 'sheet' || proc === 'laser') && !p.geo.sheet) ||
      (p.geo.kind === 'flat' && proc !== 'sheet' && proc !== 'laser') ||
      (proc === 'turn' && !p.geo.round)
    )
      odd.push('process');
    else setProcess(p, proc);
  }
  if (r.material) {
    const m = MATERIAL[r.material];
    if (MATERIALS[m].p.includes(p.process)) {
      p.material = m;
      p.asks.material = false;
    } else odd.push('material');
  }
  if (r.finish) {
    if (finishOK(FINISH[r.finish], p.process, p.material)) p.finish = FINISH[r.finish];
    else odd.push('finish');
  }
  if (r.pre_finish) {
    if (p.finish !== 'none' && finishOK(FINISH[r.pre_finish], p.process, p.material)) p.pre = FINISH[r.pre_finish];
    else odd.push('pre_finish');
  }
  if (r.thickness_mm != null && p.geo.kind === 'flat') {
    p.t = r.thickness_mm;
    p.asks.t = false;
  }
  if (r.bends != null && p.geo.sheet && !p.src.form) {
    p.bends = r.bends === p.geo.sheet.bends.length ? null : r.bends;
    p.bendsSaid = true;
    if (!p.issues?.some((x) => x.code === 'several')) linesAsBends(p);
  }
  if (r.folded_size_mm) p.folded = r.folded_size_mm;
  if (r.quantity_per_product != null) p.per = r.quantity_per_product;
  Object.assign(p, {
    taps: r.tapped_holes || 0,
    sinks: r.countersinks || 0,
    pems: r.pressed_hardware || 0,
    weld: r.weld_length_mm || 0,
    tol: r.tolerance_mm || 'standard',
    spots: r.spot_welds || 0,
    heat: HEAT[r.heat_treatment] || null,
    mark: !!r.laser_marking,
    silk: r.silk_screen_colors || 0,
    cmm: !!r.measurement_report,
    wire: r.wire_cut_mm2 || 0,
    sideActions: r.side_actions || 0,
    sheetPrice: r.sheet_price_cny_per_m2 ?? null,
  });
  return odd;
}
export function typedPart(r) {
  const f = formOf(r);
  if (!f) return null;
  const p = fromForm(f);
  applyPart(p, r);
  return p;
}
// Everything of a request except the parts, as page state. Fields that cannot be read are named in odd.
export function costState(q, shown) {
  const odd = [],
    o = {},
    F = COST_REQUEST.fields,
    get = (k, f = F[k]) => {
      if (q[k] == null) return undefined;
      const r = read(f, q[k]);
      odd.push(...r.errors.map((e) => ({ ...e, pointer: '/' + k + e.pointer })));
      return r.o;
    };
  if (q.name) o.name = q.name;
  o.seller = get('seller') || null;
  let qs = (shown || q.quantities || []).filter((n) => Number.isInteger(n) && n > 0 && n <= 1000);
  const first = q.quantities?.[0];
  if (first != null && !qs.includes(first)) qs = [first, ...qs];
  if (qs.length) {
    qs = [...new Set(qs)].slice(0, 3);
    for (const n of [10, 50, 100, 200, 500]) if (qs.length < 3 && !qs.includes(n)) qs.push(n);
    o.qty = qs;
    o.pickQ = Math.max(0, qs.indexOf(first));
  }
  const c = countryCode(q.destination?.country ?? q.destination);
  if (c) {
    o.dest = EU_OTHER.includes(c) ? 'EU' : CDESTS[c] && c !== 'XX' ? c : 'XX';
    o.country = c;
  } else {
    const raw = q.destination?.country ?? q.destination;
    if (raw != null && raw !== '' && (typeof raw === 'string' || typeof raw === 'number')) {
      o.dest = '';
      o.country = String(raw);
    }
  }
  const fr = get('freight');
  if (fr?.mode) {
    o.mode = MODE[fr.mode];
    o.freightOwn = fr.quoted_usd ?? null;
    o.freightScope = fr.quote_includes ?? null;
    o.freightCovers = COVERS[fr.quote_includes] ?? null;
    o.freightFor = fr.quoted_usd == null ? null : (fr.quoted_for_quantity ?? q.quantities?.[0] ?? null);
  } else if (q.freight != null && !odd.length) odd.push({ pointer: '/freight' });
  const cu = get('customs');
  if (cu) {
    o.cls = CUSTOMS[cu.class];
    o.ownRate = cu.duty_rate_percent ?? null;
  }
  const more = given({
    freight:
      fr &&
      given({
        remote_area: fr.remote_area || null,
        lithium_battery: fr.lithium_battery === 'none' ? null : fr.lithium_battery,
        quoted_on: fr.quoted_on,
      }),
    chinese_vat: get('chinese_vat'),
    first_order: q.first_order,
  });
  if (more.freight && !Object.keys(more.freight).length) delete more.freight;
  o.more = more;
  o.vatCN = more.chinese_vat === 'domestic_with_vat';
  o.remote = !!more.freight?.remote_area;
  o.battery = BATTERY[more.freight?.lithium_battery] || null;
  o.items = (q.bought_items || []).map((x, i) => {
    const r = read(ONE_ITEM, x),
      y = r.o || {};
    odd.push(...r.errors);
    return {
      id: y.id || 'i' + (i + 1),
      name: y.name || 'Item',
      kind: y.kind || 'bought',
      unit: y.unit_price_usd ?? null,
      once: y.one_time_usd ?? null,
      per: y.quantity_per_product || 1,
      kg: y.weight_kg ?? 0,
      minutes: y.minutes_per_product ?? null,
      duty: DUTY_KIND[y.customs_material] || (y.kind === 'packaging' ? 'plastic' : 'elec'),
    };
  });
  o.parts = (q.parts || []).map((x) => {
    const r = read(ONE_PART, x);
    odd.push(...r.errors);
    return r.o || {};
  });
  o.over = get('rate_overrides') || {};
  return { state: o, odd };
}

/* ---------- date page ---------- */
const RADIO = { none: 'none', module: 'certified_module', own: 'own_design' },
  CELL = { none: 'none', tested: 'tested_cell', new: 'new_pack' },
  SHOWN = [
    'sheet_metal',
    'cnc_parts',
    'printed_3d',
    'molded_parts',
    'surface_finish',
    'cosmetic_finish',
    'circuit_board',
    'electronics_not_in_stock',
    'approval_tests',
    'assembly',
    'packaging',
    'inspection',
  ];
export function planRequest(st, over) {
  const metal = st.sheet || st.cnc,
    ok = { surface_finish: metal, cosmetic_finish: metal, electronics_not_in_stock: st.pcb, approval_tests: st.pcb },
    product = {};
  for (const [k, f] of Object.entries(FLAG)) {
    const on = !!st[f] && (k in ok ? !!ok[k] : true);
    if (on || SHOWN.includes(k)) product[k] = on;
  }
  if (st.pcb && st.radio !== 'none') product.radio = RADIO[st.radio];
  else product.radio = 'none';
  product.battery = CELL[st.battery];
  const { finish_type, ...more } = st.more || {};
  if (finish_type && product.surface_finish) product.finish_type = finish_type;
  return given({
    name: st.name,
    start_date: st.start,
    needed_by: st.need,
    quantity: st.qty,
    pieces_per_product: metal ? st.per : 1,
    prototype_rounds: st.stage >= 3 ? 0 : st.rounds,
    already_done: back(STAGE, st.stage === 4 && !st.mold ? 3 : st.stage),
    product,
    destination: back(PDEST, st.dest),
    freight_mode: back(PMODE, st.mode),
    risks_taken: Object.keys(RISK).filter((k) => st[RISK[k]]),
    duration_overrides: Object.keys(over).length
      ? Object.fromEntries(Object.entries(over).map(([k, v]) => [k, { typical: v[1], long: v[2] }]))
      : null,
    ...more,
  });
}
const SAVED = ['order_style', 'extra_steps', 'setbacks', 'customs_check'],
  KEEP = [...SAVED, 'status_date', 'actual_dates', 'promised_dates', 'prototype_decision', 'factory_closing'];
export function planState(q) {
  const odd = [],
    o = {},
    get = (k) => {
      if (q[k] == null) return undefined;
      const r = read(PLAN_REQUEST.fields[k], q[k]);
      odd.push(...r.errors.map((e) => ({ ...e, pointer: '/' + k + e.pointer })));
      return r.o;
    },
    set = (k, v) => {
      if (v !== undefined && v !== null) o[k] = v;
    };
  set('name', get('name'));
  set('start', get('start_date'));
  set('need', get('needed_by'));
  set('qty', get('quantity'));
  set('per', get('pieces_per_product'));
  const n = get('prototype_rounds');
  if (n > 0) o.rounds = n;
  const s = get('already_done');
  if (s) o.stage = STAGE[s];
  const d = get('destination'),
    m = get('freight_mode');
  if (d) o.dest = PDEST[d];
  if (m) {
    if (!o.dest || LANES[o.dest][PMODE[m]]) o.mode = PMODE[m];
    else odd.push({ pointer: '/freight_mode' });
  }
  const p = get('product') || {};
  for (const [k, f] of Object.entries(FLAG)) o[f] = !!p[k];
  o.radio = back(RADIO, p.radio || 'none');
  o.battery = back(CELL, p.battery || 'none');
  const risks = get('risks_taken') || [];
  for (const [k, f] of Object.entries(RISK)) o[f] = risks.includes(k);
  o.more = given(Object.fromEntries(KEEP.map((k) => [k, q[k]])));
  if (p.finish_type) o.more.finish_type = p.finish_type;
  const over = {};
  for (const [k, v] of Object.entries(q.duration_overrides || {})) {
    const t = typeof v === 'number' ? v : v?.typical,
      l = typeof v === 'number' ? v : (v?.long ?? t);
    if (DUR[k] && t >= 0 && l >= 0 && t <= 400 && l <= 600) over[k] = [Math.min(DUR[k][3], t), t, l];
    else odd.push({ pointer: '/duration_overrides/' + k });
  }
  return { state: o, over, odd };
}

/* ---------- into project.json ---------- */
export const newProject = (name, zh, day) => ({
  schema: 'project/1',
  schema_version: '1.0',
  project: { id: 'project-' + day, title_en: zh ? null : name || null, title_zh: zh ? name || null : null, created: day },
  sources: [],
  parties: [],
  files: [],
  parts: [],
  lines: [],
  decisions: [],
  requests: [],
  replies: [],
  quotes: [],
  inspections: [],
  changes: [],
  handovers: [],
  events: [],
  estimates: [],
});
const hasZh = (s) => /[\u3400-\u9fff]/.test(s || ''),
  next = (l, p) => {
    let n = l.length + 1;
    while (l.some((x) => x.id === p + n)) n++;
    return p + n;
  };
// A name that the request can read back, in both languages. Otherwise the plain id is written.
const readable = (spec, id, n) => (n && read(spec, n.en).o === id ? { v: n.en, v_zh: n.zh } : { v: id });
// assumed: names of values that stand on the page and that nobody chose. They become no line, so the record does not state them as facts.
// The names of those values that the opened record did not state either. They are saved with this mark, so that the next page and the command line know it.
const notChosen = (W, was, l) => {
  const guess = was.defaults.map((x) => x.field),
    out = l.filter(([f, k, v]) => W.assumed.includes(f) && (v == null || guess.includes(k))).map((x) => x[1]);
  return out.length ? out : null;
};
function writer(P, page, day, assumed = []) {
  const W = { P, day, written: [], kept: [], assumed: [], words: [], src: next(P.sources, 'S') };
  W.line = (field, part, value, same, text) => {
    const x = lineOf(P, field, part);
    if (!known(x) && assumed.includes(part ? `${field}:${part}` : field)) {
      W.assumed.push(field);
      return;
    }
    if (same && known(x)) return;
    const name = part ? P.parts.find((p) => p.id === part)?.name_en || part : null,
      quote = `${name ? name + ', ' : ''}${text}`;
    if (x?.value.status === 'settled') {
      W.kept.push({ line_id: x.id, field, record: x.value.v, page: value.v });
      return;
    }
    const v = { ...value, status: 'said', basis: 'stated', src: [W.src], quote, date: day };
    if (x) {
      if (x.value.v != null) x.history = [...(x.history || []), x.value];
      x.value = v;
    } else P.lines.push({ id: next(P.lines, 'L'), ...(part ? { part } : {}), field, value: v });
    W.words.push(quote);
    W.written.push(field);
  };
  W.end = () => {
    if (W.words.length)
      P.sources.push({
        id: W.src,
        kind: 'file',
        received: day,
        url_or_path: page,
        lang: 'en',
        text: `Entered in ${page} on ${day}:\n${W.words.join('\n')}`,
      });
    P.project.updated = day;
    return { project: P, written: W.written, kept: W.kept, assumed: W.assumed };
  };
  return W;
}
const title = (P, name) => {
  if (!name) return;
  const k = hasZh(name) ? 'title_zh' : 'title_en';
  if (P.project[k] !== name && P.project.title_en !== name && P.project.title_zh !== name) P.project[k] = name;
};
const common = (W, q, r, country, mode, fits) => {
  const n = q.quantities?.[0] ?? q.quantity,
    m = r.quantities?.[0] ?? r.quantity,
    rc = countryCode(r.destination?.country ?? r.destination);
  W.line('quantity_batch', null, { v: n, unit: 'products' }, m === n, `quantity: ${n} products`);
  if (country && country !== 'XX') W.line('delivery_country', null, { v: country }, fits ?? country === rc, `delivery country: ${country}`);
  W.line('freight_mode', null, { v: mode }, r.freight_mode === mode, `freight: ${mode}`);
};
const sizeOf = (x) => (known(x) ? (toMM(x.value.v, x.value.unit) ?? x.value.v) : null);
// base: a record that was opened, or null. q: the request of the page. The words that a person settled are never overwritten.
export function costToProject(base, q, { day, shown, assumed = [], page = 'part-cost-estimate.html' }) {
  const P = structuredClone(base || newProject(q.name, hasZh(q.name), day));
  title(P, q.name);
  const free = [...assumed],
    W = writer(P, page, day, free),
    ids = {},
    rest = {
      quantities: shown || q.quantities,
      ...given({
        seller: q.seller,
        customs: q.customs,
        chinese_vat: q.chinese_vat,
        first_order: q.first_order,
        rate_overrides: q.rate_overrides,
      }),
    },
    { mode, ...fr } = q.freight;
  if (Object.keys(fr).length) rest.freight = { mode, ...fr };
  if (q.destination.country === 'XX') rest.destination = q.destination;
  const land = q.destination.country === 'XX' || countryCode(q.destination.country) ? q.destination.country : null;
  const before = costFromProject(P),
    old = before.request,
    was = (id) => (old.parts || []).find((x) => x.id === id) || {},
    nm = read(COST_REQUEST.fields.freight, old.freight).o?.mode;
  common(W, q, { ...old, freight_mode: nm }, land, mode);
  if (W.assumed.includes('quantity_batch')) rest.quantities = q.quantities;
  if (W.assumed.includes('delivery_country')) rest.destination = q.destination;
  if (W.assumed.includes('freight_mode')) rest.freight = { mode, ...fr };
  const free1 = notChosen(W, before, [
    ['quantity_batch', 'quantities', old.quantities],
    ['delivery_country', 'destination', old.destination],
    ['freight_mode', 'freight', old.freight?.mode],
  ]);
  if (free1) rest.not_chosen = free1;
  for (const r of q.parts || []) {
    let p = P.parts.find((x) => x.id === r.id);
    if (!p) {
      p = { id: next(P.parts, 'P'), kind: 'make', process: null, per_set: 1, files: [] };
      P.parts.push(p);
    }
    ids[r.id] = p.id;
    if (assumed.includes('finish:' + r.id)) free.push('finish:' + p.id);
    const o = read(ONE_PART, given(was(p.id))).o || {},
      { id, name, file, process, material, finish, quantity_per_product: n, thickness_mm: t, ...cost } = r;
    void id;
    if (name && p.name_en !== name && p.name_zh !== name) p[hasZh(name) ? 'name_zh' : 'name_en'] = name;
    if (!p.name_en && !p.name_zh) p.name_en = 'Part ' + p.id.replace(/\D/g, '');
    p.kind = 'make';
    p.process = Object.keys(PROCESSES).find((k) => PROCESSES[k][2] === process) || p.process;
    p.per_set = n ?? 1;
    if (file) {
      let f = P.files.find((x) => x.part === p.id && x.name.split(/[\\/]/).pop() === file);
      if (!f) {
        f = { id: next(P.files, 'F'), name: file, role: 'geometry', part: p.id };
        P.files.push(f);
      }
      p.files = [f.id, ...(p.files || []).filter((x) => x !== f.id)];
    }
    if (material)
      W.line(
        'material',
        p.id,
        readable(PART.material, material, MATERIALS[MATERIAL[material]].n),
        o.material === material,
        `material: ${readable(PART.material, material, MATERIALS[MATERIAL[material]].n).v}`,
      );
    W.line(
      'finish',
      p.id,
      finish === 'none' ? { v: 'none', v_zh: '不处理' } : readable(PART.finish, finish, FINISHES[FINISH[finish]].n),
      o.finish === finish,
      `finish: ${finish === 'none' ? 'none' : readable(PART.finish, finish, FINISHES[FINISH[finish]].n).v}`,
    );
    if (t != null) {
      const x = lineOf(P, 'thickness', p.id);
      W.line('thickness', p.id, { v: t, unit: 'mm' }, sizeOf(x) === t, `thickness: ${t} mm`);
      if (sizeOf(lineOf(P, 'thickness', p.id)) !== t) cost.thickness_mm = t;
    }
    p.cost = given(
      Object.fromEntries(
        Object.entries(cost).filter(
          ([k, v]) => !(v === 0 && PART[k]?.def === 0) && v !== false && !(k === 'tolerance_mm' && v === 'standard'),
        ),
      ),
    );
  }
  const odd = [];
  for (const x of q.bought_items || []) {
    if (x.kind === 'assembly') {
      odd.push(x);
      continue;
    }
    let p = P.parts.find((y) => y.id === x.id);
    if (!p) {
      p = { id: next(P.parts, 'P'), kind: 'buy', process: ROLE[x.kind] || 'other', files: [] };
      P.parts.push(p);
    }
    ids[x.id] = p.id;
    const { id, name, kind, quantity_per_product: n, ...cost } = x;
    void id;
    if (p.name_en !== name && p.name_zh !== name) p[hasZh(name) ? 'name_zh' : 'name_en'] = name;
    p.per_set = n || 1;
    p.cost = { ...cost, kind };
  }
  if (odd.length) rest.bought_items = odd;
  P.cost_inputs = rest;
  const here = new Set(Object.values(ids));
  return {
    ...W.end(),
    ids,
    not_on_page: P.parts
      .filter((p) => !here.has(p.id) && p.kind !== 'buyer_supplied' && (p.kind !== 'make' || PROCESSES[p.process]?.[2]))
      .map((p) => p.id),
  };
}
export function planToProject(base, q, { day, view, assumed = [], page = 'delivery-date-planner.html' }) {
  const P = structuredClone(base || newProject(q.name, hasZh(q.name), day));
  title(P, q.name);
  const W = writer(P, page, day, assumed),
    before = planFromProject(P),
    old = before.request,
    place = lineOf(P, 'delivery_country'),
    land = known(place),
    T = land ? place.value.v : null,
    free = assumed.includes('delivery_country'),
    kind = land ? against(T, q.destination) : null,
    stays =
      land &&
      (free ||
        !kind ||
        portOf(old.destination) === q.destination ||
        (place.value.status !== 'settled' && kind !== 'coast' && !(countryCode(T) && portOf(old.destination)))),
    unchosen = P.schedule?.not_chosen?.includes?.('destination'),
    nm = read(PLAN_REQUEST.fields.freight_mode, old.freight_mode).o,
    country = { US_EAST: 'US', US_WEST: 'US', CA_EAST: 'CA', CA_WEST: 'CA', EU_NORTH: null }[q.destination];
  common(W, q, { ...old, freight_mode: nm }, country === undefined ? q.destination : country, q.freight_mode, land ? stays : undefined);
  W.line('needed_by', null, { v: q.needed_by }, old.needed_by === q.needed_by, `goods needed by ${q.needed_by}`);
  if (q.prototype_rounds > 0)
    W.line(
      'prototype_rounds',
      null,
      { v: q.prototype_rounds, unit: 'rounds' },
      old.prototype_rounds === q.prototype_rounds,
      `prototype rounds: ${q.prototype_rounds}`,
    );
  P.schedule = { ...P.schedule, start_date: q.start_date, already_done: q.already_done, risks_taken: q.risks_taken || [] }; // Only what differs from what the parts say, so that a part added later still counts.
  const S = { ...P.schedule };
  for (const k of [
    'product',
    'destination',
    'freight_mode',
    'needed_by',
    'quantity',
    'prototype_rounds',
    'pieces_per_product',
    'duration_overrides',
    'view',
    'not_chosen',
    ...SAVED,
  ])
    delete S[k];
  const coast = P.schedule.destination;
  P.schedule = S;
  const own = planFromProject(P).request,
    product = Object.fromEntries(
      Object.entries(q.product).filter(
        ([k, v]) => (v || own.product[k]) && v !== (own.product[k] ?? (k === 'radio' || k === 'battery' ? 'none' : false)),
      ),
    );
  // The record names the country, and nobody chose a place here: the line keeps saying where the goods go, beside the port that was saved before.
  P.schedule = {
    ...S,
    ...given({
      destination: land && free ? (unchosen ? null : coast) : q.destination,
      not_chosen: notChosen(
        W,
        before,
        ['needed_by', 'quantity', ...(land ? [] : ['destination']), 'freight_mode', 'prototype_rounds'].map((k) => [
          { quantity: 'quantity_batch', destination: 'delivery_country' }[k] || k,
          k,
          old[k],
        ]),
      ),
      freight_mode: q.freight_mode,
      needed_by: W.assumed.includes('needed_by') ? q.needed_by : null,
      quantity: W.assumed.includes('quantity_batch') ? q.quantity : null,
      prototype_rounds: W.assumed.includes('prototype_rounds') ? q.prototype_rounds : null,
      product: Object.keys(product).length ? product : null,
      pieces_per_product: q.pieces_per_product === (own.pieces_per_product ?? 1) ? null : q.pieces_per_product,
      duration_overrides: q.duration_overrides,
      ...Object.fromEntries(SAVED.map((k) => [k, q[k]])),
      view,
    }),
  };
  return W.end();
}

/* ---------- out of project.json ---------- */
// Facts for which the opened record states two values. They stand first on the page and in its result. now: the request that the page makes.
// chosen: a person chose the destination on the page.
export function pageTwins(P, now, chosen) {
  if (!P?.lines?.length) return [];
  const cost = !now || 'quantities' in now,
    { request, from, faults, coastOpen, beaten } = cost ? costFromProject(P) : planFromProject(P),
    c = lineOf(P, 'delivery_country');
  const at = (q, f) => f.split('.').reduce((o, k) => (Array.isArray(o) ? o.find((x) => x?.id === k) : o?.[k]), q),
    norm = (f, v) => {
      const k = f.split('.'),
        spec = k[0] === 'parts' ? PART[k[2]] : cost ? null : PLAN_REQUEST.fields[k[0]];
      if (Array.isArray(v)) v = v[0];
      if (k[0] === 'destination' && cost) return countryCode(v) || v;
      const r = spec && v != null ? read(spec, v) : null;
      return JSON.stringify(r && !r.errors.length ? r.o : v);
    };
  // The dates of the page are for the destination on the page. When the country of the project does not say the same, that stands at the top.
  const at0 = `/project/lines/${P.lines.indexOf(c)}`,
    far = [];
  if (!cost && now.destination && known(c)) {
    const T = c.value.v,
      kind = against(T, now.destination),
      place = PLACE_SAY[now.destination] || [now.destination, ' ' + now.destination],
      unread = read(PLAN_REQUEST.fields.destination, request.destination).errors.length,
      say = kind ? AGAINST[kind] : null,
      line = (en, zh) =>
        far.push({
          code: 'TWO_VALUES',
          pointer: at0,
          detail: N(`${en} The dates here are for ${place[0]}.`, `${zh}下面的日期是按${place[1]}算的。`),
        });
    if (coastOpen && !kind && !beaten) {
      if (!chosen)
        line(
          `The project names ${countryCode(T) === 'US' ? 'the United States' : 'Canada'} (${c.id}) without a coast.`,
          `项目里只写了${countryCode(T) === 'US' ? '美国' : '加拿大'}（${c.id}），没写哪一岸。`,
        );
    } else if (kind || (!chosen && (unread || beaten)))
      line(
        `The project says that the goods go to ${T} (${c.id}).${say ? ' ' + say.en : unread && !kind ? ' That is not exact enough.' : ''}${beaten && !chosen ? ` The port saved in it is for ${PLACE_SAY[beaten]?.[0] || beaten}.` : ''}`,
        `项目里写的送货国家是 ${T}（${c.id}）${say ? '，' + say.zh : unread && !kind ? '，还不够具体。' : '。'}${beaten && !chosen ? `里面存的港口是${PLACE_SAY[beaten]?.[1] || ' ' + beaten}。` : ''}`,
      );
  }
  return [
    ...far,
    ...faults
      .filter((f) => cost || !now.destination || f.pointer !== at0)
      .map((f) =>
        f.code !== 'QUANTITY_NOT_CLEAR'
          ? f
          : {
              ...f,
              detail: N(
                `The quantity in the record reads "${lineOf(P, 'quantity_batch').value.v}". The quantities on this page are used here.`,
                `项目里的批量数量写的是“${lineOf(P, 'quantity_batch').value.v}”，看不出是哪一个数。这次按页面上的数量算。`,
              ),
            },
      ),
    ...twinWarnings(P, from, (f) => {
      const v = at(now, f);
      return v != null && norm(f, v) !== norm(f, at(request, f)) && N('The value on this page is used here.', '这次按页面上的值算。');
    }),
  ];
}
// The same request as on the command line. shown: the quantities in the order of the page.
// guessed: the values that nobody chose, although the record holds them.
export const costFromRecord = (P) => {
  const { request, defaults, unmade } = costFromProject(P),
    l = P.cost_inputs?.quantities;
  return {
    request,
    unmade,
    guessed: defaults.map((x) => x.field),
    shown: !Array.isArray(l) ? undefined : known(lineOf(P, 'quantity_batch')) ? l : [...l].sort((a, b) => a - b),
  };
};
export function planFromRecord(P) {
  const { request: r, defaults, coastOpen, beaten } = planFromProject(P);
  if (r.destination === 'CA') r.destination = 'CA_EAST';
  if (r.freight_mode === 'ex_works') delete r.freight_mode;
  return {
    request: r,
    guessed: [...defaults.map((x) => x.field), ...(coastOpen || beaten ? ['destination'] : [])],
    view: P.schedule?.view,
  };
}
