// What a first order needs beside the batch, possible savings, duty in layers, and how the model compares with published prices.
import { RATES, MATERIALS, FINISHES, DESTS, DUTY_LAYERS, DUTY_PROPOSED, SOURCES, READ, finishOK } from './cost-rates.mjs';
import { orderCost, partCost, finishesOf, ONLINE } from './cost-model.mjs';
import { ship, partBox } from './cost-ship.mjs';
import { entry } from './cost-consts.mjs';
import { calibration, reach } from './cost-calibration.mjs';
import { N, trim } from './text.mjs';

const up = (s) => s[0].toUpperCase() + s.slice(1);
export const publicPrice = (id) => {
  const e = entry(id);
  return { rate_id: id, low: e.low, typical: e.value, high: e.high, unit: e.unit, evidence: e.evidence, note: e.note };
};

/* ---------- first order: the batch plus one-time costs. A cost that nobody stated stays null. ---------- */
export function firstOrder(q, st, A, rate, over, assume) {
  const f = q.first_order || {},
    fx = rate('fx'),
    usd = (v) => +(v / fx).toFixed(2),
    rows = [],
    none = st.mode === 'none',
    n0 = st.qty[0],
    ev = (id) => (id in over ? 'user' : entry(id).evidence);
  const put = (id, en, zh, v, how, evidence, x = {}) =>
    rows.push({ id, name: N(en, zh), usd: v, included_in_batch: false, how, evidence: v == null ? 'unknown' : evidence, ...x });
  const own = (id, en, zh, v, hint) =>
    put(
      id,
      en,
      zh,
      v ?? null,
      v == null ? 'not stated' : 'your value',
      'user',
      v == null && hint ? { public_price: publicPrice(hint) } : {},
    );
  if (A.lines.setup > 0)
    put('programming_and_setup', 'Programming and setup', '编程和开机', usd(A.lines.setup), 'a line of the batch', 'partly_guess', {
      included_in_batch: true,
    });
  if (A.lines.tool > 0)
    put('tools_and_molds', 'Tools and molds', '模具和原型件', usd(A.lines.tool), 'a line of the batch', 'partly_guess', {
      included_in_batch: true,
    });
  else if (f.molds_usd != null) own('tools_and_molds', 'Tools and molds', '模具', f.molds_usd);
  own('fixtures', 'Fixtures', '治具', f.fixtures_usd);
  // prototypes: your price, or the same calculation for a few products by courier
  const able = st.parts.filter((p) => !['vcast', 'mold'].includes(p.process));
  if (f.prototypes_usd != null) own('prototypes', 'Prototypes', '打样', f.prototypes_usd);
  else if (able.length) {
    const n = f.prototype_products ?? 1,
      rounds = f.prototype_rounds ?? 1,
      s = { ...st, parts: able, mode: none ? 'none' : 'courier', freightOwn: null },
      m = orderCost(s, n, rate, ship);
    if (f.prototype_products == null)
      assume(
        '/first_order/prototype_products',
        1,
        'One prototype of the product, one round, priced like the batch and sent by courier.',
        '按打样一套、一轮、走快递算，单价算法和这批一样。',
      );
    put(
      'prototypes',
      'Prototypes',
      '打样',
      +(usd(m.goods) * rounds).toFixed(2),
      `${n} product${n > 1 ? 's' : ''} × ${rounds} round${rounds > 1 ? 's' : ''}, same calculation`,
      'partly_guess',
    );
    if (!none)
      put(
        'prototype_freight',
        'Prototype freight and duty',
        '打样的运费和关税',
        f.prototype_freight_usd ?? +(usd(m.freight + (m.duty || 0) + m.clear) * rounds).toFixed(2),
        f.prototype_freight_usd != null ? 'your value' : 'courier, same calculation',
        f.prototype_freight_usd != null ? 'user' : 'partly_guess',
      );
  }
  if (f.inspection_usd != null) own('inspection', 'Inspection before shipment', '出货前验货', f.inspection_usd);
  else if (f.inspection_days != null)
    put(
      'inspection',
      'Inspection before shipment',
      '出货前验货',
      +(f.inspection_days * rate('inspectDay')).toFixed(2),
      `${f.inspection_days} × ${rate('inspectDay')} USD`,
      ev('inspectDay'),
    );
  else own('inspection', 'Inspection before shipment', '出货前验货', null, 'inspectDay');
  own(
    'certification',
    'Certification and laboratory tests',
    '认证和实验室测试',
    f.certification_usd,
    st.cls === 'elec' && DESTS[st.dest].z === 'US' ? 'labFCC' : null,
  );
  if (f.cargo_insurance === false) put('cargo_insurance', 'Cargo insurance', '货运保险', 0, 'not wanted', 'user');
  else if (!none) {
    const v = (((((A.goods + A.freight) / fx) * rate('insUplift')) / 100) * rate('cargoIns')) / 100;
    put(
      'cargo_insurance',
      'Cargo insurance',
      '货运保险',
      +Math.max(v, rate('cargoInsMin')).toFixed(2),
      `max(${rate('cargoInsMin')} USD, ${rate('cargoIns')}% × ${rate('insUplift')}% of goods and freight)`,
      ev('cargoIns'),
    );
  }
  own('bank_fees', 'Bank fees', '银行手续费', f.bank_fee_usd);
  const extra = rows.filter((r) => !r.included_in_batch && r.usd != null).reduce((s, r) => s + r.usd, 0),
    unknown = rows.filter((r) => r.usd == null).map((r) => r.id),
    batch = usd(A.total);
  return {
    batch_total_usd: batch,
    one_time_known_usd: +extra.toFixed(2),
    known_total_usd: +(batch + extra).toFixed(2),
    known_total_per_product_usd: +((batch + extra) / n0).toFixed(2),
    unknown,
    rows,
    basis: none ? 'factory price' : 'delivered, before import VAT',
  };
}

