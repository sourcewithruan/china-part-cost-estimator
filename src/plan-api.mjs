// plan_schedule as a pure function: request fields, checks, the plan in both sets of durations, and changes that meet the date.
import { DUR, DESTS, MODES, HOLIDAYS, EXTRA_WORK, LNY, LAST, FIRST, READ, SRC, GROUPS, LANES, OFF, OFF_OF, CUTOFF } from './plan-data.mjs';
import { plan, iso, day, shown, idsOf, pieces, lane, calendar, ahead, behind, weekday, STEP_CALENDAR } from './plan-model.mjs';
import { stepName, changes, TN } from './plan-text.mjs';
import { planAccuracy } from './plan-calibration.mjs';
import { Checker, str, numb, int, bool, date, list, obj, dict, one, any } from './check.mjs';
import { ok, failed, ask, fit, LIMITS, tidyNumbers } from './result.mjs';
import { N } from './text.mjs';
import { PORTS, portsFor } from './project-fields.mjs';

export { idsOf };
export const STAGE = { nothing: 0, drawings: 1, supplier_chosen: 2, prototype_approved: 3, mold_approved: 4 };
export const PMODE = { courier: 'courier', air_freight: 'air', sea_lcl: 'sea', rail: 'rail' };
export const PDEST = {
  US_EAST: 'USE',
  US_WEST: 'USW',
  DE: 'DE',
  NL: 'NL',
  EU_NORTH: 'EU',
  GB: 'GB',
  CA_WEST: 'CAW',
  CA_EAST: 'CAE',
  AU: 'AU',
};
export const RISK = {
  batch_before_tests: 'batchEarly',
  electronics_early: 'earlyParts',
  packaging_early: 'earlyPack',
  tests_early: 'earlyCert',
  mold_early: 'earlyMold',
  finish_last_prototype_only: 'rawProto',
};
export const FLAG = {
  sheet_metal: 'sheet',
  cnc_parts: 'cnc',
  printed_3d: 'print',
  molded_parts: 'mold',
  vacuum_cast_parts: 'vacuum',
  silicone_parts: 'silicone',
  cables: 'cable',
  soft_case: 'softcase',
  surface_finish: 'finish',
  cosmetic_finish: 'cosmetic',
  circuit_board: 'pcb',
  electronics_not_in_stock: 'longParts',
  approval_tests: 'cert',
  assembly: 'assy',
  running_test: 'burnin',
  packaging: 'pack',
  inspection: 'inspect',
};
const FINKIND = { powder_coat: 'powder', anodize: 'anodize', bead_blast: 'blast', hard_anodize_or_nickel: 'hard', chrome: 'chrome' };
const HOLDK = { none: '', documents: 'docs', x_ray: 'xray', doors_opened: 'tail', full_examination: 'exam', biosecurity: 'bio' };
const SET = { failed_approval_test: 'failTest', failed_inspection: 'failInspect', mold_changed_again: 'moldAgain' },
  MORE = { contract: 'contract', export_papers: 'exportDocs', laboratory_queue: 'labQueue' };
