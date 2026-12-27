// Values that were fixed inside the formulas. Each has an id, a unit, a source or the label "guess", like the rates.
// [name, unit, value, source ids or null (guess), note, 1 = a fixed quantity such as a density]
import { RATES, SOURCES, MATERIALS, DESTS, READ } from './cost-rates.mjs';
import { N } from './text.mjs';

export const CONSTS = {
  dhlList: [
    N('DHL Express list price from China, by weight', 'DHL 中国出口公布价，按重量'),
    'CNY',
    [
      [1, 670, 809],
      [5, 1959, 2195],
      [10, 3549, 3795],
      [20, 6549, 6635],
      [50, 13950, 15200],
      [100, 27900, 30400],
    ],
    ['dhl'],
    N(
      '[kg, United States, Europe], before fuel. Between two weights a straight line is used.',
      '[公斤, 美国, 欧洲]，不含燃油。两档之间按直线算。',
    ),
  ],
  airVol: [N('Volume divisor for air freight weight', '空运体积重除数'), 'cm³/kg', 6000, null],
  cartonKg: [N('Weight of the empty carton', '空纸箱重量'), 'kg', 0.2, null],
  itemVol: [N('Volume of bought items, from their weight', '外购件体积，按重量推'), 'cm³/kg', 5000 / 1.4, null],
  advMin: [N('Courier fee for paying the duty, lowest', '快递垫付关税手续费，最低'), 'USD', 17.5, ['dhlUS']],
  mpfMin: [N('US customs fee, lowest for formal entry', '美国海关规费，正式报关最低'), 'USD', 34.58, ['mpf']],
  mpfMax: [N('US customs fee, highest', '美国海关规费，最高'), 'USD', 670.86, ['mpf']],
  formalAt: [N('Value above which formal entry is counted', '超过这个货值按正式报关算'), 'USD', 2500, ['mpf']],
  hmf: [N('US harbor fee, sea freight', '美国港口维护费，海运'), '%', 0.125, null],
  kfT: [
    N('Bend K-factor by thickness', '折弯 K 系数，按板厚'),
    'mm',
    [
      [1, 0.38],
      [1.2, 0.4],
      [1.5, 0.42],
      [2, 0.42],
      [2.5, 0.44],
      [3, 0.45],
      [4, 0.46],
      [5, 0.47],
      [6, 0.48],
    ],
    ['bjK'],
    N('For an inside radius equal to the thickness.', '内圆角等于板厚时。'),
  ],
  pmmaT: [
    N('Acrylic sheet price against 3 mm, by thickness', '亚克力板价相对 3 mm，按厚度'),
    'mm',
    [
      [1, 0.53],
      [3, 1],
      [10, 3.33],
      [20, 6.7],
    ],
    ['xinchen'],
    N(
      'From 80, 150 and 500 CNY per m² at 1, 3 and 10 mm. Above 10 mm it is extended.',
      '由 1、3、10 mm 的 80、150、500 元推出，10 mm 以上是外推。',
    ),
  ],
  metalVat: [
    N('Chinese VAT inside published metal prices', '公开金属价里含的增值税'),
    '%',
    13,
    ['bjMat', 'gnee'],
    N(
      'Two pages say their prices include VAT. The other price pages do not say. It is taken out because an export price has no VAT.',
      '有两个来源写明含税，其他价格页没写。出口价不含税，所以减掉。',
    ),
  ],
  finFew: [N('Pieces up to which the single-part finish price applies', '几件以内按单件表面处理价'), '', 5, ['bjPowder']],
  airBreak: [N('Weight from which air freight is priced by the index', '空运从多少公斤起按指数价'), 'kg', 45, ['sinoAir']],
  dhlRemoteKg: [N('Courier, remote area, by weight', '快递，偏远地区，按重量'), 'CNY/kg', 4, ['dhlFuel']],
  insUplift: [N('Insured value against goods and freight', '投保额相对货值加运费'), '%', 110, ['sinoIns']],
  bendLong: [N('Bend longer than 1,000 mm', '折弯长于 1,000 mm 的倍数'), '×', 1.5, null],
  bendThick: [N('Bend in sheet thicker than 3 mm', '板厚超过 3 mm 的折弯倍数'), '×', 1.3, null],
  pierceT: [N('Sheet thickness above which a pierce costs more', '超过这个板厚穿孔加价'), 'mm', 3, null],
  smallTool: [N('Inside corner radius below which cutting slows down', '内角半径小于这个值就走慢'), 'mm', 3, null],
  deepPocket: [N('Pocket more than 4 times deeper than its tool is wide', '凹槽深度超过刀径 4 倍的时间倍数'), '×', 1.4, null],
  freeform: [N('Freeform surfaces, finish cutting time', '自由曲面精加工时间倍数'), '×', 2, null],
  benchTight: [N('Bench work when tolerances are tight', '高精度时钳工时间倍数'), '×', 1.5, null],
  setups5: [
    N('Clampings on a 5-axis machine, for a part that needs more on 3 axes', '在三轴上要多次装夹的零件，改用五轴后的装夹次数'),
    '',
    2,
    null,
  ],
};
for (const [k, m] of Object.entries(MATERIALS)) {
  CONSTS['rho.' + k] = [N('Density, ' + m.n.en, '密度，' + m.n.zh), 'g/cm³', m.rho, null, null, 1];
  if (m.k && m.k !== 1)
    CONSTS['speed.' + k] = [N('Cutting speed against aluminum, ' + m.n.en, '相对铝的切削速度，' + m.n.zh), '×', m.k, null];
  if (m.kh && m.kh !== 1)
    CONSTS['drill.' + k] = [N('Drilling and tapping time against aluminum, ' + m.n.en, '相对铝的钻孔攻丝时间，' + m.n.zh), '×', m.kh, null];
  if (m.lx) CONSTS['laser.' + k] = [N('Laser cutting against 5052, ' + m.n.en, '相对 5052 的激光切割，' + m.n.zh), '×', m.lx, ['bjAl']];
}
for (const [k, d] of Object.entries(DESTS))
  if (d.vat)
    CONSTS['vat.' + k] = [N('Import VAT, ' + d.n.en, '进口增值税，' + d.n.zh), '%', d.vat, [k === 'GB' ? 'ukVat' : 'euVat'], null, 1];