// What a price for another freight mode leaves out when the goods hold a lithium battery.
export const cellNote = (mode, cell) =>
  !cell || cell === 'none'
    ? ['', '']
    : mode === 'courier'
      ? cell === 'dangerous_goods'
        ? [' A courier takes these batteries only from a shipper that has a contract with it.', '这种锂电池，快递只收有合同的发货人寄的。']
        : ['', '']
      : [
          ' The surcharge for the lithium battery is not in this price, because no public price was found.',
          '锂电池的附加费没有算在内，没找到公开价。',
        ];

/* ---------- savings: one change at a time, everything else unchanged ---------- */
// cell: the lithium battery in the goods, in the words of the request.
export function savings(st, rate, cell = 'none') {
  const n0 = st.qty[0],
    fx = rate('fx'),
    base = orderCost(st, n0, rate, ship).total,
    out = [],
    none = st.mode === 'none';
  const tryOne = (id, s, n, en, zh, cen, czh, r = rate) => {
    const c = orderCost(s, n, r, ship),
      per = c.total / n / fx,
      now = base / n0 / fx;
    if (now - per > Math.max(0.02, now * 0.01))
      out.push({
        id,
        change: N(en, zh),
        new_per_product: +per.toFixed(2),
        saved_per_product: +(now - per).toFixed(2),
        saved_percent: +((1 - per / now) * 100).toFixed(1),
        check: N(cen, czh),
      });
  };
  const part = (i, x) => ({ ...st, parts: st.parts.map((p, k) => (k === i ? { ...p, ...x, geo: x.geo || p.geo } : p)) });
  if (!none) {
    const W = { courier: ['courier', '快递'], air: ['air freight', '空运'], sea: ['sea, shared container', '海运拼箱'] };
    for (const m of ['courier', 'air', 'sea'])
      if (m !== st.mode)
        tryOne(
          'freight_' + m,
          { ...st, mode: m, freightOwn: null },
          n0,
          `Ship by ${W[m][0]}`,
          `改走${W[m][1]}`,
          (m === 'sea' ? 'Ask for the all-in price and allow 5 to 11 weeks.' : 'Ask for the all-in price and the delivery time.') +
            cellNote(m, cell)[0],
          (m === 'sea' ? '问全包价，并留出 5 到 11 周。' : '问全包价和到货时间。') + cellNote(m, cell)[1],
        );
    if (st.mode === 'courier' && st.freightOwn == null && rate('courier') > 55)
      tryOne(
        'courier_account',
        st,
        n0,
        'Use a courier account with 45% off the list price',
        '用能打 5.5 折的快递账户',
        'Ask the courier or the factory for its account price.',
        '问快递公司或工厂的协议价。',
        (id) => (id === 'courier' ? 55 : rate(id)),
      );
  }
  const next = [10, 20, 50, 100, 200, 500, 1000].find((n) => n >= n0 * 2) || null;
  if (next && n0 < 1000) {
    const s = st.freightOwn != null ? { ...st, freightOwn: null } : st;
    tryOne(
      'quantity',
      s,
      next,
      `Order ${next} in place of ${n0}`,
      `数量从 ${n0} 加到 ${next}`,
      `The whole order costs more. Compare it with the number you can sell.`,
      '整单会更贵，先看能不能卖掉。',
    );
  }
  st.parts.forEach((p, i) => {
    const m = MATERIALS[p.material],
      nm = p.name || p.rid || `part ${i + 1}`,
      to = { A7075: ['A6061', '6061'], S316: ['S304', '304'], TC4: ['A7075', '7075'] }[p.material];
    if (p.tol && p.tol !== 'standard' && ['mill', 'turn'].includes(p.process))
      tryOne(
        'tolerance',
        part(i, { tol: 'standard' }),
        n0,
        `${up(nm)}: ±0.1 mm except on the fits`,
        `${nm}：配合面以外放宽到 ±0.1 mm`,
        'Mark the few dimensions that need the tight value.',
        '只在真正要紧的几个尺寸上标严公差。',
      );
    if (to && MATERIALS[to[0]].p.includes(p.process))
      tryOne(
        'material',
        part(i, { material: to[0], finish: finishOK(p.finish, p.process, to[0]) ? p.finish : 'none' }),
        n0,
        `${up(nm)}: ${to[1]} in place of ${m.n.en}`,
        `${nm}：${m.n.zh} 换成 ${to[1]}`,
        'Check strength, corrosion and weight.',
        '要核对强度、耐腐蚀和重量。',
      );
    if (p.finish === 'anodC')
      tryOne(
        'finish',
        part(i, { finish: 'anod' }),
        n0,
        `${up(nm)}: clear anodize in place of color`,
        `${nm}：彩色阳极换成本色`,
        'The look changes.',
        '外观会变。',
      );
    if (p.process === 'mill' && (p.geo.solid?.setups ?? 2) > 2)
      tryOne(
        'clampings',
        part(i, { geo: { ...p.geo, solid: { ...p.geo.solid, setups: p.geo.solid.setups - 1 } } }),
        n0,
        `${up(nm)}: one clamping less`,
        `${nm}：少翻一次面`,
        'Move features to fewer sides and ask the factory.',
        '把特征挪到更少的面上，并问工厂。',
      );
    if (p.process === 'mill' && p.geo.solid?.minCorner && p.geo.solid.minCorner < 3)
      tryOne(
        'corner_radius',
        part(i, { geo: { ...p.geo, solid: { ...p.geo.solid, minCorner: 3 } } }),
        n0,
        `${up(nm)}: inside corners of 3 mm or more`,
        `${nm}：内角半径放大到 3 mm`,
        'Check that the mating part still fits.',
        '确认配合件还装得下。',
      );
  });
  const groups = {};
  for (const p of st.parts) if (p.finish !== 'none') (groups[p.finish] ||= []).push(p);
  const shared = Object.entries(groups).find(([, g]) => g.length > 1);
  if (shared && !st.oneLot)
    tryOne(
      'one_finish_lot',
      { ...st, oneLot: true },
      n0,
      `Finish all ${shared[1].length} parts with ${FINISHES[shared[0]].n.en.toLowerCase()} in one lot`,
      `${shared[1].length} 种零件的${FINISHES[shared[0]].n.zh}合成一批做`,
      'Ask the factory to send them to the finisher together, in one color.',
      '请工厂同色一起送表面处理。',
    );
  return out.sort((a, b) => b.saved_per_product - a.saved_per_product).slice(0, 8);
}