const MADE = [
  'sheet_metal',
  'cnc_parts',
  'printed_3d',
  'molded_parts',
  'vacuum_cast_parts',
  'silicone_parts',
  'cables',
  'soft_case',
  'circuit_board',
];
const flag = (d, aka) => bool(d, { def: false, quiet: true, aka });
const PRODUCT = {
  sheet_metal: flag('Sheet metal parts.', ['sheet', 'sheetmetal']),
  cnc_parts: flag('Milled or turned parts.', ['cnc', 'machined_parts', 'cnc_milling']),
  printed_3d: flag('3D printed parts in the batch.', ['3d_printing', 'printing_3d', 'print']),
  molded_parts: flag('Injection molded parts. Adds the mold.', ['molding', 'injection_molding', 'mold']),
  vacuum_cast_parts: flag('Vacuum cast parts, up to about 200.', ['vacuum_casting', 'urethane_casting']),
  silicone_parts: flag('Molded silicone parts.', ['silicone']),
  cables: flag('Cable assemblies.', ['cable', 'wiring', 'wire_harness']),
  soft_case: flag('Sewn or foamed case.', ['carry_case', 'softcase']),
  surface_finish: flag('Powder coat, anodize or plating on metal parts.', ['finish', 'coating']),
  finish_type: one(
    [
      ['powder_coat', 'powder', 'powder coating'],
      ['anodize', 'anodizing', 'anodized'],
      ['bead_blast', 'blast', 'sandblast'],
      ['hard_anodize_or_nickel', 'hard anodize', 'nickel', 'type III'],
      ['chrome', 'chrome plating'],
    ],
    'Sets the time of the finish. Left out: powder coat or anodize.',
    { quiet: true, aka: ['finish_kind'] },
  ),
  cosmetic_finish: flag(
    'Visible metal surfaces must match in color and be free of marks. Uses times from real cosmetic batches, which are much longer.',
    ['cosmetic', 'visible_surfaces'],
  ),
  circuit_board: flag('Assembled circuit boards.', ['pcb', 'pcba', 'circuit_boards']),
  electronics_not_in_stock: flag('Some electronic parts are not in stock and set the time.', ['long_parts', 'long_lead_parts']),
  radio: one(
    [
      ['none', 'no'],
      ['certified_module', 'module', 'radio module', 'wifi module', 'bluetooth module'],
      ['own_design', 'own', 'custom radio'],
    ],
    'Radio in the product. Sets the time of the approval tests.',
    { def: 'none', quiet: true },
  ),
  battery: one(
    [
      ['none', 'no'],
      ['tested_cell', 'certified battery', 'tested'],
      ['new_pack', 'new', 'custom battery'],
    ],
    'new_pack adds the UN 38.3 transport test.',
    { def: 'none', quiet: true },
  ),
  approval_tests: flag('US and EU approval tests are still to be done.', ['certification', 'cert', 'fcc_ce']),
  assembly: flag('The factory assembles and tests the product.', ['assembled']),
  running_test: flag('Running test of 2 to 7 days before packing.', ['burn_in']),
  packaging: flag('Printed packaging is made for the product.', ['custom_packaging', 'box']),
  inspection: flag('Inspection before shipment.', ['quality_inspection', 'inspect']),
};
const DAYS = obj(
  {
    first_day: date('First day that counts.', { nul: true, aka: ['start', 'start_date', 'from'] }),
    last_day: date('Last day that counts.', { nul: true, aka: ['end', 'end_date', 'to'] }),
    days: int('Working days, first and last day counted.', { nul: true, min: 1, max: 1000, aka: ['working_days'] }),
  },
  'Only counts Chinese working days, by the official holiday list. Give two of first_day, last_day, days. No other field is needed.',
);
const stepDates = (d) => dict(any('A date, or {"date": "2027-05-03", "source": "email of 2027-04-20"}'), d, { def: {}, quiet: true });
export const PLAN_REQUEST = obj(
  {
    schema: str('schedule-request/1', { quiet: true, max: 40 }),
    name: str('Product name.', { max: 120, aka: ['product_name'] }),
    start_date: date('First day of work. Left out: today.', { nul: true, aka: ['start'] }),
    needed_by: date(
      'Day the goods must have arrived. Left out: the answer says how long it takes and when the goods arrive, and feasible is null.',
      { nul: true, aka: ['need_by', 'needed_date', 'deadline', 'due_date', 'need', 'arrival_date'] },
    ),
    count_working_days: DAYS,
    quantity: int('Products in the batch.', { req: true, min: 1, max: 1000, aka: ['qty', 'products'] }),
    pieces_per_product: int('Pieces of the most repeated metal part in one product. The batch time counts pieces.', {
      min: 1,
      max: 200,
      def: 1,
      aka: ['quantity_per_product', 'per_product'],
    }),
    prototype_rounds: int('Rounds of prototypes before the batch.', { min: 0, max: 8, def: 2, aka: ['rounds', 'prototypes'] }),
    already_done: one(
      [
        ['nothing', 'none'],
        ['drawings', 'design', 'drawings ready'],
        ['supplier_chosen', 'supplier', 'factory chosen'],
        ['prototype_approved', 'prototype', 'sample_approved'],
        ['mold_approved', 'mold'],
      ],
      'The last thing that is finished on the start date.',
      { def: 'nothing', aka: ['stage', 'done'] },
    ),
    product: obj(PRODUCT, 'What the product consists of. Everything left out counts as false.', { req: true }),
    destination: one(PORTS, 'Where the goods go.', {
      req: true,
      two: {
        US: ['US_EAST', 'US_WEST'],
        USA: ['US_EAST', 'US_WEST'],
        'United States': ['US_EAST', 'US_WEST'],
        America: ['US_EAST', 'US_WEST'],
        美国: ['US_EAST', 'US_WEST'],
        CA: ['CA_WEST', 'CA_EAST'],
        Canada: ['CA_WEST', 'CA_EAST'],
        加拿大: ['CA_WEST', 'CA_EAST'],
      },
      means: portsFor,
      aka: ['country', 'ship_to'],
    }),
    freight_mode: one(
      [
        ['courier', 'express', 'DHL', 'DHL express', 'FedEx', 'UPS', 'EMS', 'by courier', '快递', '国际快递'],
        ['air_freight', 'air cargo', 'airfreight', 'air freight', '空运'],
        ['sea_lcl', 'sea', 'by sea', 'ocean', '拼箱', '海运拼箱', 'sea freight', 'ocean freight', 'LCL', 'shared container', '海运'],
        ['rail', 'train', 'rail freight', '铁路'],
      ],
      'How the batch travels.',
      {
        req: true,
        two: { air: ['courier', 'air_freight'], 'by air': ['courier', 'air_freight'] },
        hint: { plane: 'air_freight', airplane: 'air_freight', ship: 'sea_lcl', boat: 'sea_lcl' },
        say: {
          truck: { en: 'No time for road freight is stored.', zh: '没有存公路运输的时间。' },
          road: { en: 'No time for road freight is stored.', zh: '没有存公路运输的时间。' },
          FCL: {
            en: 'No time for a full container is stored. sea_lcl is a shared container and takes longer.',
            zh: '没有存整柜的时间。sea_lcl 是拼箱，会更久。',
          },
          整柜: {
            en: 'No time for a full container is stored. sea_lcl is a shared container and takes longer.',
            zh: '没有存整柜的时间。sea_lcl 是拼箱，会更久。',
          },
          卡车: { en: 'No time for road freight is stored.', zh: '没有存公路运输的时间。' },
        },
        aka: ['freight', 'mode', 'shipping'],
      },
    ),
    order_style: one(
      [
        ['factory', 'factory order'],
        ['instant_quote_site', 'instant quote', 'online shop'],
      ],
      'instant_quote_site: price on upload, no search for a supplier. Card payment and a file check of one day are counted.',
      { def: 'factory', quiet: true },
    ),
    extra_steps: list(
      one(Object.keys(MORE), 'One step.'),
      'Steps to count as well. For example a contract, export papers, the queue at the laboratory in peak months.',
      { max: 3, def: [], quiet: true },
    ),
    setbacks: list(one(Object.keys(SET), 'One setback.'), 'Setbacks to count in the plan. The result always shows what each would cost.', {
      max: 3,
      def: [],
      quiet: true,
    }),
    customs_check: one(Object.keys(HOLDK), 'A customs check to count in the plan.', { def: 'none', quiet: true }),
    risks_taken: list(one(Object.keys(RISK), 'One shortcut.'), 'Steps started early, each with a risk.', {
      max: 6,
      def: [],
      quiet: true,
      aka: ['risks'],
    }),
    status_date: date('Today, or the day of the last news. Steps that are not finished start on or after it.', { aka: ['as_of', 'today'] }),
    actual_dates: stepDates('Day on which a step was finished, by step id. The ids stand in steps[].id of an earlier result.'),
    promised_dates: stepDates('Day on which a supplier promises to finish a step, by step id as in steps[].id.'),
    prototype_decision: one(
      [
        ['pending', 'not decided'],
        ['accepted', 'approved'],
      ],
      'Has the buyer accepted the prototype? pending: the deposit gets no planned day.',
      { quiet: true },
    ),
    factory_closing: list(
      obj({ from: date('First closed day.', { req: true }), to: date('Last closed day.', { req: true }) }, 'One closing.'),
      'Closing dates stated by the factory. They replace the usual New Year closing.',
      { max: 6, def: [], quiet: true },
    ),
    duration_overrides: dict(any('Your days: a number, or {"typical": 5, "long": 9}'), 'Your own durations by id, from list_assumptions.', {
      keys: Object.keys(DUR),
      def: {},
      quiet: true,
    }),
    detail: one(
      [
        ['concise', 'short'],
        ['detailed', 'full', 'long'],
      ],
      'concise: up to 4000 characters. detailed: up to 20000.',
      { def: 'concise', quiet: true },
    ),
  },
  'Dates for a small batch made in China: arrival, latest start, steps that set the date, and changes that would meet it.',
);

const TWO_LEVELS = obj(
  { typical: numb('Typical days.', { req: true, min: 0, max: 400 }), long: numb('Days in the plan with reserve.', { min: 0, max: 600 }) },
  '',
);
const DATED = obj({ date: date('Day the step ends.', { req: true }), source: str('Where the date comes from.', { max: 300 }) }, '');
export const evidenceOf = (ids, over = {}) => {
  const e = ids.map((id) => (id in over ? 'user' : !DUR[id][6] ? 'guess' : DUR[id][8] ? 'partly_guess' : 'sourced')),
    order = ['guess', 'partly_guess', 'user', 'sourced'];
  return order.find((x) => e.includes(x)) || 'constant';
};
const has = (st, k) => !!st[k];

