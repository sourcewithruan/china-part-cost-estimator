// The same result as one plain page for people. The first sentence is the answer. Every amount says per product or whole order.
import { usd, num, trim, plain } from './text.mjs';
import { WORDS } from './plan-api.mjs';
import { PROCESSES, PLACES } from './project-fields.mjs';
import { explain, spoken } from './glossary.mjs';
import { cellNote } from './cost-extra.mjs';
import { MATERIAL, PRINTED } from './cost-fields.mjs';
import { MATERIALS } from './cost-rates.mjs';

const MON = 'January February March April May June July August September October November December'.split(' ');
const COUNTRY = {
  US: ['the United States', '美国'],
  DE: ['Germany', '德国'],
  FR: ['France', '法国'],
  NL: ['the Netherlands', '荷兰'],
  GB: ['the United Kingdom', '英国'],
};
export const PLACE = {
  US_EAST: ['the US East Coast', '美国东岸'],
  US_WEST: ['the US West Coast', '美国西岸'],
  EU_NORTH: ['Northern Europe', '欧洲北部'],
  DE: ['Germany', '德国'],
  NL: ['the Netherlands', '荷兰'],
  GB: ['the United Kingdom', '英国'],
  CA_EAST: ['eastern Canada', '加拿大东部'],
  CA_WEST: ['western Canada', '加拿大西部'],
  AU: ['Australia', '澳大利亚'],
};
const BY = {
  courier: ['by courier', '走快递'],
  air_freight: ['by air freight', '走空运'],
  sea_lcl: ['by sea in a shared container', '走海运拼箱'],
  ex_works: ['collected at the factory', '在工厂自提'],
  rail: ['by rail', '走铁路'],
};
export const LINE = {
  material: ['Material', '材料'],
  setup: ['Setup and programming', '开机和编程'],
  cutting: ['Cutting and machining', '切割和加工'],
  bending: ['Bending', '折弯'],
  finish: ['Finish', '表面处理'],
  tools_and_molds: ['Tools and molds', '模具和原型件'],
  chinese_vat: ['Chinese VAT', '中国增值税'],
  threads_hardware_welds: ['Threads, hardware, welds', '攻丝、压铆、焊接'],
  file_check: ['File check', '审图'],
  overhead_profit: ['Factory overhead and profit', '工厂管理费和利润'],
  raised_to_minimum_charge: ['Raised to the minimum charge', '补足最低收费'],
  items: ['Bought items', '外购件'],
  packing: ['Packing', '包装'],
  raised_to_minimum_order: ['Raised to the minimum order', '补足最低订单'],
  freight: ['Freight', '运费'],
  duty: ['Import duty', '进口关税'],
  clearance: ['Customs clearance', '清关费'],
};
const EV = {
  guess: ['a guess', '猜测'],
  partly_guess: ['partly a guess', '部分是猜测'],
  sourced: ['from a public source', '有公开来源'],
  own: ['calculated here from published prices', '这里用公开价算出来的'],
  user: ['your value', '您给的数'],
  constant: ['a fixed value', '固定值'],
};
const TO = {
  forwarder: ['Freight forwarder', '货代'],
  customs_broker: ['Customs broker', '报关行'],
  factory: ['Factory', '工厂'],
  buyer: ['You', '您'],
  supplier: ['Supplier', '供应商'],
  laboratory: ['Test laboratory', '实验室'],
  inspection_company: ['Inspection company', '验货公司'],
  person_in_charge: ['Person in charge', '负责人'],
};

export const dateText = (s, l) => {
  if (!s) return '';
  const [y, m, d] = s.split('-').map(Number);
  return l === 'zh' ? `${y} 年 ${m} 月 ${d} 日` : `${MON[m - 1]} ${d}, ${y}`;
};
const $ = (v) => (v == null ? '' : usd(v)),
  pick = (a, l) => (a ? a[l === 'zh' ? 1 : 0] : ''),
  tx = (o, l) => (o == null ? '' : typeof o === 'string' ? o : l === 'zh' ? o.zh : o.en);