/* ---------- US duty in layers ---------- */
export function dutyView(st, A, rate, over, today) {
  if (st.mode === 'none' || !A.dutyBy) return null;
  const z = DESTS[st.dest].z,
    total = A.duty == null ? null : A.noDuty ? null : +(A.duty / rate('fx')).toFixed(2);
  const rows = A.dutyBy.map(([kind, pct]) => {
    const id = 'd' + z + kind,
      own = st.cls === 'own' || z === 'XX' || id in over,
      L = !own && DUTY_LAYERS[id];
    return {
      goods: own && (st.cls === 'own' || z === 'XX') ? 'all' : kind === 'alum' ? 'aluminum' : kind === 'elec' ? 'electronic' : kind,
      rate_id: own && !(id in RATES) ? null : id,
      percent: +pct.toFixed(2),
      evidence: own ? 'user' : entry(id).evidence,
      ...(L
        ? {
            assumed_code: L.code,
            layers: L.layers.map(([n, p, s]) => ({
              name: n,
              percent: p,
              source: SOURCES[s].u,
              page_date: SOURCES[s].d,
              valid_from: SOURCES[s].from || null,
            })),
          }
        : {}),
    };
  });
  const old = today ? Math.round((new Date(today) - new Date(READ)) / 864e5) : 0;
  return {
    total_usd: total,
    by_goods: rows,
    base: z === 'US' ? 'goods without freight' : 'goods and freight',
    read_on: READ,
    recheck: old > 30,
    days_since_read: old,
    ...(z === 'US'
      ? {
          not_in_force: {
            points: DUTY_PROPOSED.points,
            alternative_points: DUTY_PROPOSED.alternative,
            note: DUTY_PROPOSED.text,
            source: SOURCES[DUTY_PROPOSED.source].u,
          },
        }
      : {}),
  };
}