export function readPlan(input, ck) {
  const q = ck.run(PLAN_REQUEST, input ?? {}) || {},
    over = {};
  for (const [k, v] of Object.entries(q.duration_overrides || {})) {
    const max = k === 'slowPace' ? 100 : 400;
    if (typeof v === 'number') {
      if (v < 0 || v > max)
        ck.err('OUT_OF_RANGE', `/duration_overrides/${k}`, v, `Allowed: 0 to ${max}.`, `允许 0 到 ${max}。`, { allowed: { min: 0, max } });
      else over[k] = [v, v, v];
    } else {
      const x = ck.run(TWO_LEVELS, v, `/duration_overrides/${k}`);
      if (x?.typical != null) {
        const l = x.long ?? x.typical;
        if (k !== 'slowPace' && l < x.typical)
          ck.err('INCOMPATIBLE_VALUES', `/duration_overrides/${k}/long`, l, 'long is shorter than typical.', 'long 比 typical 还短。');
        over[k] = [x.typical, x.typical, l];
      }
    }
  }
  const p = q.product,
    bad = (at, got, en, zh, more) => ck.err('INCOMPATIBLE_VALUES', at, got, en, zh, more);
  if (p) {
    const left = Object.keys(PRODUCT).filter(
      (k) =>
        k !== 'finish_type' &&
        input.product &&
        !(k in input.product) &&
        !ck.corrections.some((c) => c.to === k && c.pointer.startsWith('/product/')),
    );
    if (left.length)
      ck.assumptions.push({
        pointer: '/product',
        value: 'none or false',
        fields: left,
        why: N('Not stated, so counted as not part of the product.', '没写，按没有算。'),
      });
    if (!MADE.some((k) => p[k]))
      ck.err('NO_PARTS', '/product', input.product, 'State at least one thing that is made.', '请至少写一种要做的东西。', {
        allowed: MADE,
      });
    const metal = p.sheet_metal || p.cnc_parts;
    for (const k of ['surface_finish', 'cosmetic_finish'])
      if (p[k] && !metal) bad(`/product/${k}`, true, `${k} applies to sheet_metal or cnc_parts.`, `${k} 只用于 sheet_metal 或 cnc_parts。`);
    if (p.finish_type && !p.surface_finish) {
      if (input.product.surface_finish === false)
        bad('/product/finish_type', p.finish_type, 'surface_finish is false.', 'surface_finish 写的是 false。');
      else if (metal) p.surface_finish = true;
      else
        bad(
          '/product/finish_type',
          p.finish_type,
          'A finish applies to sheet_metal or cnc_parts.',
          '表面处理只用于 sheet_metal 或 cnc_parts。',
        );
    }
    for (const k of ['electronics_not_in_stock', 'approval_tests'])
      if (p[k] && !p.circuit_board) bad(`/product/${k}`, true, `${k} needs circuit_board.`, `${k} 需要 circuit_board。`);
    if (p.radio && p.radio !== 'none' && !p.approval_tests)
      ck.warn(
        'RADIO_WITHOUT_TESTS',
        'The product has a radio, and no time for approval tests is counted.',
        '产品带无线，但没有算认证测试的时间。',
        '/product/radio',
      );
    const need = { failed_approval_test: 'approval_tests', failed_inspection: 'inspection', mold_changed_again: 'molded_parts' };
    for (const k of q.setbacks || []) if (!p[need[k]]) bad('/setbacks', k, `${k} needs ${need[k]}.`, `${k} 需要 ${need[k]}。`);
    if (q.extra_steps?.includes('laboratory_queue') && (!p.approval_tests || p.radio !== 'none'))
      bad(
        '/extra_steps',
        'laboratory_queue',
        'laboratory_queue applies to approval_tests of a product without radio. The other times already hold a queue.',
        'laboratory_queue 只用于不带无线的 approval_tests，其他时间里已经含排队。',
      );
  }
  if (q.already_done === 'mold_approved' && p && !p.molded_parts)
    bad('/already_done', q.already_done, 'mold_approved needs molded_parts.', 'mold_approved 需要 molded_parts。');
  if (STAGE[q.already_done] >= 3 && input.prototype_rounds > 0)
    ck.warn(
      'ROUNDS_NOT_USED',
      'The prototype is approved, so prototype_rounds is not used.',
      '样品已经确认，prototype_rounds 不再使用。',
      '/prototype_rounds',
    );
  if (q.customs_check === 'biosecurity' && q.destination && q.destination !== 'AU')
    bad('/customs_check', 'biosecurity', 'biosecurity applies to AU.', 'biosecurity 只用于 AU。');
  const ways = q.destination && LANES[PDEST[q.destination]];
  if (ways && q.freight_mode && !ways[PMODE[q.freight_mode]])
    bad('/freight_mode', q.freight_mode, 'Rail freight goes to the EU and the UK only.', '铁路只到欧盟和英国。', {
      allowed: Object.keys(PMODE).filter((k) => ways[PMODE[k]]),
    });
  const outside = (at, d) => {
    if (d > LAST) {
      ck.err('NO_HOLIDAY_DATA', at, d, `Chinese holidays are stored up to ${LAST}.`, `中国假期只存到 ${LAST}。`, {
        allowed: { max: LAST },
      });
      return true;
    }
    if (d < FIRST) {
      ck.err('NO_HOLIDAY_DATA', at, d, `Holidays are stored from ${FIRST}.`, `假期从 ${FIRST} 起才有。`, { allowed: { min: FIRST } });
      return true;
    }
    return false;
  };
  for (const k of ['start_date', 'needed_by', 'status_date']) if (q[k]) outside(`/${k}`, q[k]);
  if (q.start_date && q.needed_by && q.needed_by <= q.start_date)
    bad('/needed_by', q.needed_by, 'needed_by must be after start_date.', 'needed_by 要晚于 start_date。');
  (q.factory_closing || []).forEach((c, i) => {
    if (c.from && c.to && c.to < c.from) bad(`/factory_closing/${i}/to`, c.to, 'to is before from.', 'to 早于 from。');
  });
  if (ck.errors.length) return { q };
  if (q.quantity < 10 || q.quantity > 100)
    ck.warn(
      'OUTSIDE_USUAL_QUANTITY',
      `${q.quantity} products: the published times are mostly for 10 to 100.`,
      `${q.quantity} 套：公开的交期大多是 10 到 100 套的。`,
      '/quantity',
    );
  const st = {
    name: q.name || '',
    start: q.start_date,
    need: q.needed_by || LAST,
    stage: STAGE[q.already_done],
    rounds: q.prototype_rounds,
    qty: q.quantity,
    per: q.pieces_per_product,
    dest: PDEST[q.destination],
    mode: PMODE[q.freight_mode],
    shop: q.order_style === 'instant_quote_site',
    finishKind: FINKIND[p.finish_type],
    radio: { none: '', certified_module: 'module', own_design: 'own' }[p.radio],
    battery: { none: '', tested_cell: 'tested', new_pack: 'new' }[p.battery],
    hold: HOLDK[q.customs_check],
    closing: q.factory_closing,
    asOf: q.status_date || null,
    actual: {},
    promised: {},
  };
  for (const [k, f] of Object.entries(FLAG)) st[f] = !!p[k];
  for (const [k, f] of Object.entries(RISK)) st[f] = q.risks_taken.includes(k);
  for (const [k, f] of Object.entries(SET)) st[f] = q.setbacks.includes(k);
  for (const [k, f] of Object.entries(MORE)) st[f] = q.extra_steps.includes(k);
  if (st.shop && st.contract)
    ck.warn(
      'CONTRACT_ON_A_SITE',
      'An instant-quote site normally has no contract. It is counted because you asked.',
      '在线报价网站一般不签合同，按您写的算了。',
      '/extra_steps',
    );
  const get = (id, l) => (id in over ? over[id][l] : DUR[id][3 + l]),
    sources = {},
    ids = plan({ ...st }, get, false).tasks.map((t) => t.id);
  for (const [field, into] of [
    ['actual_dates', st.actual],
    ['promised_dates', st.promised],
  ])
    for (const [id, v] of Object.entries(q[field])) {
      const at = `/${field}/${id}`;
      if (!ids.includes(id)) {
        ck.err('UNKNOWN_FIELD', at, v, `This plan has no step ${id}.`, `这份计划里没有步骤 ${id}。`, { allowed: ids });
        continue;
      }
      const x = ck.run(DATED, typeof v === 'string' ? { date: v } : v, at);
      if (!x?.date || outside(at, x.date)) continue;
      if (field === 'actual_dates' && st.asOf && x.date > st.asOf)
        bad(at, x.date, 'An actual date lies after status_date.', '实际日期晚于 status_date。');
      into[id] = x.date;
      if (x.source) (sources[id] ||= {})[field === 'actual_dates' ? 'actual' : 'promised'] = x.source;
    }
  if (ck.errors.length) return { q };
  const can = changes(st).map((c) => c.id);
  for (const k of q.risks_taken)
    if (!can.includes(RISK[k]))
      ck.warn('RISK_WITHOUT_EFFECT', `${k} changes nothing in this plan.`, `${k} 在这份计划里不起作用。`, '/risks_taken');
  if (st.vacuum && pieces(st) > 200)
    ck.warn(
      'TOO_MANY_FOR_VACUUM_CASTING',
      `${pieces(st)} pieces: vacuum casting is offered for up to about 200.`,
      `${pieces(st)} 件：真空复模一般只做到 200 件左右。`,
      '/quantity',
    );
  if (st.cosmetic)
    ck.warn(
      'COSMETIC_FROM_FEW_CASES',
      'Cosmetic parts: the times come from 5 prototype rounds and 4 batches of premium keyboards and desk goods.',
      '外观件：工期来自 5 轮样品和 4 个批次，都是高端键盘和桌面用品。',
      '/product/cosmetic_finish',
    );
  if (['guess', 'third_party'].includes(OFF[OFF_OF[st.dest]].basis))
    ck.warn(
      'HOLIDAYS_NOT_OFFICIAL',
      `Holidays of ${OFF[OFF_OF[st.dest]].n.en} come from a third-party list.`,
      `${OFF[OFF_OF[st.dest]].n.zh}的假期来自第三方列表。`,
      '/destination',
    );
  return { q, st, get, over, sources };
}