export const FIXED = (id) => id in CONSTS;
const D = N('', '');
// One shape for rates and constants.
export function entry(id) {
  const R = RATES[id];
  if (R)
    return {
      id,
      name: R[1],
      unit: R[2],
      low: R[3],
      value: R[4],
      high: R[5],
      sources: (R[6] || []).map((k) => ({ id: k, ...SOURCES[k] })),
      note: R[7] || D,
      evidence: !R[6] ? 'guess' : R[8] ? 'partly_guess' : 'sourced',
      group: R[0],
    };
  const C = CONSTS[id];
  if (C)
    return {
      id,
      name: C[0],
      unit: C[1],
      low: null,
      value: C[2],
      high: null,
      sources: (C[3] || []).map((k) => ({ id: k, ...SOURCES[k] })),
      note: C[4] || D,
      evidence: C[5] ? 'constant' : C[3] ? 'sourced' : 'guess',
      group: 'constant',
    };
  return null;
}
// How many of these numbers come from where. own: calculated here from published prices, so there is no public page to link to.
export const tally = (ids) => {
  const n = { public: 0, own: 0, partly_guess: 0, guess: 0, constant: 0 };
  for (const id of ids) {
    const e = entry(id);
    n[e.evidence !== 'sourced' ? e.evidence : e.sources.some((s) => s.u) ? 'public' : 'own']++;
  }
  return n;
};
export const valueOf = (id) => (RATES[id] ? RATES[id][4] : CONSTS[id] ? CONSTS[id][2] : undefined);
export { READ };