/* ---------- comparison with published prices ---------- */
const PN = {
    sheet: ['sheet_metal', 'sheet metal', '钣金'],
    mill: ['cnc_milling', 'milling', 'CNC 铣'],
    turn: ['cnc_turning', 'turning', 'CNC 车'],
    print: ['printing_3d', '3D printing', '3D 打印'],
    laser: ['laser_cut_plastic_or_wood', 'laser-cut plastic', '激光切塑料'],
    vcast: ['vacuum_casting', 'vacuum casting', '真空复模'],
    mold: ['injection_molding_soft_tool', 'injection molding', '注塑'],
  },
  SN = { online_platform: ['online platform', '线上平台'], factory: ['factory', '工厂'], any: ['any seller', '不分卖家'] };
export const PASS = 1.5; // typical error on prices that did not set the rates: above it the price is only a reference.
// What this tool was tested against. The skill, the readme and every result say it in the same words.
export const TESTED = N(
  'The tool was tested with public quotations and payment records, not yet with a factory quotation for our own drawings.',
  '这个工具用公开的报价和付款记录考过，还没有用工厂给我们自己图纸的报价考过。',
);
// ranges: { seller: [low, high] } per product at the seller, from the same calculation.
export function accuracy(st, sellers, n, ranges = {}) {
  if (!st.parts.length)
    return {
      text: N(
        'No custom part was priced here. The bought items stand at the prices you stated, so nothing was compared.',
        '这里没有要估价的定制零件。外购件用的是您填的价，没有拿去和公开价对。',
      ),
      by_seller: {},
      reference_only: [],
      real_quotes_compared: 0,
    };
  const by = calibration().by,
    o = {},
    en = [],
    zh = [],
    bare = new Set(),
    weak = new Set(),
    done = new Set();
  for (const p of st.parts)
    for (const s of sellers) {
      const key = p.process === 'mold' ? 'mold.any' : `${p.process}.${s}`;
      if (done.has(key)) {
        if (o[key.split('.')[1]]?.[PN[p.process][0]]?.reference_only) weak.add(s);
        continue;
      }
      done.add(key);
      const c = by[key],
        [id, pe, pz] = PN[p.process],
        who = key.split('.')[1],
        [se, sz] = SN[who],
        put = (v) => {
          (o[who] ||= {})[id] = v;
          if (v.reference_only) weak.add(s);
        };
      if (!c) {
        bare.add(s);
        put({ published_prices: 0, reference_only: true });
        en.push(`${up(pe)}, ${se}: no published price was found to compare with.`);
        zh.push(`${pz}，${sz}：没有找到公开价来对。`);
        continue;
      }
      if (c.used.inside_range + u0(c) < 0.8 * c.n) bare.add(s);
      const u = c.unseen,
        bad = !u.n || u.typical_error >= PASS,
        part = (v) => ({ prices: v.n, typical_error: v.typical_error, inside_range: v.inside_range });
      put({
        published_prices: c.n,
        parts: c.parts,
        websites: c.websites,
        set_the_rates: part(c.used),
        not_used_for_the_rates: u.n ? part(u) : null,
        up_to_5_pieces: c.few.n ? part(c.few) : null,
        above_5_pieces: c.more.n ? part(c.more) : null,
        reference_only: bad,
      });
      const q = n * p.per <= 5 ? c.few : c.more,
        qe = n * p.per <= 5 ? 'up to 5 pieces' : 'above 5 pieces',
        qz = n * p.per <= 5 ? '5 件以内' : '5 件以上';
      const own = st.parts.filter((x) => x.process === p.process),
        odd = [...new Set(own.flatMap(finishesOf))].filter((f) => f !== 'none' && !c.finishes.has(f)),
        side = Math.max(...own.map((x) => Math.max(...partBox(x).size))),
        big = side > 1.5 * c.longest_mm,
        not =
          !odd.length && !big
            ? ['', '']
            : [
                ` None of these parts had ${[odd.map((f) => FINISHES[f].n.en.toLowerCase()).join(' or '), big ? `a side above ${trim(c.longest_mm, 0)} mm (here ${trim(side, 0)} mm)` : ''].filter(Boolean).join(', or ')}, so the error for it is not known.`,
                `对过的件里${[odd.length ? `没有做「${odd.map((f) => FINISHES[f].n.zh).join('、')}」的` : '', big ? `最长的一边只有 ${trim(c.longest_mm, 0)} mm（这里是 ${trim(side, 0)} mm）` : ''].filter(Boolean).join('，')}，这部分的误差不知道。`,
              ];
      en.push(
        `${up(pe)}, ${se}: ${c.used.inside_range + u.inside_range} of ${c.n} published prices from ${c.websites} website${c.websites === 1 ? '' : 's'} lie in such a range. ${u.n ? `${u.n === 1 ? `1 was kept aside as a test, and it lies ${u.inside_range ? 'in' : 'out'}side.` : `${u.n} were kept aside as a test, and ${u.inside_range} of those ${u.inside_range === 1 ? 'lies' : 'lie'} inside.`}` : 'All helped to build the method, so this is no independent test.'}${q.n ? '' : ` None is for ${qe}.`}${not[0]}`,
      );
      zh.push(
        `${pz}，${sz}：拿 ${c.websites} 个网站的 ${c.n} 个公开价对过，${c.used.inside_range + u.inside_range} 个落在这样的区间里。${u.n ? `其中 ${u.n} 个是专门留出来检验的，${u.inside_range} 个落在里面。` : '这些价都用来定过算法，所以不算独立检验。'}${q.n ? '' : `没有 ${qz}的价。`}${not[1]}`,
      );
    }
  const R = sellers.filter((s) => ranges[s]),
    D = (v) => '$' + (v >= 100 ? Math.round(v).toLocaleString('en-US') : v.toFixed(2)),
    who = (s, l) => (R.length < 2 ? '' : l ? `${SN[s][1]}` : `${SN[s][0]}: `);
  if (R.length) {
    const open = R.filter((s) => bare.has(s));
    en.unshift(
      R.length === open.length
        ? `The range is ${R.map((s) => `${who(s)}${D(ranges[s][0])} to ${D(ranges[s][1])}`).join(', ')} per product, without freight. It could not be checked.`
        : `Real prices usually lie in this range per product, without freight: ${R.map((s) => `${who(s)}${D(ranges[s][0])} to ${D(ranges[s][1])}${bare.has(s) ? ' (not checked)' : ''}`).join(', ')}.`,
    );
    zh.unshift(
      R.length === open.length
        ? `每套（不含运费）的区间是${R.map((s) => `${who(s, 1)} ${D(ranges[s][0])} 到 ${D(ranges[s][1])}`).join('，')}，没有办法核对。`
        : `真实的价格通常落在这个区间（每套，不含运费）：${R.map((s) => `${who(s, 1)} ${D(ranges[s][0])} 到 ${D(ranges[s][1])}${bare.has(s) ? '（没核对过）' : ''}`).join('，')}。`,
    );
  }
  en.push(TESTED.en);
  zh.push(TESTED.zh);
  return { text: N(en.join(' '), zh.join('')), by_seller: o, reference_only: [...weak], real_quotes_compared: 0 };
}

