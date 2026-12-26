// Page state to request, to project.json and back: the numbers and the fields stay the same. Run: node test/page-state.test.mjs [N]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { runFull, applySteps, Checker, readProject } from '../api.mjs';
import { nodeEnv } from '../env-node.mjs';
import { fromForm, fromDXF, setProcess, reform, checks } from '../cost-parts.mjs';
import { finishOK, FINISHES, MATERIALS, DESTS, RATES } from '../cost-rates.mjs';
import { MATERIAL, FINISH, PART, COST_REQUEST } from '../cost-fields.mjs';
import { valueOf } from '../cost-consts.mjs';
import { orderCost } from '../cost-model.mjs';
import { noPlatform } from '../cost-extra.mjs';
import { ship } from '../cost-ship.mjs';
import {
  costRequest,
  costToProject,
  costFromRecord,
  costState,
  typedPart,
  applyPart,
  planRequest,
  planToProject,
  planFromRecord,
  planState,
} from '../page-state.mjs';
import { LANES, DUR } from '../plan-data.mjs';
const N = +process.argv[2] || 150;
let s = 7;
const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647,
  int = (a, b) => a + Math.floor(rnd() * (b - a + 1)),
  of = (a) => a[int(0, a.length - 1)],
  maybe = (p) => rnd() < p;
const dir = decodeURIComponent(new URL('./drawings/', import.meta.url).pathname).replace(/^\/(\w:)/, '$1'),
  env = { ...nodeEnv(dir), today: () => '2026-12-24' },
  dxf = fs
    .readdirSync(dir)
    .filter((f) => /\.dxf$/i.test(f))
    .filter((f) => {
      try {
        return fromDXF(f, fs.readFileSync(dir + f, 'utf8')).every((p) => p.ok);
      } catch {
        return false;
      }
    });
for (const [k, n] of [
  [PART.material, MATERIALS],
  [PART.finish, FINISHES],
])
  for (const [id, inner] of Object.entries(k === PART.material ? MATERIAL : FINISH))
    for (const w of [n[inner].n.en, n[inner].n.zh]) {
      const ck = new Checker();
      assert.equal(ck.run(k, w), id, w);
    }
const clean = (o) => JSON.parse(JSON.stringify(o)),
  sorted = (o) =>
    Array.isArray(o)
      ? o.map(sorted)
      : o && typeof o === 'object'
        ? Object.fromEntries(
            Object.keys(o)
              .sort()
              .map((k) => [k, sorted(o[k])]),
          )
        : o;
const load = async (r, by) => {
  if (!r.file) return typedPart(r);
  const list = fromDXF(r.file, fs.readFileSync(dir + r.file, 'utf8'), {
      scale: r.drawing_unit === 'mm' ? 1 : r.drawing_unit === 'inch' ? 25.4 : 0,
      closeGaps: r.close_gaps_mm || 0,
    }),
    p = list[(r.body || 1) - 1];
  void by;
  applyPart(p, r);
  return p;
};
const spec = (p) => {
  const m = Object.keys(MATERIALS).filter((x) => MATERIALS[x].p.includes(p.process) && !['titanium', 'wood'].includes(MATERIALS[x].duty));
  if (maybe(0.8)) {
    p.material = of(m);
    p.asks.material = false;
  }
  const f = Object.keys(FINISHES).filter((x) => finishOK(x, p.process, p.material));
  p.finish = of(f);
  p.per = int(1, 6);
  if (p.process !== 'print') p.taps = int(0, 6);
  if (p.process === 'sheet') {
    p.sinks = int(0, 3);
    p.pems = int(0, 3);
    p.weld = maybe(0.3) ? 120 : 0;
    if (maybe(0.3)) {
      const [a, b] = p.geo.sheet.blank;
      p.folded = [Math.round(a * 0.7), Math.round(b * 0.8), Math.max(10, Math.round(a * 0.15))];
    }
  }
  if (['mill', 'turn'].includes(p.process)) p.tol = of(['standard', '0.05', '0.01']);
  return p;
};
// the platform has no price for every quantity: the answer is then for one that has a price, and a warning says so
const n0 = (R, st) => R.answer.quantity === st.qty[st.pickQ] || R.warnings.some((w) => w.code === 'QUANTITY_WITHOUT_PLATFORM_PRICE');
// Defaults that nobody chose are named, exactly when there are some. The rest of the answer stays the same.
const unmarked = (R, guessed) => {
  const code = 'NOBODY_CHOSE';
  assert.equal(
    R.warnings.some((w) => w.code === code),
    guessed,
  );
  const a = structuredClone(R.answer);
  if (a.check_first) {
    a.check_first = a.check_first.filter((c) => c !== code);
    if (!a.check_first.length) delete a.check_first;
  }
  return a;
};
let files = 0,
  moved = 0;