/* ---------- changes that meet the date ---------- */
const low = (s) => s[0].toLowerCase() + s.slice(1);
const FIELD = (st) => {
  const o = [],
    c = changes(st),
    risk = (id) => c.find((x) => x.id === id)?.risk;
  if (st.stage < 2)
    o.push({
      key: 'already_done',
      set: { already_done: 'supplier_chosen' },
      patch: { stage: 2 },
      name: N('drawings and supplier ready on the start date', '开始那天图纸和供应商都已定好'),
      risk: risk('s2'),
    });
  if (st.stage < 3 && st.rounds > 1)
    o.push({
      key: 'prototype_rounds',
      set: { prototype_rounds: st.rounds - 1 },
      patch: { rounds: st.rounds - 1 },
      name: N(
        `${st.rounds - 1 === 1 ? 'one prototype round is' : st.rounds - 1 + ' prototype rounds are'} enough`,
        `只打 ${st.rounds - 1} 轮样`,
      ),
      risk: risk('r-'),
    });
  for (const [k, m] of Object.entries(PMODE))
    if (c.some((x) => x.id === 'm-' + m))
      o.push({
        key: 'freight_mode',
        set: { freight_mode: k },
        patch: { mode: m },
        name: N(`the batch goes by ${MODES[m].en.toLowerCase()}`, `批量改走${MODES[m].zh}`),
        risk: risk('m-' + m),
      });
  for (const [k, f] of Object.entries(RISK))
    if (!st[f] && c.some((x) => x.id === f))
      o.push({
        key: k,
        set: { risks_taken: [k] },
        patch: { [f]: true },
        name: N(low(c.find((x) => x.id === f).name.en), c.find((x) => x.id === f).name.zh),
        risk: risk(f),
      });
  return o;
};
// Shapes that sites with instant prices make from a file. Molds, cables, assembly and matched surfaces need a factory that answers.
const SITE = {
  key: 'order_style',
  set: { order_style: 'instant_quote_site' },
  patch: { shop: true, contract: false },
  name: N('the parts are ordered at an instant-quote site', '零件改在报价网站下单'),
  risk: N(
    'The site makes the parts as drawn: nobody reviews the design for you, and each process can be a separate order.',
    '网站照图加工，没人替您审设计；不同工艺可能要分开下单。',
  ),
};
export const siteCan = (st) =>
  !st.shop &&
  st.stage < 3 &&
  (st.sheet || st.cnc || st.print || st.pcb) &&
  !['mold', 'vacuum', 'silicone', 'cable', 'softcase', 'cosmetic', 'assy', 'burnin'].some((k) => st[k]);
export function searchOptions(st, get, max = 5) {
  const F = FIELD(st).filter((f) => !(Object.keys(st.actual || {}).length && ['already_done', 'prototype_rounds'].includes(f.key))),
    need = day(st.need),
    found = [],
    join = (cs) => {
      const o = {};
      for (const c of cs) for (const [k, v] of Object.entries(c.set)) o[k] = k === 'risks_taken' ? [...(o[k] || []), ...v] : v;
      return o;
    };
  let tried = 0,
    best = null;
  const test = (cs) => {
    if (new Set(cs.map((c) => c.key)).size < cs.length || found.some((f) => f.cs.every((x) => cs.includes(x)))) return;
    tried++;
    const s = Object.assign({}, st, ...cs.map((c) => c.patch)),
      b = plan(s, get, true),
      row = { cs, s, end: b.finish };
    if (!best || b.finish < best.end) best = row;
    if (b.finish <= need) found.push(row);
  };
  for (let i = 0; i < F.length; i++) test([F[i]]);
  for (let i = 0; i < F.length; i++) for (let j = i + 1; j < F.length; j++) test([F[i], F[j]]);
  for (let i = 0; i < F.length; i++) for (let j = i + 1; j < F.length; j++) for (let k = j + 1; k < F.length; k++) test([F[i], F[j], F[k]]);
  if (!found.length && siteCan(st)) {
    const G = F.filter((f) => f.key !== 'already_done');
    test([SITE]);
    for (const f of G) test([SITE, f]);
    for (let i = 0; i < G.length; i++) for (let j = i + 1; j < G.length; j++) test([SITE, G[i], G[j]]);
  } // tried last, when nothing else is in time
  const show = (r) => ({
    changes: join(r.cs),
    text: N(r.cs.map((c) => c.name.en).join('; '), r.cs.map((c) => c.name.zh).join('；')),
    arrival_typical: iso(plan(r.s, get, false).finish),
    arrival_with_margin: iso(r.end),
    risks: r.cs.filter((c) => c.risk?.en).map((c) => c.risk),
  });
  return {
    tried,
    meets: found
      .sort((a, b) => a.cs.length - b.cs.length || a.end - b.end)
      .slice(0, max)
      .map(show),
    closest: !found.length && best ? show(best) : null,
  };
}