const u0 = (c) => c.unseen.inside_range || 0;

/* ---------- where a platform price ends, and why two prices differ ---------- */
export const CARRY = 10; // our own limit: a platform price is carried to at most 10 times the largest published quantity
const known = {},
  far = (k, process, finish) => (known[k] ??= reach(process, finish));
// Parts whose quantity lies far beyond every published platform price.
export function noPlatform(parts, n) {
  const out = [];
  for (const p of parts) {
    if (p.process === 'print' || !ONLINE.includes(p.process)) continue;
    const pieces = n * p.per,
      a = far(p.process, p.process),
      f = finishesOf(p)
        .map((x) => [x, far('f.' + x, null, x)])
        .filter((x) => x[1] && pieces > CARRY * x[1])[0];
    if (pieces > CARRY * a) out.push({ p, pieces, most: a, what: N(PN[p.process][1], PN[p.process][2]) });
    else if (f) out.push({ p, pieces, most: f[1], what: N(FINISHES[f[0]].n.en.toLowerCase(), FINISHES[f[0]].n.zh) });
  }
  return out;
}
export const noPlatformText = (o) =>
  N(
    `No platform price for ${o.pieces} pieces: the largest published platform quantity for ${o.what.en} is ${o.most}, and a price from there would be a guess. A platform shows its price at once from the file.`,
    `${o.pieces} 件没有平台价：「${o.what.zh}」公开的平台价最多到 ${o.most} 件，再往上推就是猜了。把文件传到平台，当场就有价格。`,
  );