for (let i = 0; i < N; i++) {
  const parts = [];
  for (let k = int(1, 4); k--;) {
    if (dxf.length && maybe(0.3)) {
      const f = of(dxf),
        l = fromDXF(f, fs.readFileSync(dir + f, 'utf8')),
        p = of(l);
      if (maybe(0.6)) {
        p.t = of([1, 1.5, 2, 3]);
        p.asks.t = false;
      }
      if (checks(p).some((c) => c.level === 'stop')) continue;
      parts.push(spec(p));
      files++;
      continue;
    }
    const kind = of(['sheet', 'mill', 'turn', 'print']),
      p = fromForm({
        kind,
        name: maybe(0.8) ? of(['Base', '支架', 'Cover']) + ' ' + k : '',
        w: int(40, 300),
        h: int(30, 200),
        t: of([1, 1.5, 2, 3]),
        z: int(5, 60),
        d: kind === 'turn' ? int(5, 60) : 4,
        l: int(10, 120),
        fill: int(20, 90),
        holes: int(0, 6),
        bends: int(0, 4),
        setups: int(1, 4),
      });
    if (kind !== 'sheet' && maybe(0.3)) {
      reform(p, of(kind === 'turn' ? ['mill', 'print', 'turn'] : ['mill', 'print']));
      moved++;
    }
    parts.push(spec(p));
  }
  if (!parts.length) continue;
  const dest = of(Object.keys(DESTS)),
    mode = of(['courier', 'air', 'sea', 'none']),
    cls = maybe(0.3) || dest === 'XX' ? 'own' : of(['parts', 'elec']),
    st = {
      name: of(['Sensor tray', '台灯', '']),
      parts,
      items: maybe(0.5)
        ? [
            {
              id: 'i1',
              name: { en: 'Circuit board', zh: '电路板' },
              kind: 'circuit_board',
              unit: 14,
              once: 60,
              per: 1,
              kg: 0.05,
              duty: 'elec',
            },
            { id: 'i2', name: 'Assembly labor', kind: 'assembly', unit: maybe(0.5) ? 3 : null, once: null, per: 1, kg: 0, duty: 'elec' },
          ]
        : [],
      qty: [10, 50, 100],
      pickQ: int(0, 2),
      dest,
      mode,
      cls,
      seller: of(['factory', 'online_platform']),
      ownRate: cls === 'own' ? 12.5 : null,
      freightOwn: mode !== 'none' && maybe(0.2) ? 400 : null,
    },
    over = maybe(0.2) ? { profit: 30 } : {},
    rate = (id) => (id in over ? over[id] : valueOf(id));
  const q = clean(costRequest(st, over)),
    R = await runFull('estimate_cost', q, env);
  if (
    R.status === 'error' &&
    R.errors.every((e) => e.code === 'GEOMETRY_NOT_PRICED') &&
    st.seller === 'online_platform' &&
    st.qty.every((n) => noPlatform(parts, n).length === parts.length)
  )
    continue;
  assert.equal(R.status, 'ok', JSON.stringify(R.errors));
  assert.ok(n0(R, st), 'the answer is for another quantity, and nothing says so');
  const n = R.answer.quantity,
    far = st.seller === 'online_platform' ? noPlatform(parts, n).map((o) => o.p) : [],
    sold = parts.filter((p) => !far.includes(p)),
    total =
      orderCost(
        {
          ...st,
          parts: sold,
          items: st.items.filter((x) => x.unit > 0 || x.once > 0).map((x) => ({ ...x, unit: x.unit || 0, once: x.once || 0 })),
        },
        n,
        rate,
        ship,
      ).total /
      n /
      rate('fx'),
    said = R.answer.delivered_per_product?.value ?? R.answer.factory_per_product;
  if (!(st.freightOwn && n !== st.qty[st.pickQ]))
    assert.ok(Math.abs(total - said) < 0.006, `${i}: page ${total}, function ${said} ${JSON.stringify(q)}`);
  const assumed = [
      ...['quantity_batch', 'delivery_country', 'freight_mode'].filter(() => maybe(0.4)),
      ...q.parts.filter((p) => p.finish === 'none' && maybe(0.5)).map((p) => 'finish:' + p.id),
    ],
    W = costToProject(null, q, { day: '2026-12-24', shown: st.qty, assumed }),
    ck = new Checker(),
    P = await readProject(clean(W.project), ck, env);
  assert.deepEqual(ck.errors, []);
  assert.equal(W.written.includes('quantity_batch'), !assumed.includes('quantity_batch'));
  assert.equal(W.assumed.length, assumed.filter((x) => !(x === 'delivery_country' && dest === 'XX')).length);
  for (const f of ['quantity_batch', 'delivery_country', 'freight_mode'])
    if (assumed.includes(f)) assert.ok(!P.lines.some((l) => l.field === f));
  assert.equal(P.lines.filter((l) => l.field === 'finish').length, q.parts.length - assumed.filter((x) => x.startsWith('finish')).length);
  assert.deepEqual(W.not_on_page, []);
  const { request, shown } = costFromRecord(P),
    back = costState(request, shown);
  assert.deepEqual(back.odd, []);
  const o = back.state,
    st2 = {
      name: '',
      items: [],
      qty: [10, 50, 100],
      pickQ: 1,
      dest: 'US',
      mode: 'courier',
      cls: 'parts',
      ownRate: null,
      freightOwn: null,
      ...o,
      parts: [],
    };
  for (const r of o.parts) st2.parts.push(await load(r));
  const q2 = clean(costRequest(st2, o.over)),
    same = (x) => {
      const { parts, bought_items, name, ...rest } = structuredClone(x),
        D = Object.fromEntries(
          Object.entries(PART)
            .filter(([, f]) => f.def !== undefined)
            .map(([k, f]) => [k, f.def]),
        );
      void name;
      return sorted({
        rest,
        parts: parts.map(({ id, name, ...p }) => {
          void id;
          void name;
          return Object.fromEntries(Object.entries(p).filter(([k, v]) => D[k] !== v));
        }),
        items: (bought_items || []).map(({ id, ...y }) => {
          void id;
          return y;
        }),
      });
    };
  assert.deepEqual(same(q2), same(q));
  const R2 = await runFull('estimate_cost', q2, env);
  assert.deepEqual(R2.answer, R.answer);
  // the command line with the record alone gives the same number, and says when nobody chose the quantity, the place or the freight
  {
    const R3 = await runFull('estimate_cost', { project: clean(W.project) }, env);
    assert.equal(R3.status, 'ok', JSON.stringify(R3.errors));
    assert.deepEqual(
      unmarked(
        R3,
        assumed.some((x) => !x.startsWith('finish') && !(x === 'delivery_country' && dest === 'XX')),
      ),
      R.answer,
    );
  }
  // saved a second time without a change, nothing is written
  const again = W.assumed.length ? ['quantity_batch', 'delivery_country', 'freight_mode', ...q2.parts.map((p) => 'finish:' + p.id)] : [],
    W2 = costToProject(P, { ...q2 }, { day: '2026-12-25', shown: st.qty, assumed: again });
  assert.deepEqual(W2.written, [], JSON.stringify(W2.written));
  assert.equal(W2.project.sources.length, P.sources.length);
}
console.log(N, 'cost states ok,', files, 'parts from files,', moved, 'with another process');
for (let i = 0; i < N * 4; i++) {
  const b = (p) => maybe(p),
    dest = of(Object.keys(LANES)),
    st = {
      name: 'Lamp',
      start: `2027-0${int(1, 9)}-1${int(0, 9)}`,
      need: `2028-0${int(1, 9)}-15`,
      stage: int(0, 4),
      rounds: int(1, 4),
      qty: int(1, 1000),
      per: int(1, 8),
      cnc: b(0.5),
      sheet: b(0.5),
      print: b(0.3),
      mold: b(0.3),
      pcb: true,
      finish: b(0.5),
      cosmetic: b(0.2),
      assy: b(0.5),
      pack: b(0.5),
      inspect: b(0.5),
      cert: b(0.5),
      radio: of(['none', 'module', 'own']),
      battery: of(['none', 'tested', 'new']),
      dest,
      mode: of(Object.keys(LANES[dest])),
      longParts: b(0.4),
      batchEarly: b(0.2),
      earlyParts: b(0.2),
      earlyPack: b(0.2),
      earlyCert: b(0.2),
      earlyMold: b(0.2),
      rawProto: b(0.2),
    },
    over = b(0.3) ? { quotes: [3, 9, 15] } : {};
  if (b(0.3)) st.pcb = false;
  if (!st.cnc && !st.sheet && !st.print && !st.mold && !st.pcb) st.sheet = true;
  const q = clean(planRequest(st, over)),
    R = await runFull('plan_schedule', q, env);
  if (R.errors?.[0]?.code === 'NO_HOLIDAY_DATA') continue;
  assert.equal(R.status, 'ok', JSON.stringify(R.errors));
  const some = ['needed_by', 'quantity_batch', 'delivery_country', 'freight_mode', 'prototype_rounds'].filter(() => maybe(0.4)),
    W = planToProject(null, q, { day: '2026-12-24', view: { margin: true, dir: 'fwd' }, assumed: some }),
    ck = new Checker(),
    P = await readProject(clean(W.project), ck, env);
  assert.deepEqual(ck.errors, []);
  const { request, view } = planFromRecord(P);
  assert.equal(view.dir, 'fwd');
  const R3 = await runFull('plan_schedule', { project: clean(W.project) }, env);
  assert.equal(R3.status, 'ok', JSON.stringify(R3.errors));
  assert.deepEqual(unmarked(R3, W.assumed.length > 0), R.answer);
  const B = planState(request);
  assert.deepEqual(B.odd, []);
  const q2 = clean(planRequest({ ...st, rounds: 2, ...B.state }, B.over));
  assert.deepEqual(sorted(q2), sorted(q));
  assert.deepEqual((await runFull('plan_schedule', q2, env)).answer, R.answer);
  for (const f of some) assert.ok(!P.lines.some((l) => l.field === f));
  assert.deepEqual(planToProject(P, q2, { day: '2026-12-25', assumed: some }).written, []);
}
console.log(N * 4, 'schedule states ok');
// one record for both pages: what one page assumes, the other uses, and it stays an open question
{
  const st = {
      name: 'Lamp',
      parts: [fromForm({ kind: 'sheet', name: 'Base', w: 100, h: 80, t: 2, z: 0, d: 4, l: 0, fill: 60, holes: 2, bends: 1, setups: 2 })],
      items: [],
      qty: [10, 50, 100],
      pickQ: 1,
      dest: 'DE',
      mode: 'air',
      cls: 'parts',
    },
    all = ['quantity_batch', 'delivery_country', 'freight_mode', 'finish:part1'],
    a = costToProject(null, clean(costRequest(st, {})), { day: '2026-12-24', assumed: all }).project,
    p = planFromRecord(a).request;
  assert.deepEqual([p.quantity, p.destination, p.freight_mode, p.product.sheet_metal], [50, 'DE', 'air_freight', true]);
  assert.deepEqual(
    a.lines.map((l) => l.field),
    ['thickness'],
  );
  const b = planToProject(
      null,
      {
        name: 'Lamp',
        start_date: '2027-01-11',
        needed_by: '2027-09-01',
        quantity: 80,
        prototype_rounds: 2,
        already_done: 'nothing',
        product: { sheet_metal: true },
        destination: 'US_WEST',
        freight_mode: 'sea_lcl',
      },
      { day: '2026-12-24', assumed: ['needed_by', 'quantity_batch', 'delivery_country', 'freight_mode', 'prototype_rounds'] },
    ).project,
    c = costFromRecord(b).request;
  assert.deepEqual([c.quantities, c.destination, c.freight], [[80], { country: 'US' }, { mode: 'sea_lcl' }]);
  assert.equal(planFromRecord(b).request.destination, 'US_WEST');
}
// a settled line of the record is not overwritten, and an unknown field of the record stays
{
  const st = {
      name: 'Lamp',
      parts: [fromForm({ kind: 'sheet', name: 'Base', w: 100, h: 80, t: 2, z: 0, d: 4, l: 0, fill: 60, holes: 2, bends: 1, setups: 2 })],
      items: [],
      qty: [10, 50, 100],
      pickQ: 1,
      dest: 'US',
      mode: 'courier',
      cls: 'parts',
    },
    a = costToProject(null, clean(costRequest(st, {})), { day: '2026-12-24' }).project;
  const l = a.lines.find((x) => x.field === 'quantity_batch');
  l.value.status = 'settled';
  a.my_own = { x: 1 };
  st.pickQ = 2;
  const b = costToProject(
    a,
    { ...clean(costRequest(st, {})), parts: clean(costRequest(st, {})).parts.map((p) => ({ ...p, id: 'P1' })) },
    { day: '2026-12-25' },
  );
  assert.deepEqual(b.kept, [{ line_id: l.id, field: 'quantity_batch', record: 50, page: 100 }]);
  assert.deepEqual(b.project.my_own, { x: 1 });
  assert.equal(b.project.parts.length, 1);
}
void applySteps;
void setProcess;
void RATES;
void DUR;
void COST_REQUEST;
console.log('ALL PASS');