/* ---------- what a setback would cost ---------- */
function whatIf(st, get, a) {
  const rows = [],
    add = (id, patch, en, zh, dur) => {
      const x = plan({ ...st, ...patch }, get, false),
        y = plan({ ...st, ...patch }, get, true);
      rows.push({
        id,
        name: N(en, zh),
        days_later: x.finish - a.finish,
        arrival_typical: iso(x.finish),
        arrival_with_margin: iso(y.finish),
        duration_id: dur,
        evidence: evidenceOf([dur]),
      });
    };
  if ((st.sheet || st.cnc) && !st.cosmetic)
    add(
      'cosmetic_finish',
      { cosmetic: true },
      'Visible surfaces must match in color and be free of marks',
      '外观面要求颜色一致、不能有痕迹',
      'cnccosBatch',
    );
  if (st.stage < 3 && !Object.keys(st.actual).length)
    add(
      'one_more_prototype_round',
      { rounds: st.rounds + 1 },
      'The prototype fails and one more round is needed',
      '样品不行，要多打一轮',
      'test',
    );
  if (st.pcb && st.cert && !st.failTest)
    add('failed_approval_test', { failTest: true }, 'The approval test fails the first time', '认证测试第一次没过', 'certFix');
  if (st.inspect && !st.failInspect) add('failed_inspection', { failInspect: true }, 'The inspection fails', '验货没过', 'rework');
  if (!st.hold) {
    add('customs_documents', { hold: 'docs' }, 'Customs asks for documents', '海关要求补文件', 'customsHoldDocs');
    add('customs_full_examination', { hold: 'exam' }, 'Customs opens and examines the goods', '海关开箱查验', 'customsExam');
  }
  return rows;
}