const NAMES = new Intl.DisplayNames(['en'], { type: 'region' });
const place = (c, l) => pick(COUNTRY[c], l) || (l === 'zh' ? PLACES[c] : /^[A-Z]{2}$/.test(c) && NAMES.of(c)) || c;
// The page under construction shows everything (detail: detailed) or the first few entries with the number of the others.
let ALL = false;
const RANGE_OF = (z) => (z ? '要看全部，就说“给我详细结果”' : 'ask for the detailed result to see all');
let toldAll = false;
export const more = (l, n, z) => {
  if (ALL || l.length <= n) return l;
  const k = l.length - n,
    how = toldAll ? '' : z ? `（${RANGE_OF(1)}）` : ` (${RANGE_OF(0)})`;
  toldAll = true;
  return [...l.slice(0, n), z ? `另有 ${k} 条${how}` : `${k} more${how}`];
};
const code = (v) =>
  '`' +
  String(typeof v === 'string' ? v : JSON.stringify(v))
    .replace(/[\s`]+/g, ' ')
    .slice(0, 120) +
  '`';
const where = (p, l) => {
  const k = p.split('/').filter(Boolean),
    i = k.findIndex((x) => /^\d+$/.test(x)),
    of = i > 0 ? { parts: ['part', '零件'], bought_items: ['item', '外购件'], lines: ['line', '行'] }[k[i - 1]] : null,
    f = FIELD[k.at(-1)];
  return l === 'zh' && (of || f) ? `${of ? `${of[1]} ${+k[i] + 1}${f ? '：' : ''}` : ''}${f ? f[1] : ''}（${code(p)}）` : code(p);
};
// Something is missing in the record: a person reads names, not the words of the JSON.
const options = (e, l) =>
  (e.part && e.got == null
    ? e.allowed.map((x) => PROCESSES[x]?.[l === 'zh' ? 1 : 0] ?? x)
    : e.allowed.map((x) => (typeof x === 'string' ? code(x) : x))
  )
    .slice(0, 40)
    .join(l === 'zh' ? '、' : ', ');
// The input can be read and there is no price: the reason is the first sentence.
const noPrice = (R, l) => {
  const z = l === 'zh',
    [a, ...rest] = R.errors;
  return [
    `**${tx(a.detail, l)}** ${z ? '所以没有价。' : 'So there is no price.'}`,
    ...(rest.length ? ['', ...more(rest, 11, z).map((e) => '- ' + (typeof e === 'string' ? e : tx(e.detail, l)))] : []),
  ].join('\n');
};
export const errorPage = (R, l) => {
  if (R.errors.length && R.errors.every((e) => e.code === 'GEOMETRY_NOT_PRICED')) return noPrice(R, l);
  const z = l === 'zh',
    E = more(R.errors, 12, z),
    n = R.errors.length + (R.errors_left_out || 0);
  return [
    z ? `**没有算。输入有 ${n} 处要改。**` : `**No result. ${n === 1 ? 'One entry has' : n + ' entries have'} to be corrected.**`,
    '',
    ...E.map((e) =>
      typeof e === 'string'
        ? '- ' + e
        : `- ${e.part && e.got == null ? '' : `${where(e.pointer, l)}${e.also_at?.length ? (z ? ` 等 ${e.also_at.length + 1} 处` : ` and ${e.also_at.length} more places`) : ''}${e.got != null ? (z ? `，收到 ${code(e.got)}` : `, received ${code(e.got)}`) : ''}${z ? '：' : ': '}`}${e.code === 'MISSING_FIELD' ? tx(e.detail, l).replace(/([“"])([A-Za-z]\w*)([”"])/, (m, a, f, b) => (FIELD[f] ? a + pick(FIELD[f], l) + b : m)) : tx(e.detail, l)}${e.did_you_mean ? (z ? ` 您是不是要写 ${code(e.did_you_mean)}？` : ` Possible value: ${code(e.did_you_mean)}.`) : ''}${Array.isArray(e.allowed) && e.allowed.length ? (z ? `可以写：${options(e, l)}。` : ` Allowed: ${options(e, l)}.`) : e.allowed?.min != null ? (e.allowed.max == null ? (z ? ` 最少 ${e.allowed.min}。` : ` At least ${e.allowed.min}.`) : z ? ` 范围 ${e.allowed.min} 到 ${e.allowed.max}。` : ` Range ${e.allowed.min} to ${e.allowed.max}.`) : ''}`,
    ),
  ].join('\n');
};
// A default in plain words. Unknown fields keep their own name.
const FIELD = {
  hole_position: ['where the holes are', '孔的位置'],
  process: ['process', '工艺'],
  quantity_per_product: ['pieces per product', '每套件数'],
  tolerance_mm: ['tolerance', '公差'],
  class: ['customs declaration', '报关方式'],
  thickness_mm: ['sheet thickness in mm', '板厚（mm）'],
  material: ['material', '材料'],
  finish: ['finish', '表面处理'],
  volume_percent: ['share of the block that remains, %', '剩下的体积占毛坯（%）'],
  holes: ['holes', '孔数'],
  hole_diameter_mm: ['hole diameter in mm', '孔径（mm）'],
  sides_machined: ['clampings', '装夹次数'],
  bends: ['bends', '折弯数'],
  weight_kg: ['weight in kg', '重量（公斤）'],
  kind: ['kind of item', '类别'],
  customs_material: ['duty class of the item', '关税类别'],
  already_done: ['finished on the start date', '开始那天已做完'],
  prototype_rounds: ['prototype rounds', '打样轮数'],
  quantity: ['quantity', '数量'],
  pieces_per_product: ['pieces of the same metal part in one product', '一套里同一种金属件有几件'],
  chinese_vat: ['Chinese price', '中国价'],
  side_actions: ['side actions of the mold', '模具滑块'],
  prototype_products: ['prototypes, products', '打样套数'],
  from: ['side that hands over', '交出工作的一方'],
  file: ['part file', '零件文件'],
  destination: ['destination', '目的地'],
  country: ['country', '目的地国家'],
  freight: ['freight', '运法'],
  freight_mode: ['freight', '运法'],
  mode: ['freight', '运法'],
  start_date: ['start date', '开始日期'],
  needed_by: ['date needed', '需要的日期'],
  order_style: ['way of ordering', '下单方式'],
  quantities: ['quantities', '数量'],
  parts: ['parts', '零件'],
  product: ['what the product has', '产品里有什么'],
  project: ['project record', '项目记录'],
  name: ['name', '名称'],
  drawing_unit: ['unit of the drawing', '图纸单位'],
  close_gaps_mm: ['gaps to close in mm', '允许补上的缺口（mm）'],
  tapped_holes: ['tapped holes', '攻丝孔数'],
  countersinks: ['countersinks', '沉孔数'],
  pressed_hardware: ['pressed nuts and studs', '压铆件数'],
  weld_length_mm: ['weld length in mm', '焊缝长（mm）'],
  spot_welds: ['spot welds', '点焊数'],
  heat_treatment: ['heat treatment', '热处理'],
  laser_marking: ['laser marking', '激光打标'],
  silk_screen_colors: ['colors of the silk-screen print', '丝印颜色数'],
  measurement_report: ['measurement report', '尺寸报告'],
  wire_cut_mm2: ['wire-cut area in mm²', '慢走丝面积（mm²）'],
  remote_area: ['remote area', '偏远地区'],
  lithium_battery: ['lithium battery', '锂电池'],
  customs_check: ['customs check', '海关查验'],
  battery: ['battery', '电池'],
  radio: ['radio', '无线'],
  length_mm: ['length in mm', '长（mm）'],
  width_mm: ['width in mm', '宽（mm）'],
  height_mm: ['height in mm', '高（mm）'],
  diameter_mm: ['diameter in mm', '直径（mm）'],
  duty_rate_percent: ['duty rate in %', '关税率（%）'],
  currency: ['currency', '币种'],
  unit_price: ['unit price', '单价'],
  reply_text: ['text of the reply', '回复原文'],
  CNY: ['yuan for one US dollar', '1 美元换多少人民币'],
};
const VALUE = {
  axis: ['one hole on the axis', '一个孔，在轴心'],
  axis_and_beside: ['one on the axis, the others beside it', '一个在轴心，别的在轴心外'],
  nothing: ['nothing', '什么都没有'],
  standard: ['±0.1 mm or wider', '±0.1 mm 或更宽'],
  parts_by_material: ['as separate parts, by material', '按零件材料'],
  none: ['none', '无'],
  sheet_metal: ['sheet metal', '钣金'],
  cnc_milling: ['CNC milling', 'CNC 铣'],
  cnc_turning: ['CNC turning', 'CNC 车'],
  printing_3d: ['3D printing', '3D 打印'],
  export_without_vat: ['export price without VAT', '出口不含税价'],
  laser_cut_plastic_or_wood: ['laser-cut plastic or wood', '激光切塑料或木板'],
  vacuum_casting: ['vacuum casting', '真空复模'],
  injection_molding_soft_tool: ['injection molding, aluminum tool', '软模注塑'],
  electronic: ['electronic', '电子'],
  bought: ['bought item', '外购件'],
  factory: ['factory', '工厂'],
  instant_quote_site: ['website with instant prices', '当场出价的网站'],
  courier: ['courier', '快递'],
  air_freight: ['air freight', '空运'],
  sea_lcl: ['shared container by sea', '海运拼箱'],
  rail: ['rail', '铁路'],
  auto: ['read from the file', '从文件里读'],
  ...PLACE,
};
export function assumed(x, l) {
  const z = l === 'zh',
    path = x.pointer.split('/').filter(Boolean),
    key = path.at(-1),
    i = path.findIndex((p) => /^\d+$/.test(p)),
    of =
      i > 0
        ? z
          ? `${path[i - 1] === 'parts' ? '零件' : '外购件'} ${+path[i] + 1}：`
          : `${path[i - 1] === 'parts' ? 'part' : 'item'} ${+path[i] + 1}: `
        : '';
  if (x.fields)
    return z
      ? `产品里没有${x.fields
          .map((f) => WORDS[f]?.[1] || f)
          .join('、')
          .replace(/^(?=[A-Za-z])/, ' ')}（有的话请补上，到货日会变）`
      : `the product has no ${x.fields.map((f) => WORDS[f]?.[0] || f).join(', ')} (add what is wrong, the arrival can change)`;
  const v = typeof x.value === 'object' ? JSON.stringify(x.value) : VALUE[x.value] ? pick(VALUE[x.value], l) : String(x.value);
  return `${of}${FIELD[key] ? pick(FIELD[key], l) : key}${z ? '：' : ': '}${v}`;
}
export const tail = (R, l, max = 3) => {
  const z = l === 'zh',
    o = [],
    q = (R.questions || []).filter((x, i, A) => A.findIndex((y) => y.en === x.en) === i);
  if (q.length)
    o.push(
      '',
      z ? '**要问的**' : '**To ask**',
      '',
      ...more(
        q.map((x) => `${pick(TO[x.to], l) || x.to}${z ? '：' : ': '}${z ? x.zh : x.en}`),
        max,
        z,
      ).map((x) => '- ' + x),
    );
  if (R.assumptions?.length) {
    const a = ALL ? R.assumptions : R.assumptions.slice(0, 6),
      rest = R.assumptions.length - a.length;
    o.push(
      '',
      (z ? '您没写、按默认算的：' : 'Not stated, so assumed: ') +
        a.map((x) => assumed(x, l)).join(z ? '；' : '; ') +
        (rest ? (z ? `；另有 ${rest} 项` : `; ${rest} more`) : '') +
        (z ? '。' : '.'),
    );
  }
  return o;
};
// These stand above the result: the record holds two values, or values that nobody chose.
const ON_TOP = ['TWO_VALUES', 'QUANTITY_NOT_CLEAR', 'NOBODY_CHOSE'];
const warn = (R, l, max = 3, skip = new Set()) => {
  const w = (R.warnings || []).filter(
    (x, i, A) => !skip.has(x.code) && !ON_TOP.includes(x.code) && A.findIndex((y) => y.detail?.en === x.detail?.en) === i,
  );
  return w.length
    ? [
        '',
        l === 'zh' ? '**注意**' : '**Note**',
        '',
        ...more(
          w.map((x) => tx(x.detail, l)),
          max,
          l === 'zh',
        ).map((x) => '- ' + x),
      ]
    : [];
};
const data = (R, l) => [
  '',
  l === 'zh'
    ? `数据读取日期 ${R.data_date}。这是按公开价格做的估算，不是工厂报价。`
    : `Data read on ${R.data_date}. An estimate from published prices, not a quotation.`,
];

/* ---------- cost ---------- */
const SELL = { online_platform: ['online platform', '线上平台'], factory: ['factory', '工厂'] };
// A printed price holds for the printing material. The page says which one, and when it is not the material of the request.
const printedIn = (x, used, R, l) => {
  const z = l === 'zh',
    name = (c) => MATERIALS[MATERIAL[c]].n[l],
    L = (s) => s.split(', '),
    got = L(x.material),
    stated = !(R.priced || []).some((p) => p.tool_chose.includes('material'))
      ? (x.only_for ? [...new Set(x.only_for.map((p) => p.material_stated))] : L(used.material)).filter(
          (m) => !got.includes(PRINTED[m] || m),
        )
      : [];
  const who = (l) => l.map((p) => p[z ? 'zh' : 'en']).join(z ? '、' : ', '),
    only = !x.only_for
      ? ''
      : z
        ? `只换 ${who(x.only_for)}，${who(x.unchanged)} 不变`
        : `only ${who(x.only_for)}, while ${who(x.unchanged)} ${x.unchanged.length === 1 ? 'stays' : 'stay'} as priced above`;
  if (x.process !== 'printing_3d') return only && (z ? `（${only}）` : ` (${only})`);
  const a = got.map(name).join(z ? '、' : ', '),
    b = stated.map(name).join(z ? '、' : ', ');
  return z
    ? `（${only && only + '；'}打印材料是 ${a}${b ? `，不是您要的 ${b}` : ''}）`
    : ` (${only && only + '; '}printed in ${a}${b ? `, not in the material you stated, ${b}` : ''})`;
};
export function costPage(R, l) {
  const z = l === 'zh',
    a = R.answer,
    n = a.quantity,
    both = a.seller === 'not_stated',
    S = both ? ['online_platform', 'factory'] : [a.seller],
    at = (s) => (both ? a[s] : a),
    none = a.freight_mode === 'ex_works',
    by = pick(BY[a.freight_mode], l),
    o = [],
    D = both ? a.factory : a,
    per = (v) => $(v / n),
    F = ['freight', 'duty', 'clearance'],
    L = Object.fromEntries(R.lines_order_usd.map((x) => [x.id, x]));
  const value = (x) =>
      none
        ? [x.factory_per_product, x.factory_per_product_low, x.factory_per_product_high, x.factory_order]
        : [x.delivered_per_product.value, x.delivered_per_product.low, x.delivered_per_product.high, x.delivered_order],
    sets = z ? `${num(n)} 套` : `${num(n)} product${n === 1 ? '' : 's'}`,
    weak = S.filter((s) => s && at(s).reference_only),
    lack = R.without_price || [];
  const one = (s) => {
    const who = s && both ? pick(SELL[s], l) : '';
    if (at(s).no_price) return z ? `${who}没有价` : `no ${who} price`;
    const [v, lo, hi, all] = value(at(s));
    return z
      ? `${who}每套 ${$(v)}（区间 ${$(lo)} 到 ${$(hi)}，整单 ${$(all)}）`
      : `${who ? who + ' ' : ''}${$(v)} per product (range ${$(lo)} to ${$(hi)}, whole order ${$(all)})`;
  };
  // The first sentence is the answer with its conditions: what is missing, and whether it is only a reference.
  const ref = !weak.length
      ? ''
      : z
        ? `${both && weak.length === 1 ? `${pick(SELL[weak[0]], l)}的价` : ''}只作参考，不比 AI 自己估得准`
        : `${both && weak.length === 1 ? `the ${pick(SELL[weak[0]], l)} price is ` : ''}only a reference, no better than the estimate of an AI model`,
    gone = !lack.length
      ? ''
      : z
        ? `不是整套的价，还缺${lack
            .map((x) => tx(x, l))
            .join('、')
            .replace(/^(?=[\w$])/, ' ')}`
        : `not the whole product, no price for ${lack.map((x) => tx(x, l)).join(', ')}`,
    head = [gone, ref].filter(Boolean).join(z ? '；' : '; ');
  o.push(
    z
      ? `**${S.map(one).join('；')}。** ${sets}，${none ? '在工厂自提' : `送到${place(a.destination, l)}，${by}`}。这是按公开价估算的，不是报价${head ? '；' + head : ''}。`
      : `**${S.map(one)
          .join('; ')
          .replace(/^[a-z]/, (c) =>
            c.toUpperCase(),
          )}.** ${sets.replace(/^./, (c) => c.toUpperCase())}, ${none ? 'collected at the seller' : `delivered to ${place(a.destination, l)} ${by}`}. An estimate from published prices, not a quotation${head ? '; ' + head : ''}.`,
  );
  const pct = (k) =>
      k === 'duty' && R.duty?.by_goods?.length
        ? z
          ? `（税率 ${[...new Set(R.duty.by_goods.map((d) => `${trim(d.percent, 2)}%`))].join('、')}）`
          : ` (rate ${[...new Set(R.duty.by_goods.map((d) => `${trim(d.percent, 2)}%`))].join(', ')})`
        : '',
    other = a.process_prices;
  if (other) {
    const cost = (x) =>
        S.map((s) => {
          const v = x[s === 'factory' ? 'factory_per_product' : 'online_platform_per_product'],
            w = both ? pick(SELL[s], l) + ' ' : '';
          return v == null ? (z ? `${w}没有价` : `${w}no price`) : w + $(v);
        }).join(z ? '，' : ', '),
      nm = (x) =>
        x.process
          .split(', ')
          .map((k) => pick(PROC[k], l))
          .join(z ? '或' : ' or ');
    o.push(
      '',
      z
        ? `**没写工艺，形状看不准是怎么做的。每套（不含运费）：**`
        : '**No process was stated, and the shape does not settle it. Per product, without freight:**',
      '',
      ...[other.as_priced, ...other.other].map(
        (x, i) => `- ${nm(x)}${i ? printedIn(x, other.as_priced, R, l) : z ? '（上面用的）' : ' (used above)'}${z ? '：' : ': '}${cost(x)}`,
      ),
    );
  }
  // What was priced, with what the tool chose itself in the first place.
  const W = R.priced || [],
    chose = W.filter((x) => x.tool_chose.includes('material')),
    show = 8;
  if (W.length)
    o.push(
      '',
      z ? '**算的是什么**' : '**What was priced**',
      '',
      ...(chose.length
        ? [
            z
              ? `- 没写材料，下面标「待确认」的材料是工具代选的，换材料价格会变。`
              : '- No material was stated. A material marked "to be confirmed" was chosen by the tool, and another one changes the price.',
          ]
        : []),
      ...more(
        W.map(
          (x) =>
            `${x[l === 'zh' ? 'zh' : 'en']}${z ? `。${a.seller === 'online_platform' ? '平台' : '工厂'}价每件 ${$(x.usd_per_piece)}` : `. ${$(x.usd_per_piece)} each ${a.seller === 'online_platform' ? 'on the platform' : 'at the factory'}`}`,
        ),
        show,
        z,
      ).map((x) => '- ' + x),
      ...((k) =>
        k && k.usd && a.quantity && a.seller !== 'online_platform'
          ? [z ? `- 工厂的包装：每套 ${$(k.usd / a.quantity)}` : `- Packing at the factory: ${$(k.usd / a.quantity)} per product`]
          : [])((R.lines_order_usd || []).find((k) => k.id === 'packing')),
    );
  const pieces = R.parts.reduce((s, p) => s + p.pieces, 0) / n;
  if (pieces > 1)
    o.push(
      '',
      z
        ? `一套里有 ${trim(pieces, 0)} 个定制零件。下面「每套」都是指这一整套。`
        : `One product holds ${trim(pieces, 0)} custom pieces. "Per product" means all of them together.`,
    );
  const first = (R.warnings || []).filter((w) => !ON_TOP.includes(w.code) && (a.check_first || []).includes(w.code));
  if (first.length)
    o.push(
      '',
      z ? '**先看这几条，它们会改变价格**' : '**Read these first, they change the price**',
      '',
      ...first.map((w) => '- ' + tx(w.detail, l)),
    );
  if (both)
    o.push(
      '',
      z
        ? '线上平台把很多人的单拼在一起做，传文件当场出价。工厂为您单独开机，复杂件、组装和指定工艺多半要找工厂。按单报价的 3D 打印服务商也算在工厂这一种。'
        : 'An online platform pools the orders of many buyers and shows a price at once. A factory sets up for your order. Complex parts, assembly and special processes usually need a factory. A 3D printing service that quotes each order counts as a factory.',
    );
  if (both && at('online_platform').no_price) o.push('', tx(at('online_platform').no_price, l));
  if (a.why_prices_differ) {
    const w = tx(a.why_prices_differ, l),
      bare = !(at('factory') || {}).delivered_per_product;
    o.push(
      '',
      bare ? w : l === 'zh' ? '不算运费，' + w : w.replace(/^The /, 'Without freight, the ').replace(/^By /, 'Without freight, by '),
    );
  }
  if (a.print_prices) {
    const { used: u, other: v } = a.print_prices;
    o.push(
      '',
      z
        ? `3D 打印有两家服务商公开了价，差得很远，没有取中间数。上面用的是 ${u.website}：${u.how.zh}，每套的打印件 ${$(u.printed_parts_per_product)}。换成 ${v.website}：${v.how.zh}，每套的打印件 ${$(v.printed_parts_per_product)}${v.delivered_per_product == null ? '' : `，送到是每套 ${$(v.delivered_per_product)}`}。`
        : `Two print services publish prices that are far apart, and no value between them is used. Above is ${u.website}: ${u.how.en}, printed parts ${$(u.printed_parts_per_product)} per product. With ${v.website}: ${v.how.en}, printed parts ${$(v.printed_parts_per_product)} per product${v.delivered_per_product == null ? '' : `, ${$(v.delivered_per_product)} delivered`}.`,
    );
  }
  if (R.chinese_vat === 'domestic_with_vat')
    o.push(
      '',
      z
        ? '这是中国境内买家的价：含 13% 增值税，没有加出口的费用。'
        : 'This is the price for a buyer inside China: with 13% VAT, without the extra of an export order.',
    );
  if (!none) {
    const v = S.filter((s) => at(s).import_vat_not_included > 0).map((s) => [at(s).import_vat_not_included, s]);
    if (v.length)
      o.push(
        '',
        z
          ? `进口增值税另付，整单约 ${v.map(([x, s]) => $(x) + (both ? `（${pick(SELL[s], l)}）` : '')).join('或 ')}。`
          : `Import VAT comes on top, for the whole order about ${v.map(([x, s]) => $(x) + (both ? ` (${pick(SELL[s], l)})` : '')).join(' or ')}.`,
      );
    o.push(
      '',
      z
        ? `${both ? '工厂这一种，' : ''}每套 ${$(D.delivered_per_product.value)} 里：${a.seller === 'online_platform' ? '平台' : '工厂'} ${$(D.factory_per_product)}${F.map((k) => (L[k] ? `，${LINE[k][1]} ${L[k].usd == null ? '未知' : per(L[k].usd) + pct(k)}` : '')).join('')}${R.in_freight_quote ? `（${R.in_freight_quote.includes('duty') ? '清关和关税' : '清关'}已含在货代报价里）` : ''}。如果每个数都往贵的方向走，每套 ${$(R.range.all_rates_unfavorable)}。`
        : `${both ? 'With the factory, of' : 'Of'} the ${$(D.delivered_per_product.value)} per product: ${a.seller === 'online_platform' ? 'platform' : 'factory'} ${$(D.factory_per_product)}${F.map((k) => (L[k] ? `, ${LINE[k][0].toLowerCase()} ${L[k].usd == null ? 'unknown' : per(L[k].usd) + pct(k)}` : '')).join('')}${R.in_freight_quote ? ` (${R.in_freight_quote.includes('duty') ? 'clearance and duty are' : 'clearance is'} in the freight quote)` : ''}. If every rate is unfavorable: ${$(R.range.all_rates_unfavorable)} per product.`,
    );
    const w = R.freight_weight;
    if (w && w.billed != null)
      o.push(
        '',
        z
          ? `计费重量：毛重 ${trim(w.gross_kg, 1)} kg，体积 ${trim(w.volume_m3, 3)} m³${w.volume_kg == null ? '' : `（折合 ${trim(w.volume_kg, 1)} kg）`}，按 ${trim(w.billed, 2)} ${w.billed_unit} 收，${{ volume: '因为体积大', gross: '因为分量重', weight_step: '因为跨过这一档更便宜', minimum: '这是最低收费量' }[w.billed_from]}。`
          : `Billed weight: ${trim(w.gross_kg, 1)} kg gross, ${trim(w.volume_m3, 3)} m³${w.volume_kg == null ? '' : ` (counts as ${trim(w.volume_kg, 1)} kg)`}, billed as ${trim(w.billed, 2)} ${w.billed_unit} ${{ volume: 'because of the volume', gross: 'because of the weight', weight_step: 'because the next weight step costs less', minimum: 'as the smallest billed amount' }[w.billed_from]}.`,
      );
    const other =
      !R.savings?.some((s) => s.id.startsWith('freight_')) &&
      R.alternatives.filter((x) => !x.chosen && x.freight_mode !== 'ex_works').sort((x, y) => x.per_product - y.per_product)[0];
    if (other) {
      const less = other.per_product < D.delivered_per_product.value * 0.97;
      const cell = R.inputs_used?.freight?.lithium_battery,
        note = cellNote({ courier: 'courier', air_freight: 'air', sea_lcl: 'sea' }[other.freight_mode], cell);
      o.push(
        '',
        z
          ? `别的运法里最便宜的是${pick(BY[other.freight_mode], l).slice(1)}${/55/.test(other.price_basis || '') ? '（有企业折扣时）' : ''}：每套 ${$(other.per_product)}${less ? '，比现在便宜' : '，不比现在便宜'}。${note[1]}`
          : `The lowest other way is ${pick(BY[other.freight_mode], l).replace(/^by /, '')}${/55/.test(other.price_basis || '') ? ' at a business discount' : ''}: ${$(other.per_product)} per product${less ? ', which is less' : ', which is not less'}.${note[0]}`,
      );
    }
  }
  if (R.first_order)
    o.push(
      '',
      z
        ? `第一单连打样、验货等一次性费用，已知的合计 ${$(R.first_order.known_total_usd)}（整单${both ? '，按工厂价' : ''}）${R.first_order.unknown.length ? `，另有 ${R.first_order.unknown.length} 项没有价格` : ''}。`
        : `First order with the one-time costs that are known: ${$(R.first_order.known_total_usd)} for the whole order${both ? ' at the factory price' : ''}${R.first_order.unknown.length ? `. ${R.first_order.unknown.length} one-time ${R.first_order.unknown.length === 1 ? 'cost has' : 'costs have'} no price` : ''}.`,
    );
  const base = none ? D.factory_per_product : D.delivered_per_product.value;
  const T = ALL ? R.top_uncertainties : R.top_uncertainties.slice(0, 3);
  if (T.length)
    o.push(
      '',
      z ? '**最没把握的数**' : '**Weakest numbers**',
      '',
      ...T.map((t) =>
        t.rate_id === 'pLevel'
          ? z
            ? `- 打印服务商公开的价有两种，上面用的是${t.value < 1.5 ? '按重量的' : '按件的'}。换成另一种，每套${t.per_product_up > 0.01 ? `多 ${$(t.per_product_up)}` : `少 ${$(-t.per_product_down)}`}。${t.how_to_settle.zh}`
            : `- Print services publish two price levels, and the one ${t.value < 1.5 ? 'by weight' : 'by piece'} is used above. With the other one: ${t.per_product_up > 0.01 ? `${$(t.per_product_up)} more` : `${$(-t.per_product_down)} less`} per product. ${t.how_to_settle.en}`
          : `- ${tx(t.name, l)}${z ? '：' : ': '}${/^x[A-Z]/.test(t.rate_id) ? (z ? `别的零件的公开价和这个算法有高有低。光这一项，真实报价就可能落在每套 ${$(base + t.per_product_down)} 到 ${$(base + t.per_product_up)} 之间` : `published prices of other parts lie above and below this method. From this alone, a real quotation can lie between ${$(base + t.per_product_down)} and ${$(base + t.per_product_up)} per product`) : `${[trim(t.value, 2), unitText(t.unit, l)].filter(Boolean).join(' ')}${z ? '，' : ', '}${pick(EV[t.evidence], l)}${t.low != null && t.low !== t.high ? (z ? `，可能是 ${trim(t.low)} 到 ${trim(t.high)}` : `, possibly ${trim(t.low)} to ${trim(t.high)}`) : ''}`}${/^x[A-Z]/.test(t.rate_id) ? (z ? '。' : '. ') : t.per_product_up > 0.01 ? (z ? `。每套最多多 ${$(t.per_product_up)}。` : `. Up to ${$(t.per_product_up)} more per product. `) : z ? `。每套最多少 ${$(-t.per_product_down)}。` : `. Up to ${$(-t.per_product_down)} less per product. `}${z ? t.how_to_settle.zh : t.how_to_settle.en}`,
      ),
    );
  if (R.accuracy) o.push('', z ? '**这个算法有多准**' : '**How exact this method is**', '', tx(R.accuracy.text, l));
  if (R.savings?.length)
    o.push(
      '',
      z ? '**可以省的地方**' : '**Possible savings**',
      '',
      ...more(
        R.savings.map(
          (s) =>
            `${tx(s.change, l)}${z ? `：每套省 ${$(s.saved_per_product)}。` : `: ${$(s.saved_per_product)} less per product. `}${tx(s.check, l)}`,
        ),
        3,
        z,
      ).map((x) => '- ' + x),
    );
  if (R.other_quantities?.length)
    o.push(
      '',
      z ? '**别的数量**' : '**Other quantities**',
      '',
      ...R.other_quantities.map(
        (x) =>
          `- ${z ? `${num(x.quantity)} 套` : `${num(x.quantity)} products`}${z ? '：' : ': '}${S.map((s) => {
            const y = both ? x[s] : x,
              who = both ? pick(SELL[s], l) + (z ? '' : ' ') : '';
            if (y.no_price) return z ? `${who}没有价` : `no ${who}price`;
            const [v, , , all] = value(y);
            return z ? `${who}每套 ${$(v)}，整单 ${$(all)}` : `${who}${$(v)} per product, ${$(all)} whole order`;
          }).join(z ? '；' : '; ')}${
            x.also_counts
              ? z
                ? `（含${x.also_counts
                    .map((p) => p.zh)
                    .join('、')
                    .replace(/^(?=[\w$])/, ' ')}，上面的价里没有它）`
                : ` (with ${x.also_counts.map((p) => p.en).join(', ')}, which the price above does not hold)`
              : ''
          }`,
      ),
    );
  o.push(
    ...warn(R, l, 3, new Set(a.check_first || [])),
    ...tail({ ...R, questions: (R.questions || []).filter((q) => q.to === 'buyer' || q.to === 'supplier') }, l),
  );
  o.push(
    '',
    z
      ? `没算进去的：${R.not_included.map((x) => NOTIN[x]?.[1] || x.replace(/ \(no price\)$/, '（没有价格）')).join('、')}。`
      : `Not included: ${R.not_included.join(', ')}.`,
    ...data(R, l),
  );
  return o.join('\n');
}
const UNIT = {
  '%': ['%', '%'],
  'days': ['days', '天'],
  'min': ['min', '分钟'],
  'h': ['h', '小时'],
  'mm': ['mm', 'mm'],
  'CNY/h': ['CNY/h', '元/小时'],
  'CNY/kg': ['CNY/kg', '元/公斤'],
  'CNY/m²': ['CNY/m²', '元/m²'],
  'CNY/m': ['CNY/m', '元/米'],
  'CNY/g': ['CNY/g', '元/克'],
  'CNY': ['CNY', '元'],
  'USD': ['USD', '美元'],
  'USD/kg': ['USD/kg', '美元/公斤'],
  'USD/m²': ['USD/m²', '美元/m²'],
  'USD/m³': ['USD/m³', '美元/m³'],
  'USD/day': ['USD/day', '美元/天'],
  'CNY per piece': ['CNY per piece', '元/件'],
  'working_days_china': ['Chinese working days', '个中国工作日'],
  'working_days_buyer': ['working days of the buyer', '个买家工作日'],
  'working_days_us': ['US working days', '个美国工作日'],
  'calendar_days': ['calendar days', '个自然日'],
  'date': ['date', '日期'],
};
export const unitText = (u, l) => pick(UNIT[u], l) || u || '';
const NOTIN = {
  certification: ['', '认证'],
  inspection: ['', '验货'],
  prototypes: ['', '打样'],
  fixtures: ['', '治具'],
  'cargo insurance': ['', '货运保险'],
  'Chinese VAT': ['', '中国增值税'],
  'import VAT': ['', '进口增值税'],
  'bank fees': ['', '银行费'],
  'battery surcharge': ['', '电池附加费'],
  'courier surcharges for pallets and addresses': ['', '快递的托盘和改地址附加费'],
};

/* ---------- schedule ---------- */
function countPage(R, l) {
  const z = l === 'zh',
    a = R.answer,
    asked = R.inputs_used.count_working_days,
    d = (s) => dateText(s, l),
    c = R.closures.map(
      (x) => `${tx(x.reason, l)}${z ? '（' : ' ('}${d(x.from)}${x.to === x.from ? '' : (z ? ' 到 ' : ' to ') + d(x.to)}${z ? '）' : ')'}`,
    ),
    first =
      asked.days == null
        ? z
          ? `**${d(a.first_day)} 到 ${d(a.last_day)} 有 ${a.days} 个中国工作日。**`
          : `**${d(a.first_day)} to ${d(a.last_day)} holds ${a.days} Chinese working days.**`
        : asked.first_day
          ? z
            ? `**从 ${d(a.first_day)} 起，第 ${a.days} 个工作日是 ${d(a.last_day)}。**`
            : `**Working day ${a.days} from ${d(a.first_day)} is ${d(a.last_day)}.**`
          : z
            ? `**要在 ${d(a.last_day)} 做完 ${a.days} 个工作日，最晚 ${d(a.first_day)} 开始。**`
            : `**To finish ${a.days} working days on ${d(a.last_day)}, the latest start is ${d(a.first_day)}.**`;
  return [
    first + (z ? '首尾两天都算。' : ' The first and the last day are counted.'),
    '',
    z
      ? `扣掉周末${c.length ? '和假期：' + c.join('、') : '，中间没有假期'}。${R.make_up_days.length ? `周末补班算工作日：${R.make_up_days.map(d).join('、')}。` : ''}`
      : `Weekends${c.length ? ' and holidays are left out: ' + c.join('; ') : ' are left out, and no holiday falls in between'}.${R.make_up_days.length ? ` Weekend days that are worked: ${R.make_up_days.map(d).join(z ? '、' : '; ')}.` : ''}`,
    z ? `再下一个工作日是 ${d(a.next_working_day)}。` : `The next working day is ${d(a.next_working_day)}.`,
    ...warn(R, l),
    ...(R.sources.length
      ? ['', (z ? '来源：' : 'Source: ') + R.sources.map((s) => s.url.replace(/\\(.)/g, '$1')).join(z ? '、' : ', ')]
      : []),
  ]
    .join('\n')
    .replace(/日 (?=[起到有做开])/g, '日');
}
export function planPage(R, l) {
  if (!R.steps) return countPage(R, l);
  const z = l === 'zh',
    a = R.answer,
    d = (s) => dateText(s, l),
    q = R.inputs_used,
    o = [],
    T = a.typical,
    M = a.with_margin,
    opt = R.options_that_meet_date_with_margin;
  if (a.condition)
    o.push(
      z ? '**批量还不能开始：要您先决定样品收不收。**' : '**The batch cannot start yet: the prototype waits for your decision.**',
      '',
      tx(a.condition, l),
      '',
    );
  if (a.feasible === null)
    o.push(
      z
        ? `**通常要 ${T.calendar_days} 天，留余量是 ${M.calendar_days} 天。** ${d(q.start_date)}开始，通常 ${d(T.arrival)}到，留余量是 ${d(M.arrival)}到。天数连周末和假期一起算。`
        : `**It usually takes ${T.calendar_days} days, or ${M.calendar_days} days with a reserve.** Starting ${d(q.start_date)}, the goods arrive ${d(T.arrival)}, or ${d(M.arrival)} with the reserve. Weekends and holidays are counted in these days.`,
    );
  else if (a.feasible === true)
    o.push(
      z
        ? `**${d(a.needed_by)}能赶上。** ${d(q.start_date)}开始，通常 ${d(T.arrival)}到；留 ${a.reserve_days} 天余量是 ${d(M.arrival)}到。最晚 ${d(M.latest_start)}要开始（带余量）。`
        : `**${d(a.needed_by)} can be met.** Starting ${d(q.start_date)}, the goods arrive ${d(T.arrival)}, or ${d(M.arrival)} with a reserve of ${a.reserve_days} days. The latest start is ${d(M.latest_start)} with the reserve.`,
    );
  else if (a.feasible === false)
    o.push(
      z
        ? `**按这份计划赶不上 ${d(a.needed_by)}。** ${d(q.start_date)}开始，通常要到 ${d(T.arrival)}，晚 ${T.days_late} 天；留 ${a.reserve_days} 天余量是 ${d(M.arrival)}。要赶上，本该最晚 ${d(T.latest_start)}开始，带余量是 ${d(M.latest_start)}。`
        : `**${d(a.needed_by)} cannot be met with this plan.** Starting ${d(q.start_date)}, the goods arrive ${d(T.arrival)}, ${T.days_late} days late, or ${d(M.arrival)} with a reserve of ${a.reserve_days} days. The start would have been ${d(T.latest_start)} at the latest, or ${d(M.latest_start)} with the reserve.`,
    );
  else
    o.push(
      z
        ? `**${d(a.needed_by)}只有一切顺利才赶得上。** 通常 ${d(T.arrival)}到，但留 ${a.reserve_days} 天余量要到 ${d(M.arrival)}，晚 ${M.days_late} 天。`
        : `**${d(a.needed_by)} is met only if nothing goes wrong.** The goods arrive ${d(T.arrival)}, but ${d(M.arrival)} with a reserve of ${a.reserve_days} days, which is ${M.days_late} days late.`,
    );
  if (a.feasible !== true && a.feasible !== null) {
    if (opt.length)
      o.push(
        '',
        z ? '**这样改能带余量赶上**' : '**Changes that meet the date with the reserve**',
        '',
        ...opt
          .slice(0, 5)
          .map(
            (x) =>
              `- ${tx(x.text, l)}${z ? `：带余量 ${d(x.arrival_with_margin)}到。` : `: arrival ${d(x.arrival_with_margin)} with the reserve. `}${x.risks.length ? (z ? '风险：' : 'Risk: ') + x.risks.map((r) => tx(r, l)).join(z ? '' : ' ') : ''}`,
          ),
      );
    else if (R.closest_option)
      o.push(
        '',
        z
          ? `试了 ${R.combinations_tried} 种改法（最多三项一起改），都不能带余量赶上。最接近的是：${tx(R.closest_option.text, l)}，带余量 ${d(R.closest_option.arrival_with_margin)}到。`
          : `None of ${R.combinations_tried} combinations of up to three changes meets the date with the reserve. The closest: ${tx(R.closest_option.text, l)}, arrival ${d(R.closest_option.arrival_with_margin)} with the reserve.`,
      );
  }
  const C = R.compared_with_first_plan;
  if (C)
    o.push(
      '',
      z
        ? `和最初的计划比：原来通常 ${d(C.first_plan_typical)}到，现在${C.days_moved_typical === 0 ? '不变' : C.days_moved_typical > 0 ? `晚 ${C.days_moved_typical} 天` : `早 ${-C.days_moved_typical} 天`}${C.moved_by && C.moved_by !== 'status_date' ? `，主要因为「${tx(R.steps.find((s) => s.id === C.moved_by).label, l)}」` : ''}。`
        : `Against the first plan, which gave ${d(C.first_plan_typical)}: ${C.days_moved_typical === 0 ? 'no change' : `${Math.abs(C.days_moved_typical)} days ${C.days_moved_typical > 0 ? 'later' : 'earlier'}`}${C.moved_by && C.moved_by !== 'status_date' ? `, mainly because of: ${tx(R.steps.find((s) => s.id === C.moved_by).label, l)}` : ''}.`,
    );
  const told = (s) => ['actual', 'promised'].includes(s.date_used) || s.waits_for,
    all = R.steps.filter((s) => s.typical.critical || told(s)),
    round = (s) => /^(payP|build|sample|test)(\d+)$/.exec(s.id),
    many = new Set(R.steps.map((s) => round(s)?.[2]).filter(Boolean)).size > 1,
    rows = all.filter((s) => !round(s) || round(s)[1] === 'test' || told(s)),
    rest = R.steps.length - all.length,
    called = (s) => {
      const m = round(s);
      return m && m[1] === 'test' && !told(s)
        ? z
          ? `样品${many ? ' ' + m[2] : ''}：付款、制作、快递、测试`
          : `Prototype${many ? ' ' + m[2] : ''}: payment, build, courier, test`
        : tx(s.label, l);
    },
    mark = (s) =>
      s.waits_for
        ? z
          ? '等您决定'
          : 'waits for your decision'
        : `${s.typical.end}${s.date_used === 'actual' ? (z ? '（已完成）' : ' (done)') : s.date_used === 'promised' ? (z ? `（供应商承诺，原估 ${s.estimated_end}）` : ` (promised, first estimate ${s.estimated_end})`) : ''}`;
  o.push(
    '',
    z ? '**决定到货日的步骤**' : '**Steps that set the arrival date**',
    '',
    z ? '| 步骤 | 做完（通常） | 做完（带余量） |' : '| Step | End, typical | End, with reserve |',
    '|---|---|---|',
    ...rows.map((s) => `| ${called(s)} | ${mark(s)} | ${s.with_margin.end || ''} |`),
  );
  if (rest)
    o.push(
      '',
      z
        ? `另外 ${rest} 步有富余，列在 JSON 结果的 steps 里。`
        : `${rest} more ${rest === 1 ? 'step has' : 'steps have'} time to spare and ${rest === 1 ? 'is' : 'are'} listed under steps in the JSON result.`,
    );
  if (R.what_if?.length) {
    const W = R.what_if.filter((w) => w.days_later > 0).slice(0, 4);
    if (W.length)
      o.push(
        '',
        z ? '**这些情况会更晚**' : '**What would make it later**',
        '',
        ...W.map((w) =>
          z
            ? `- ${tx(w.name, l)}：晚 ${w.days_later} 天，通常 ${d(w.arrival_typical)}到。`
            : `- ${tx(w.name, l)}: ${w.days_later} days later, arrival ${d(w.arrival_typical)}.`,
        ),
      );
  }
  const cl = R.closures.filter((c) => c.to_with_margin);
  if (cl.length)
    o.push(
      '',
      cl
        .map((c) =>
          z
            ? `${tx(c.reason, l)}：${c.from} 到 ${c.to}。跨过这段的步骤会显得特别长。`
            : `${tx(c.reason, l)}: ${c.from} to ${c.to}. Steps that cross these days take longer.`,
        )
        .join(' '),
    );
  if (R.accuracy) o.push('', tx(R.accuracy.text, l));
  const bk = R.deadlines?.find((x) => x.id === 'book_freight');
  if (bk && a.feasible === true)
    o.push(
      '',
      z
        ? `最晚 ${d(bk.date)}订舱（发货前 14 天，这 14 天是猜的）。`
        : `Latest day to book the freight: ${d(bk.date)}. The 14 days before shipping are a guess.`,
    );
  o.push(
    ...warn(R, l),
    ...tail({ ...R, questions: R.questions.filter((x) => !x.about) }, l, 4),
    '',
    z
      ? `没算进去的：${R.not_included.map((x) => x.zh).join('、')}。数据读取日期 ${R.data_date}。用到 ${R.evidence.durations_used} 个工期：${R.evidence.guess} 个是猜测，${R.evidence.partly_guess} 个部分是猜测。`
      : `Not included: ${R.not_included.map((x) => x.en).join(', ')}. Data read on ${R.data_date}. Durations used: ${R.evidence.durations_used}. Guesses: ${R.evidence.guess}. Partly guesses: ${R.evidence.partly_guess}.`,
  );
  return o.join('\n');
}

/* ---------- file and list ---------- */
const PROC = {
  sheet_metal: ['sheet metal', '钣金'],
  cnc_milling: ['CNC milling', 'CNC 铣'],
  cnc_turning: ['CNC turning', 'CNC 车'],
  printing_3d: ['3D printing', '3D 打印'],
  laser_cut_plastic_or_wood: ['laser-cut plastic or wood', '激光切塑料或木板'],
  vacuum_casting: ['vacuum casting', '真空复模'],
  injection_molding_soft_tool: ['injection molding', '软模注塑'],
};
export function readPage(R, l) {
  const z = l === 'zh',
    as = { cut: ['cut', '切割'], bend: ['bend', '折弯'], ignored: ['ignored', '忽略'] },
    P = R.parts,
    bad = P.filter((p) => !p.can_be_priced),
    all = P.reduce((s, p) => s + (p.pieces_in_file || 1), 0),
    o = [
      z
        ? `**${R.file} 里有 ${P.length} ${all > P.length ? '种' : '个'}零件${all > P.length ? `，一共 ${all} 件` : ''}${bad.length ? `，其中 ${bad.length} 个算不了价` : '，都能算价'}。**`
        : `**${R.file} holds ${P.length} ${all > P.length ? 'different ' : ''}part${P.length === 1 ? '' : 's'}${all > P.length ? `, ${all} pieces in all` : ''}${bad.length ? `, and ${bad.length} cannot be priced` : ', ready for an estimate'}.**`,
      '',
    ];
  for (const p of P)
    o.push(
      !p.can_be_priced
        ? `- ${p.name}: ${tx(p.detail, l)}`
        : `- ${p.name}${z ? '：' : ': '}${pick(PROC[p.process], l)}${z ? '，' : ', '}${p.flat_size_mm ? (z ? `板厚${p.thickness_known === false ? `没写（折弯后外形先按 ${(R.assumptions || []).find((a) => /thickness_mm$/.test(a.pointer))?.value ?? '?'} mm 算）` : ' ' + p.thickness_mm + ' mm'}，展开 ${p.flat_size_mm.join(' × ')} mm，${p.bends} 道折弯，${p.holes} 个孔${p.volume_cm3 && p.thickness_known !== false ? `，体积 ${p.volume_cm3} cm³` : ''}` : `thickness ${p.thickness_known === false ? `not stated (${(R.assumptions || []).find((a) => /thickness_mm$/.test(a.pointer))?.value ?? '?'} mm assumed for the folded size)` : p.thickness_mm + ' mm'}, flat size ${p.flat_size_mm.join(' × ')} mm, ${p.bends} bend${p.bends === 1 ? '' : 's'}, ${p.holes} hole${p.holes === 1 ? '' : 's'}${p.volume_cm3 && p.thickness_known !== false ? `, volume ${p.volume_cm3} cm³` : ''}`) : z ? `外形 ${p.size_mm.join(' × ')} mm，体积 ${p.volume_cm3} cm³` : `size ${p.size_mm.join(' × ')} mm, volume ${p.volume_cm3} cm³`}`,
    );
  const Y = P[0]?.layers;
  if (Y)
    o.push(
      '',
      z ? '**每个图层怎么读的**' : '**How each layer was read**',
      '',
      ...Y.map(
        (y) =>
          `- ${y.layer}${z ? '：' : ': '}${z ? `${y.lines} 条线，按${as[y.read_as][1]}` : `${y.lines} line${y.lines === 1 ? '' : 's'}, read as ${as[y.read_as][0]}`}${y.from === 'your value' ? (z ? '（您指定的）' : ' (your value)') : ''}`,
      ),
      '',
      z ? '读错的图层用 dxf_layers 改。' : 'Correct a wrong layer with dxf_layers.',
    );
  const K = P.find((p) => p.k_factor)?.k_factor;
  if (K)
    o.push(
      '',
      z
        ? `展开尺寸按 K 系数 ${K.value} 算（${K.from === 'your value' ? '您给的' : '按板厚查表'}）。${K.from === 'your value' ? '' : '每家工厂的 K 系数不同，问到以后可以自己填，再算一次。'}`
        : `The flat size uses the K factor ${K.value} (${K.from}).${K.from === 'your value' ? '' : ' Each factory has its own. Ask for it, state it as bend_k_factor and run this again.'}`,
    );
  o.push(
    ...warn(R, l, 6),
    ...tail(R, l),
    '',
    z ? '图纸上的公差、螺纹、材料和文字说明读不到。' : 'Tolerances, threads, materials and notes on the drawing are not read.',
  );
  return o.join('\n');
}
export function listPage(R, l) {
  const z = l === 'zh',
    a = R.answer,
    v = (r) => (Array.isArray(r.value) ? (z ? '一张表' : 'a table') : trim(r.value, 4));
  return [
    z
      ? `**存了 ${a.stored} 个数：${a.sourced} 个有来源，${a.partly_guess} 个部分是猜测，${a.guess} 个是猜测，${a.constant} 个是固定值。** 下面是 ${a.shown} 个。`
      : `**${a.stored} numbers are stored: ${a.sourced} sourced, ${a.partly_guess} partly guessed, ${a.guess} guessed, ${a.constant} fixed.** ${a.shown} are listed here.`,
    '',
    z ? '| 编号 | 名称 | 数值 | 范围 | 单位 | 依据 |' : '| Id | Name | Value | Range | Unit | Evidence |',
    '|---|---|---|---|---|---|',
    ...R.rows.map(
      (r) =>
        `| ${r.id} | ${tx(r.name, l)} | ${v(r)} | ${r.low == null ? '' : trim(r.low, 4) + ' – ' + trim(r.high, 4)} | ${unitText(r.unit, l)} | ${pick(EV[r.evidence === 'sourced' && r.sources?.length && !r.sources.some((s) => s.url) ? 'own' : r.evidence], l)} |`,
    ),
    ...(R.omitted?.rows
      ? [
          '',
          z
            ? `还有 ${R.omitted.rows} 个没列。用 group 或 ids 分批取。`
            : `${R.omitted.rows} rows are not listed. Ask for them with group or ids.`,
        ]
      : []),
  ].join('\n');
}

const PAGES = { read_part_file: readPage, estimate_cost: costPage, plan_schedule: planPage, list_assumptions: listPage };
// The project record holds Chinese names of the parts; the Chinese page uses them.
const inChinese = (t, names) =>
  Object.entries(names || {})
    .sort((a, b) => b[0].length - a[0].length)
    .reduce(
      (s, [en, zh]) => s.replace(new RegExp(`(?<![A-Za-z])${en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z])`, 'g'), () => zh),
      t,
    );
// Words of other people (names, quotes, notes) stay on one line and cannot look like a heading, a link or a sentence of this tool.
// A path of this computer stands as code, so its backslashes stay single.
const withPaths = (s) =>
  String(s)
    .split(/([A-Za-z]:(?:\\[^\\\n`"]+?)+\.\w{1,6}(?=[\s。，.;]|$))/)
    .map((t, i) => (i % 2 ? '`' + t + '`' : t && (/^\s/.test(t) ? ' ' : '') + plain(t) + (/\s$/.test(t) ? ' ' : '')))
    .join('');
const harmless = (v, k) =>
  k === 'errors'
    ? v
    : typeof v === 'string'
      ? plain(v)
      : Array.isArray(v)
        ? v.map((x) => harmless(x))
        : v && typeof v === 'object'
          ? Object.fromEntries(Object.entries(v).map(([a, b]) => [a, harmless(b, a)]))
          : v;
export const page = (name, R, l, detail) => {
  ALL = (detail || R.inputs_used?.detail) === 'detailed';
  toldAll = false;
  const two = (R.warnings || []).filter((w) => ON_TOP.includes(w.code)).map((w) => tx(harmless(w.detail), l)),
    t =
      (two.length
        ? `**${l === 'zh' ? '先看这里' : 'Read this first'}${l === 'zh' ? '：' : ':'}** ${two.length === 1 ? two[0] : '\n\n' + two.map((x) => '- ' + x).join('\n')}\n\n`
        : '') +
      (R.status === 'error'
        ? errorPage(
            { ...R, errors: R.errors.map((e) => ({ ...e, detail: { en: withPaths(e.detail.en), zh: withPaths(e.detail.zh) } })) },
            l,
          )
        : PAGES[name]
          ? PAGES[name](harmless(R), l)
          : JSON.stringify(R, null, 2)) +
      '\n';
  return explain(spoken(l === 'zh' ? inChinese(t, R.names_zh) : t, l), l)
    .replace(/([。！？])”。/g, '$1”')
    .replace(/([.!?])"\.(?=\s|$)/gm, '$1"');
};
export { tx, pick, TO, $ };