// The platform price of a machined part does not count holes, because no published price shows what they cost there. What they add to the factory price of the order: { cny, share }, or null.
export function holesAt(st, n, rate) {
  const bare = (p) =>
      p.process === 'mill' && p.geo.solid?.holes?.length
        ? { ...p, geo: { ...p.geo, solid: { ...p.geo.solid, holes: [] } } }
        : p.process === 'turn' && p.geo.round?.offAxis
          ? { ...p, geo: { ...p.geo, round: { ...p.geo.round, offAxis: false } } }
          : p,
    parts = st.parts.map(bare);
  if (parts.every((p, i) => p === st.parts[i])) return null;
  const sum = (l) => orderCost({ ...st, parts: l, seller: 'factory' }, n, rate, ship).goods,
    all = sum(st.parts),
    cny = all - sum(parts);
  return cny > 0 ? { cny, share: cny / all } : null;
}
export const HOLES = 0.05; // our own limit: from this share of the factory price on, the holes are named even when the two prices are close
export const holesText = N(
  'The platform price does not count the holes: no published price shows what they cost there.',
  '平台价没有算孔，公开价里没有。',
);
// holes: the result of holesAt, usd: turns CNY of the order into USD per product.
export function whyApart(a, b, n, parts, many, holes = null, usd = (v) => v) {
  const x = b.goods / a.goods;
  if (holes && x >= 1.15 && holes.cny >= 0.5 * (b.goods - a.goods))
    return N(
      `The factory price is ${trim(x, 1)} times the platform price, mostly because of the holes: they add $${usd(holes.cny).toFixed(2)} per product at the factory. ${holesText.en}`,
      `工厂价是平台价的 ${trim(x, 1)} 倍，主要差在孔：工厂价里每套有 $${usd(holes.cny).toFixed(2)} 是孔的钱。${holesText.zh}`,
    );
  const w = reason(a, b, n, parts, many);
  return w && holes ? N(`${w.en} ${holesText.en}`, w.zh + holesText.zh) : w;
}
// One sentence when the platform and the factory are 1.5 times apart or more. a: platform, b: factory, both in CNY.
// many: [platform, factory] goods per product when 50 times as many share the order. What falls away by then is the setup and the minimum charges.
function reason(a, b, n, parts, many) {
  const times = a.goods / b.goods;
  if (!(times >= 1.15 || times <= 1 / 1.15)) return null;
  const up = times > 1,
    x = trim(up ? times : 1 / times, 1),
    L = (k) => (up ? 1 : -1) * ((a.lines[k] || 0) - (b.lines[k] || 0)),
    top = ['cut', 'finish', 'setup', 'tool', 'hand', 'minimum', 'orderMin', 'margin', 'material', 'extra', 'bend'].sort(
      (p, q) => L(q) - L(p),
    )[0];
  const own = parts.filter((p) => ONLINE.includes(p.process)),
    cnc = own.some((p) => ['mill', 'turn'].includes(p.process)),
    LINE = {
      cut: ['cutting', '切割'],
      setup: ['setup', '开机'],
      tool: ['tools and molds', '模具'],
      material: ['material', '材料'],
      extra: ['threads, hardware and marking', '攻丝、压铆和打标'],
      bend: ['bending', '折弯'],
    };
  if (own.length && own.every((p) => p.process === 'print'))
    return up
      ? N(
          `By the published prices per gram, the price of the online platform is ${x} times the other one.`,
          `按公开的每克价，线上平台的价是另一家的 ${x} 倍。`,
        )
      : N(
          `The price of the print service that quotes each order is ${x} times the platform price: its price per gram is higher${b.lines.orderMin > 0 || b.lines.minimum > 0 ? ', and it has a lowest price for each order' : ''}.`,
          `按单报价的打印服务商，价是平台的 ${x} 倍：每克价更高${b.lines.orderMin > 0 || b.lines.minimum > 0 ? '，而且每单有最低收费' : ''}。`,
        );
  if (up && top !== 'finish' && !(cnc && top === 'cut'))
    return N(
      `The platform price is ${x} times the factory price, mostly because of ${(LINE[top] || [top])[0]}. This comes from a few published quotes.`,
      `平台价是工厂价的 ${x} 倍，主要差在${(LINE[top] || [top, top])[1]}，依据只有几个公开报价。`,
    );
  if (up && top === 'cut' && parts.every((p) => n * p.per === 1))
    return N(
      `The platform price is ${x} times the factory price, mostly because of machining: for one piece of this material the published platform prices are higher. This comes from a few published quotes.`,
      `平台价是工厂价的 ${x} 倍，主要差在加工：这种材料只做一件时，公开的平台价更高。依据只有几个公开报价。`,
    );
  if (up)
    return top === 'finish'
      ? N(
          `The platform price is ${x} times the factory price, mostly because of the finish: its rate comes from quotes for 1 to 10 pieces and is counted for every piece. A factory finishes the batch in one lot.`,
          `平台价是工厂价的 ${x} 倍，主要差在表面处理：平台的费率来自 1 到 10 件的报价，每件都照收；工厂整批一起做。`,
        )
      : N(
          `The platform price is ${x} times the factory price, mostly because of machining: it charges every piece nearly like a single one. In its published quote one milled part falls only from 72 to 39 USD between 1 and 20 pieces. A factory spreads programming and setup over the batch.`,
          `平台价是工厂价的 ${x} 倍，主要差在加工：平台每件都按接近单件的价收，公开报价里同一个铣件从 1 件到 20 件只从 72 美元降到 39 美元。工厂把编程和开机摊到整批。`,
        );
  // The setup is only named as the reason when it makes at least half of the gap. Overhead, profit and packing are lines of their own: the published platform price is a final price and holds them.
  const more = (k) => (k === 'over' ? ['margin', 'pack'] : [k]).reduce((s, x) => s + (b.lines[x] || 0) - (a.lines[x] || 0), 0),
    once = n * (b.goods / n - many[1] - (a.goods / n - many[0]));
  const part = Math.round(100 * Math.min(1, Math.max(0, once / (b.goods - a.goods))));
  const main = ['over', 'cut', 'bend', 'finish', 'material', 'extra', 'hand', 'tool'].sort((p, q) => more(q) - more(p))[0],
    molds = main === 'tool' && more('tool') >= 0.5 * (b.goods - a.goods); // molds are paid once as well, and they are not the setup
  if (once >= 0.5 * (b.goods - a.goods) && !molds)
    return N(
      `The factory price is ${x} times the platform price: one order pays the setup and the minimum charges, and only ${n} product${n === 1 ? '' : 's'} share${n === 1 ? 's' : ''} them. They make ${part}% of the gap. A platform pools many orders.`,
      `工厂价是平台价的 ${x} 倍：开机费和最低收费按整单收，只有 ${n} 套来摊，占差价的 ${part}%。平台把很多人的单拼在一起。`,
    );
  const [me, mz] =
    cnc && main === 'cut'
      ? ['machining', '加工']
      : { finish: ['the finish', '表面处理'], hand: ['handling', '人工'], over: ['overhead', '管理费'] }[main] || LINE[main];
  if (main === 'tool') {
    const cast = own.some((p) => p.process === 'vcast'),
      pc = Math.round(100 * Math.min(1, more('tool') / (b.goods - a.goods)));
    return N(
      `The factory price is ${x} times the platform price, mostly because of ${cast ? 'the master model and the silicone molds' : 'the tools and molds'}: they make ${pc}% of the gap, and ${n} product${n === 1 ? '' : 's'} share${n === 1 ? 's' : ''} them. The published platform price is a final price.`,
      `工厂价是平台价的 ${x} 倍，主要差在${cast ? '原型件和硅胶模' : '模具'}：占差价的 ${pc}%，由 ${n} 套来摊。平台公开的已经是最终价。`,
    );
  }
  const rest = N(`Setup and minimum charges make ${part}% of the gap at ${n} products.`, `${n} 套时，开机费和最低收费占差价的 ${part}%。`),
    abroad = own.some((p) => p.process === 'sheet');
  if (main === 'over')
    return N(
      `The factory price is ${x} times the platform price, mostly because the factory adds overhead, profit${abroad ? ', a surcharge for export orders' : ''} and packing to its rates. The published platform price is a final price. ${rest.en}`,
      `工厂价是平台价的 ${x} 倍，主要差在工厂要另加管理费、利润${abroad ? '、外销加价' : ''}和包装，平台公开的已经是最终价。${rest.zh}`,
    );
  return N(
    `The factory price is ${x} times the platform price, mostly because of ${me}: the published rates of factories are higher here. ${rest.en}`,
    `工厂价是平台价的 ${x} 倍，主要差在${mz}：这一项工厂公开的费率比平台高。${rest.zh}`,
  );
}

/* ---------- vacuum casting against molding ---------- */
export function breakEven(p, rate) {
  if (!['vcast', 'mold'].includes(p.process)) return null;
  const a = { ...p, process: 'vcast', material: 'PU', finish: 'none' },
    b = { ...p, process: 'mold', material: p.process === 'mold' ? p.material : 'ABS', finish: 'none' };
  let n = 1;
  while (n <= 20000 && partCost(a, n, rate).total < partCost(b, n, rate).total) n += n < 200 ? 1 : 10;
  const one = (q) => +(partCost(q, 100, rate).unit / rate('fx')).toFixed(2);
  return {
    compared: 'vacuum_casting and injection_molding_soft_tool',
    molding_is_cheaper_from_pieces: n > 20000 ? null : n,
    at_100_pieces_usd: { vacuum_casting: one(a), injection_molding_soft_tool: one(b) },
    note: N('Both prices vary by more than 10 times between published sources.', '两种价格在公开来源之间都相差 10 倍以上。'),
  };
}