/* ---------- plan_schedule ---------- */
const ASK_WHOM = {
  files: 'buyer',
  quotes: 'buyer',
  test: 'buyer',
  sample: 'forwarder',
  inspect: 'inspection_company',
  contract: 'buyer',
  certFix: 'laboratory',
};
export const WORDS = {
  sheet_metal: ['sheet metal parts', '钣金件'],
  cnc_parts: ['CNC parts', 'CNC 件'],
  printed_3d: ['3D printed parts', '3D 打印件'],
  molded_parts: ['molded parts', '注塑件'],
  vacuum_cast_parts: ['vacuum-cast parts', '真空复模件'],
  silicone_parts: ['silicone parts', '硅胶件'],
  cables: ['cables', '线束'],
  soft_case: ['a soft case', '软包'],
  surface_finish: ['surface finish', '表面处理'],
  cosmetic_finish: ['visible surfaces that must match and be free of marks', '颜色要一致、不能有痕迹的外观面'],
  circuit_board: ['circuit boards', '电路板'],
  electronics_not_in_stock: ['electronic parts that are not in stock', '非现货电子元件'],
  radio: ['radio', '无线'],
  battery: ['battery', '电池'],
  approval_tests: ['approval tests still to be done', '还没做的认证测试'],
  assembly: ['assembly at the factory', '工厂组装'],
  running_test: ['a running test before packing', '出货前老化测试'],
  packaging: ['printed packaging', '定制包装'],
  inspection: ['inspection before shipment', '出货前验货'],
};
// Counts Chinese working days and nothing else: official holidays, weekends and make-up days, and closing days that were given.
function countDays(input) {
  const ck = new Checker(),
    F = PLAN_REQUEST.fields,
    own = {
      schema: F.schema,
      name: F.name,
      count_working_days: F.count_working_days,
      factory_closing: F.factory_closing,
      detail: F.detail,
    },
    x = {},
    more = [];
  for (const [k, v] of Object.entries(input))
    if (Object.hasOwn(F, k) && !Object.hasOwn(own, k)) more.push(k);
    else if (k !== 'project') x[k] = v;
    else more.push(k);
  const q = ck.run(obj(own, ''), x) || {},
    w = q.count_working_days || {},
    stop = () => failed('schedule-result/1', READ, ck.errors, { corrections: ck.corrections }),
    at = '/count_working_days';
  for (const k of more)
    ck.err(
      'INCOMPATIBLE_VALUES',
      '/' + k,
      input[k],
      'count_working_days only counts days. Leave this field out, or leave count_working_days out for a full plan.',
      'count_working_days 只数日子。请去掉这个字段；要排完整计划，就去掉 count_working_days。',
    );
  if (!ck.errors.length && [w.first_day, w.last_day, w.days].filter((v) => v != null).length !== 2)
    ck.err(
      'MISSING_FIELD',
      at,
      input.count_working_days,
      'Give exactly two of first_day, last_day and days.',
      '请在 first_day、last_day、days 里正好填两个。',
      { allowed: ['first_day', 'last_day', 'days'] },
    );
  for (const k of ['first_day', 'last_day'])
    if (w[k] && (w[k] > LAST || w[k] < FIRST))
      ck.err('NO_HOLIDAY_DATA', `${at}/${k}`, w[k], `Holidays are stored from ${FIRST} to ${LAST}.`, `假期只存了 ${FIRST} 到 ${LAST}。`, {
        allowed: { min: FIRST, max: LAST },
      });
  if (w.first_day && w.last_day && w.last_day < w.first_day)
    ck.err('INCOMPATIBLE_VALUES', at + '/last_day', w.last_day, 'last_day is before first_day.', 'last_day 早于 first_day。');
  for (const [i, c] of (q.factory_closing || []).entries())
    if (c.from && c.to && c.to < c.from)
      ck.err('INCOMPATIBLE_VALUES', `/factory_closing/${i}/to`, c.to, 'to is before from.', 'to 早于 from。');
  if (ck.errors.length) return stop();
  const own2 = q.factory_closing.map((c) => [day(c.from), day(c.to)]),
    bank = calendar(() => 0, 'USE', []).bank,
    work = (n) => (own2.some(([a, b]) => n >= a && n <= b) ? 0 : bank(n));
  let a, b, n;
  if (w.first_day && w.days) {
    [a, b] = ahead(work, day(w.first_day), w.days);
    n = w.days;
  } else if (w.last_day && w.days) {
    [a, b] = behind(work, day(w.last_day), w.days);
    n = w.days;
  } else {
    a = day(w.first_day);
    b = day(w.last_day);
    n = 0;
    for (let d = a; d <= b; d++) n += work(d);
  }
  if (b > day(LAST) || a < day(FIRST)) {
    ck.err(
      'NO_HOLIDAY_DATA',
      at,
      null,
      `The count leaves the stored holidays, ${FIRST} to ${LAST}.`,
      `数到了假期数据之外（只存了 ${FIRST} 到 ${LAST}）。`,
      { allowed: { min: FIRST, max: LAST } },
    );
    return stop();
  }
  for (const [k, d] of [
    ['first_day', w.first_day],
    ['last_day', w.last_day],
  ])
    if (d && !work(day(d)))
      ck.warn(
        'NOT_A_WORKING_DAY',
        `${d} is not a working day in China. ${k === 'first_day' ? 'The first day that counts is after it.' : 'The last day that counts is before it.'}`,
        `${d} 在中国不是工作日，${k === 'first_day' ? '从它后面第一个工作日数起' : '数到它前面最后一个工作日'}。`,
        `${at}/${k}`,
      );
  if (b >= day('2028-01-01'))
    ck.warn(
      'HOLIDAYS_PROJECTED',
      'Chinese holidays from 2028 on are expected dates. The official list for 2028 comes out in late 2027.',
      '2028 年起的中国假期是预计的，官方安排要到 2027 年底才公布。',
    );
  for (const y of Object.values(LNY)) {
    const c = day(y);
    if (c >= a - 5 && c <= b + 5 && !own2.some(([f, t]) => f <= c + 30 && t >= c - 30))
      ck.warn(
        'FACTORY_CLOSES_LONGER',
        `Only the official holiday around New Year ${y.slice(0, 4)} is left out. Most factories close longer: ask for the dates and put them into factory_closing.`,
        `${y.slice(0, 4)} 年春节只扣了法定假期。多数工厂停得更久：请向工厂问清停工和开工的日期，再算一次。`,
      );
  }
  let next = b + 1;
  while (!work(next) && next < day(LAST)) next++;
  const closures = HOLIDAYS.filter(([f, t]) => day(t) >= a && day(f) <= b)
    .map(([f, t, r, sure]) => ({ reason: r, from: f, to: t, basis: sure ? 'official' : 'projected' }))
    .concat(
      q.factory_closing
        .filter((c) => day(c.to) >= a && day(c.from) <= b)
        .map((c) => ({ reason: N('Closing dates stated by the factory', '工厂自己写的停工日期'), from: c.from, to: c.to, basis: 'user' })),
    )
    .sort((x, y) => (x.from < y.from ? -1 : 1));
  return ok('schedule-result/1', READ, {
    answer: { first_day: iso(a), last_day: iso(b), days: n, calendar_days: b - a + 1, next_working_day: iso(next) },
    closures,
    make_up_days: EXTRA_WORK.filter((d) => day(d) >= a && day(d) <= b),
    sources: [SRC.gov26, SRC.gov27]
      .filter((_, i) => [2026, 2027][i] >= +iso(a).slice(0, 4) && [2026, 2027][i] <= +iso(b).slice(0, 4))
      .map((s) => ({ url: s.u, page_date: s.d, read_on: READ })),
    inputs_used: q,
    assumptions: ck.assumptions,
    corrections: ck.corrections,
    warnings: ck.warnings,
    next_step: N(
      'For the next step, add transport and other calendar days to last_day, and call again with the new first_day.',
      '下一步要接着算时：在 last_day 后面加上运输等自然日，用新的 first_day 再调用一次。',
    ),
  });
}
export function planSchedule(input, today = READ) {
  if (input?.count_working_days != null) return countDays(input);
  const ck = new Checker(),
    first_ =
      input && typeof input === 'object' && !Array.isArray(input) && input.start_date == null && input.start == null
        ? { ...input, start_date: today }
        : input;
  if (first_ !== input) ck.assume('/start_date', today, 'No start was given: the work starts today.', '没给开始日期，按今天开始算。');
  const { q, st, get, over, sources } = readPlan(first_, ck),
    stop = () => failed('schedule-result/1', READ, ck.errors, { corrections: ck.corrections });
  if (ck.errors.length) return stop();
  // Without a date to meet, the latest dates are those that keep the arrival with the reserve.
  const open = !q.needed_by;
  if (open) {
    const f = plan(st, get, true).finish;
    if (f <= day(LAST)) st.need = iso(f);
  }
  const a = plan(st, get, false),
    b = plan(st, get, true),
    last = day(LAST);
  if (b.finish > last) {
    ck.err(
      'NO_HOLIDAY_DATA',
      '/start_date',
      q.start_date,
      `The plan ends after ${LAST}, where holidays are not stored.`,
      `计划会排到 ${LAST} 以后，那之后没有假期数据。`,
      { allowed: { max: LAST } },
    );
    return stop();
  }
  const need = a.need,
    side = (p) => ({
      arrival: iso(p.finish),
      calendar_days: p.finish - p.start,
      days_late: open ? null : Math.max(0, p.finish - need),
      latest_start: open ? null : iso(p.latest),
    }),
    feasible = open ? null : b.finish <= need ? true : a.finish <= need ? 'only_without_margin' : false,
    dated = Object.keys(st.actual).length || Object.keys(st.promised).length || st.asOf;
  if (Math.min(a.latest, b.latest) < day(FIRST))
    ck.warn(
      'LATEST_START_BEFORE_DATA',
      `The latest start lies before ${FIRST}. Holidays before that date are not counted.`,
      `最晚开始日早于 ${FIRST}，那之前的假期没有计入。`,
    );
  if (Math.max(a.finish, b.finish, need) >= day('2028-01-01'))
    ck.warn(
      'HOLIDAYS_PROJECTED',
      'Chinese holidays from 2028 on are expected dates. The official list for 2028 comes out in late 2027.',
      '2028 年起的中国假期是预计的，官方安排要到 2027 年底才公布。',
    );
  // without any reported date: the first plan, kept for comparison
  const base = dated ? plan({ ...st, actual: {}, promised: {}, asOf: null }, get, false) : null,
    baseB = dated ? plan({ ...st, actual: {}, promised: {}, asOf: null }, get, true) : null;
  for (const t of a.tasks)
    if (t.early)
      ck.warn(
        'PROMISE_TOO_EARLY',
        `${stepName(t, st.mode, 'en')}: the promised day lies before the steps in front of it are finished, so the calculated day is used.`,
        `${stepName(t, st.mode, 'zh')}：承诺的日期早于前面步骤的完成日，所以用的是算出来的日期。`,
        `/promised_dates/${t.id}`,
      );
  const pend = q.prototype_decision === 'pending' && st.stage < 3 && st.rounds > 0,
    gateSteps = new Set();
  if (pend) {
    const open = (id) => {
      if (gateSteps.has(id)) return;
      gateSteps.add(id);
      a.by[id].next.forEach(open);
    };
    for (const n of a.by['test' + st.rounds].next) open(n);
  }
  const steps = a.tasks.map((t) => {
    const m = b.by[t.id],
      ids = idsOf(t),
      z = (p, x) => {
        const [s, e] = shown(x),
          [ls, le] = shown(x, true);
        return {
          start: iso(s),
          end: iso(e),
          latest_start: open ? null : iso(ls),
          latest_end: open ? null : iso(le),
          days: +x.len.toFixed(2),
          float_calendar_days: x.free,
          critical: x.crit,
        };
      },
      first = pend && a.by['test' + st.rounds].next.includes(t.id),
      T = z(a, t),
      M = z(b, m);
    if (first)
      for (const o of [T, M]) {
        o.start = null;
        o.end = null;
      }
    return {
      id: t.id,
      label: N(stepName(t, st.mode, 'en'), stepName(t, st.mode, 'zh')),
      after: t.pre,
      calendar: STEP_CALENDAR[t.kind],
      duration_ids: ids,
      evidence: evidenceOf(ids, over),
      ...(t.covers ? { covers: t.covers } : {}),
      ...(dated
        ? {
            date_used: t.used,
            actual: st.actual[t.id] || null,
            promised: st.promised[t.id] || null,
            estimated_end: iso(shown(base.by[t.id])[1]),
            ...(sources[t.id] ? { date_source: sources[t.id] } : {}),
          }
        : {}),
      ...(first ? { waits_for: 'prototype_decision' } : gateSteps.has(t.id) ? { only_if: 'prototype_decision' } : {}),
      typical: T,
      with_margin: M,
    };
  });
  const used = [...new Set(a.tasks.flatMap(idsOf))],
    count = {};
  for (const id of used) {
    const e = evidenceOf([id], over);
    count[e] = (count[e] || 0) + 1;
  }
  const opt = feasible === true || open ? { tried: 0, meets: [], closest: null } : searchOptions(st, get),
    weak = Object.entries(
      a.tasks
        .filter((t) => t.crit && !t.done)
        .flatMap(idsOf)
        .reduce((o, id) => ({ ...o, [id]: (o[id] || 0) + 1 }), {}),
    )
      .map(([id, n]) => ({ id, n, e: evidenceOf([id], over), spread: n * (get(id, 2) - get(id, 1)) }))
      .filter((x) => /guess/.test(x.e))
      .sort((x, y) => y.spread - x.spread)
      .slice(0, 3);
  const closures = [];
  for (const c of st.closing)
    closures.push({ reason: N('Closing dates stated by the factory', '工厂自己写的停工日期'), from: c.from, to: c.to, basis: 'user' });
  for (const [y, c] of Object.entries(LNY)) {
    const n = day(c),
      f = n - get('cnyBefore', 1),
      t = n + get('cnyAfter', 1),
      t2 = n + get('cnyAfter', 2);
    if (st.closing.some((x) => day(x.from) <= n + 30 && day(x.to) >= n - 30)) continue;
    if (t2 >= a.start && f <= b.finish)
      closures.push({
        reason: N(`Factories closed for New Year ${y}`, `${y} 年春节工厂停工`),
        from: iso(f),
        to: iso(t),
        to_with_margin: iso(t2),
      });
  }
  for (const [f, t, n, sure] of HOLIDAYS)
    if (day(t) >= a.start && day(f) <= b.finish) closures.push({ reason: n, from: f, to: t, basis: sure ? 'official' : 'projected' });
  if (feasible !== true && !open && !opt.meets.length && !st.shop && st.stage < 3 && !siteCan(st))
    ck.warn(
      'SITE_NOT_TRIED',
      'An instant-quote site was not tried as a way out: it makes single parts from a file, and this product has steps that need a factory.',
      '没有试“改在报价网站下单”：网站只照图做单个零件，这个产品有几步要工厂来做。',
    );
  const late = feasible !== true && !open,
    unsaid = ck.assumptions.find((x) => x.pointer === '/product')?.fields || [],
    questions = weak.map((w) =>
      ask(
        ASK_WHOM[w.id] || (DUR[w.id][0] === 'ship' ? 'forwarder' : DUR[w.id][0] === 'rule' ? 'laboratory' : 'factory'),
        `How many days for: ${DUR[w.id][1].en}?`,
        `“${DUR[w.id][1].zh}”要几天？`,
        `${get(w.id, 1)} days are counted${w.n > 1 ? `, ${w.n} times` : ''}. That number is ${w.e === 'guess' ? 'a guess' : 'partly a guess'}.`,
        `现在按 ${get(w.id, 1)} 天算${w.n > 1 ? `，用了 ${w.n} 次` : ''}，这个数${w.e === 'guess' ? '是猜的' : '有一部分是猜的'}。`,
        { duration_id: w.id },
      ),
    );
  if (pend)
    questions.unshift(
      ask(
        'buyer',
        'Do you accept the prototype?',
        '您接受这个样品吗？',
        'The batch deposit has no planned day until you decide. Only you can decide this.',
        '您决定之前，批量定金没有计划日期。这件事只能由您决定。',
      ),
    );
  if (unsaid.length)
    questions.push(
      ask(
        'buyer',
        `Does the product have any of these: ${unsaid.map((k) => WORDS[k][0]).join(', ')}?`,
        `产品有没有这些：${unsaid.map((k) => WORDS[k][1]).join('、')}？`,
        'Each one can move the arrival date.',
        '每一项都可能改变到货日。',
        { about: 'product' },
      ),
    );
  const fr = a.by.freight,
    deadlines = [
      {
        id: 'book_freight',
        name: N('Book the freight', '订舱'),
        date: iso(shown(fr, !open)[0] - 14),
        basis: open
          ? N('14 days before the planned day on which the goods leave. The 14 days are a guess.', '计划发货日前 14 天。14 天是猜测。')
          : N('14 days before the latest day on which the goods can leave. The 14 days are a guess.', '最晚发货日前 14 天。14 天是猜测。'),
        evidence: 'guess',
      },
    ];
  if (st.mode === 'sea')
    deadlines.push({
      id: 'container_closing',
      name: N('Goods at the warehouse for the shared container', '货送到拼箱仓库'),
      date: null,
      basis: N(
        `${CUTOFF.typical} to ${CUTOFF.latest} days before the ship leaves. Missing it costs up to a week. Ask the forwarder for the day.`,
        `开船前 ${CUTOFF.typical} 到 ${CUTOFF.latest} 天。错过要多等最多一周。具体哪天请问货代。`,
      ),
      evidence: 'partly_guess',
    });
  const not = [
    ...(st.contract ? [] : [['contract, 5 to 15 working days', '签合同，5 到 15 个工作日']]),
    ['freight booking', '订舱'],
    ...(st.exportDocs || a.by.papers ? [] : [['export papers that the carrier does not do', '承运人不包办的出口资料']]),
    ...(st.pcb && st.cert && !st.labQueue && !st.radio
      ? [['a longer queue at the laboratory in peak months', '实验室旺季的额外排队']]
      : []),
  ];
  let moved = null;
  if (dated) {
    const by = a.tasks
      .filter((t) => t.crit && t.used !== 'estimated' && t.used !== 'before_actual')
      .map((t) => ({ t, d: shown(t)[1] - shown(base.by[t.id])[1] }))
      .filter((x) => x.d)
      .sort((x, y) => Math.abs(y.d) - Math.abs(x.d))[0];
    moved = {
      first_plan_typical: iso(base.finish),
      first_plan_with_margin: iso(baseB.finish),
      days_moved_typical: a.finish - base.finish,
      days_moved_with_margin: b.finish - baseB.finish,
      moved_by: by ? by.t.id : st.asOf && a.finish !== base.finish ? 'status_date' : null,
    };
  }
  return ok('schedule-result/1', READ, {
    answer: {
      feasible,
      needed_by: q.needed_by ?? null,
      start_date: q.start_date,
      typical: side(a),
      with_margin: side(b),
      reserve_days: b.finish - a.finish,
      ...(pend
        ? {
            condition: N(
              `Only if the buyer accepts the prototype by ${iso(a.by['test' + st.rounds].ef)}.`,
              `前提是买家在 ${iso(a.by['test' + st.rounds].ef)} 前接受样品。`,
            ),
          }
        : {}),
    },
    ...(moved ? { compared_with_first_plan: moved } : {}),
    critical_path: a.tasks.filter((t) => t.crit).map((t) => t.id),
    critical_path_definition: 'the chain of steps, each one the last to finish before the next, that ends with the arrival',
    options_that_meet_date_with_margin: opt.meets,
    closest_option: opt.closest,
    combinations_tried: opt.tried,
    what_if: whatIf(st, get, a),
    deadlines,
    steps,
    closures: closures.sort((x, y) => (x.from < y.from ? -1 : 1)),
    destination_holidays: {
      country: OFF[OFF_OF[st.dest]].n,
      basis: OFF[OFF_OF[st.dest]].basis,
      source: SRC[OFF[OFF_OF[st.dest]].src].u,
      ...(OFF[OFF_OF[st.dest]].note ? { note: OFF[OFF_OF[st.dest]].note } : {}),
    },
    human_decisions: [
      N('accept the prototype before the batch deposit', '付批量定金前，接受样品'),
      ...(st.mold && st.stage < 4 ? [N('approve the drawing before the mold', '开模前，批准图纸')] : []),
      N(
        `accept the ${st.inspect ? 'inspection result' : 'batch'} before the final payment`,
        `付尾款前，接受${st.inspect ? '验货结果' : '这批货'}`,
      ),
    ].slice(st.stage >= 3 ? 1 : 0),
    evidence: {
      durations_used: used.length,
      sourced: count.sourced || 0,
      user: count.user || 0,
      partly_guess: count.partly_guess || 0,
      guess: count.guess || 0,
    },
    accuracy: planAccuracy(st),
    durations_used: used.map((id) => ({
      id,
      name: DUR[id][1],
      short: get(id, 0),
      typical: get(id, 1),
      long: get(id, 2),
      calendar: STEP_CALENDAR[DUR[id][2]],
      evidence: evidenceOf([id], over),
      ...(DUR[id][7] && !(id in over) ? { note: DUR[id][7] } : {}),
      sources: id in over ? [] : (DUR[id][6] || []).map((k) => ({ url: SRC[k].u, page_date: SRC[k].d, read_on: READ })),
    })),
    inputs_used: { ...q, pieces_of_one_part: pieces(st), freight_covers: lane(st)[1] },
    assumptions: ck.assumptions,
    corrections: ck.corrections,
    warnings: ck.warnings,
    not_included: not.map((x) => N(...x)),
    questions,
    next_step: pend
      ? N('Decide on the prototype. Without that the batch cannot start.', '先决定样品收不收。不决定，批量就不能开始。')
      : late
        ? opt.meets.length
          ? N(
              `Decide if this is possible: ${opt.meets[0].text.en}. Then call again with it.`,
              `先看这样行不行：${opt.meets[0].text.zh}。行的话按它再算一次。`,
            )
          : N(
              'Move needed_by, or start earlier. No combination of up to three changes meets the date with reserve.',
              '请推迟需要日期或提前开始。最多三项一起改，也没有能带余量赶上的办法。',
            )
        : N('Send the dates to the factory and ask it to confirm each one.', '把日期发给工厂，请它逐条确认。'),
  });
}
const CUT = [
  ['record_changes', 0],
  ['from_project', 0],
  ['durations_used', 0],
  ['destination_holidays', 0],
  ['accuracy', 0],
  ['corrections', 2],
  ['closures', 3],
  ['critical_path_definition', 0],
  ['human_decisions', 0],
  ['deadlines', 0],
  ['questions', 2],
  ['what_if', 3],
  ['options_that_meet_date_with_margin', 3],
  ['assumptions', 4],
  ['closures', 0],
  ['questions', 1],
  ['not_included', 0],
  ['options_that_meet_date_with_margin', 2],
  ['warnings', 1],
  ['assumptions', 2],
  ['what_if', 0],
  ['steps', 12],
  ['steps', 0],
];
export function planView(R, detail) {
  if (R.status !== 'ok' || !R.steps) return tidyNumbers(R);
  const V = structuredClone(R);
  if (detail !== 'detailed') {
    delete V.durations_used;
    delete V.inputs_used;
    V.inputs_used = { note: 'as sent, plus the assumptions' };
    delete V.critical_path_definition;
    V.steps = R.steps.map((s) => ({
      id: s.id,
      end: s.typical.end,
      end_margin: s.with_margin.end,
      ...(s.waits_for ? { waits_for: s.waits_for } : {}),
      ...(s.date_used && s.date_used !== 'estimated' ? { date_used: s.date_used, estimated_end: s.estimated_end } : {}),
      ...(s.typical.critical ? {} : { float: s.typical.float_calendar_days }),
    }));
    V.not_included = R.not_included.map((x) => x.en);
    V.options_that_meet_date_with_margin = R.options_that_meet_date_with_margin.map(({ text, risks, ...o }) => ({
      ...o,
      risks: risks.map((r) => r.en),
    }));
    V.closures = R.closures.map((c) => ({ reason: c.reason.en, from: c.from, to: c.to }));
    V.what_if = R.what_if.map((w) => ({ id: w.id, days_later: w.days_later, arrival_typical: w.arrival_typical }));
    V.deadlines = R.deadlines.filter((d) => d.date).map((d) => ({ id: d.id, date: d.date }));
    V.human_decisions = R.human_decisions.map((x) => x.en);
    V.accuracy = R.accuracy.text.en;
    delete V.destination_holidays;
  }
  return tidyNumbers(fit(V, LIMITS[detail] || LIMITS.concise, CUT));
}
export { GROUPS, DESTS, TN, has };
