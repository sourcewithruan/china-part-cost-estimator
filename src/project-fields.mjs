// The facts a specification line can hold: name, unit, and what depends on it. Order of a row:
// id: [English, Chinese, area, units]
// area: what a change of this fact reaches. geo shape, mat material, fin finish, coat coat thickness, qty quantity, ship destination and terms, test, pack, elec electronics, date, money, info.
import { N } from './text.mjs';
import { same } from './check.mjs';
import { EU_OTHER } from './cost-rates.mjs';
const MM = ['mm', 'um', 'in'],
  PC = ['pcs', 'products', 'sets', 'units'];
const RAW = {
  purpose: ['Purpose', '用途', 'info', []],
  environment: ['Environment of use', '使用环境', 'mat', []],
  markets: ['Countries of sale', '卖到哪些国家', 'test', []],
  quantity_prototype: ['Number of prototypes', '样品数量', 'date', PC],
  quantity_batch: ['Batch quantity', '批量数量', 'qty', PC],
  quantity_later: ['Later quantity', '以后的数量', 'money', PC],
  scope: ['Scope of supply', '供货范围', 'qty', []],
  overall_size: ['Overall size', '外形尺寸', 'geo', MM],
  delivery_country: ['Delivery country', '送货国家', 'ship', []],
  delivery_city: ['Delivery city', '送货城市', 'ship', []],
  postal_code: ['Postal code', '邮编', 'ship', []],
  trade_term: ['Trade term with place', '贸易术语和地点', 'ship', []],
  freight_mode: ['Freight mode', '运输方式', 'ship', []],
  needed_by: ['Date needed', '需要到货的日期', 'date', []],
  start_date: ['Start date', '开始日期', 'date', []],
  prototype_rounds: ['Prototype rounds', '打样轮数', 'date', ['rounds']],
  budget: ['Budget', '预算', 'money', []],
  budget_includes: ['What the budget includes', '预算包含什么', 'money', []],
  process: ['Process', '工艺', 'geo', []],
  material: ['Material and grade', '材料和牌号', 'mat', []],
  temper: ['Temper', '状态（热处理）', 'mat', []],
  thickness: ['Thickness', '厚度', 'geo', MM],
  thickness_range: ['Allowed measured thickness', '实测厚度允许范围', 'geo', MM],
  bend_angles: ['Bend directions and angles', '折弯方向和角度', 'geo', []],
  finish: ['Surface finish', '表面处理', 'fin', []],
  color: ['Color code', '颜色编号', 'fin', []],
  gloss: ['Gloss', '光泽', 'fin', []],
  coat_thickness: ['Coat thickness', '涂层厚度', 'coat', ['um', 'mm']],
  masked_area: ['Areas without coat', '不做表面处理的位置', 'fin', MM],
  visible_faces: ['Visible faces', '外观面', 'fin', []],
  limits_apply: ['Limits apply before or after coating', '尺寸按喷前还是喷后', 'coat', []],
  general_tolerance: ['General tolerance class', '一般公差等级', 'geo', []],
  critical_dimension: ['Critical dimension', '关键尺寸', 'geo', MM],
  roughness: ['Roughness', '粗糙度', 'geo', ['um']],
  thread: ['Thread', '螺纹', 'geo', MM],
  insert: ['Pressed or molded insert', '压铆件或嵌件', 'geo', []],
  hole: ['Hole', '孔', 'geo', MM],
  weight: ['Weight', '重量', 'geo', ['kg', 'g', 'lb']],
  slot_clearance: ['Slot clearance', '插槽间隙', 'geo', MM],
  print_technology: ['Print technology', '打印技术', 'geo', []],
  texture: ['Texture', '纹理', 'fin', []],
  tool_owner: ['Owner of the mold', '模具归谁', 'money', []],
  tool_file_owner: ['Owner of the mold files', '模具图归谁', 'money', []],
  cavities: ['Cavities', '模穴数', 'geo', ['cavities']],
  screw_type: ['Screw type', '螺丝类型', 'geo', []],
  screw_length: ['Screw length', '螺丝长度', 'geo', MM],
  screw_count: ['Number of screws', '螺丝数量', 'geo', PC],
  cable_total_length: ['Total cable length', '线材总长', 'elec', MM],
  cable_exposed_length: ['Exposed cable length', '露出来的线长', 'elec', MM],
  connector_type: ['Connector', '接插件', 'elec', []],
  contact_side: ['Contact side of the connector', '接触面朝哪边', 'elec', []],
  pin_order: ['Pin order', '针脚顺序', 'elec', []],
  part_number: ['Maker part number', '原厂型号', 'elec', []],
  maker: ['Maker', '品牌或厂家', 'elec', []],
  substitution: ['Substitution rule', '能不能换料', 'elec', []],
  board_files: ['Board files', '电路板文件', 'elec', []],
  parts_list: ['Parts list', '物料清单', 'elec', []],
  placement_file: ['Placement file', '贴片坐标文件', 'elec', []],
  board_thickness: ['Board thickness', '电路板厚度', 'elec', MM],
  firmware: ['Firmware file and version', '固件文件和版本', 'elec', []],
  radio: ['Radio', '无线', 'elec', []],
  battery: ['Battery', '电池', 'elec', []],
  power: ['Power supply', '供电', 'elec', ['V', 'W', 'A']],
  light: ['Light', '灯光', 'elec', ['K', 'lm']],
  assembly_scope: ['Assembly', '组装', 'test', []],
  assembly_method: ['Assembly method of prototype and batch', '样品和批量的装配方法', 'test', []],
  test: ['Test before shipment', '出货前测试', 'test', []],
  fit_test: ['Fit test', '试装', 'test', []],
  packaging_box: ['Box', '纸箱', 'pack', MM],
  inner_protection: ['Inner protection', '内部保护', 'pack', []],
  label: ['Label', '标签', 'pack', []],
  lead_time: ['Lead time', '交期', 'date', ['days', 'working_days', 'weeks']],
  lead_time_starts_on: ['Start of the lead time', '交期从哪天算起', 'date', []],
  payment_steps: ['Payment steps', '付款步骤', 'money', []],
  failure_remedy: ['Remedy for faulty parts', '不合格怎么处理', 'money', []],
  responsible_party: ['Responsible for the finished product', '谁对成品负责', 'money', []],
  set_fit_payer: ['Who pays when parts pass alone but do not fit together', '零件都合格但装不上，谁出钱', 'money', []],
  mating_feature: ['Where the parts meet', '配合的位置', 'geo', []],
  clearance: ['Clearance', '间隙', 'geo', MM],
};
export const FIELDS = Object.fromEntries(Object.entries(RAW).map(([id, r]) => [id, { id, name: N(r[0], r[1]), area: r[2], units: r[3] }]));
export const AKA = {
  grade: 'material',
  color_code: 'color',
  colour: 'color',
  quantity: 'quantity_batch',
  qty: 'quantity_batch',
  hole_spacing: 'critical_dimension',
  size: 'overall_size',
  dimensions: 'overall_size',
  country: 'delivery_country',
  deadline: 'needed_by',
  tolerance: 'general_tolerance',
  term: 'trade_term',
  incoterm: 'trade_term',
  box: 'packaging_box',
  packaging: 'packaging_box',
  voltage: 'power',
  color_temperature: 'light',
  masking: 'masked_area',
  masked_areas: 'masked_area',
};

export const PROCESSES = {
  sheet: ['Sheet metal', '钣金', 'sheet_metal'],
  mill: ['CNC milling', 'CNC 铣', 'cnc_milling'],
  turn: ['CNC turning', 'CNC 车', 'cnc_turning'],
  print: ['3D printing', '3D 打印', 'printing_3d'],
  mold: ['Injection molding', '注塑', 'injection_molding_soft_tool'],
  cast: ['Vacuum casting', '真空复模', 'vacuum_casting'],
  laser_flat: ['Laser-cut flat part', '激光切平板', 'laser_cut_plastic_or_wood'],
  pcba: ['Circuit board', '电路板', null],
  cable: ['Cable', '线束', null],
  fastener: ['Screws and fasteners', '螺丝紧固件', null],
  packaging: ['Packaging', '包装', null],
  other: ['Other', '其他', null],
};
export const PROCESS_WORDS = [
  ['sheet', 'sheet_metal', 'sheetmetal', '钣金'],
  ['mill', 'cnc_milling', 'milling', 'cnc', 'CNC 铣', '铣'],
  ['turn', 'cnc_turning', 'turning', 'lathe', '车'],
  ['print', 'printing_3d', '3d_printing', '3d print', '3D 打印'],
  ['mold', 'injection_molding', 'injection_molding_soft_tool', 'molding', '注塑'],
  ['cast', 'vacuum_casting', 'urethane casting', '真空复模'],
  ['laser_flat', 'laser_cut_plastic_or_wood', 'laser cut acrylic', '激光切平板'],
  ['pcba', 'circuit_board', 'pcb', '电路板'],
  ['cable', 'harness', 'wiring', '线束'],
  ['fastener', 'screw', 'screws', '螺丝'],
  ['packaging', 'box', '包装'],
  ['other'],
];
export const fieldOf = (id) => FIELDS[id] || FIELDS[AKA[id]] || null;
export const areaOf = (id) => fieldOf(id)?.area || 'unknown';
const NAMES = {
  usa: 'US',
  'united states': 'US',
  'united states of america': 'US',
  america: 'US',
  美国: 'US',
  germany: 'DE',
  德国: 'DE',
  netherlands: 'NL',
  'the netherlands': 'NL',
  荷兰: 'NL',
  france: 'FR',
  法国: 'FR',
  uk: 'GB',
  'united kingdom': 'GB',
  'great britain': 'GB',
  england: 'GB',
  英国: 'GB',
  canada: 'CA',
  加拿大: 'CA',
  australia: 'AU',
  澳大利亚: 'AU',
  italy: 'IT',
  spain: 'ES',
  sweden: 'SE',
  austria: 'AT',
  belgium: 'BE',
  denmark: 'DK',
  poland: 'PL',
  ireland: 'IE',
};
export const PLACES = {
  US: '美国',
  DE: '德国',
  FR: '法国',
  NL: '荷兰',
  GB: '英国',
  CA: '加拿大',
  AU: '澳大利亚',
  IT: '意大利',
  ES: '西班牙',
  SE: '瑞典',
  AT: '奥地利',
  BE: '比利时',
  DK: '丹麦',
  PL: '波兰',
  IE: '爱尔兰',
};
// Every country by its English or Chinese name, also those that no function has prices or times for.
let lands = null;
const landMap = () => {
  if (lands) return lands;
  lands = new Map();
  try {
    for (const l of ['en', 'zh']) {
      const D = new Intl.DisplayNames([l], { type: 'region', fallback: 'none' }),
        A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
      for (const a of A)
        for (const b of A) {
          const n = D.of(a + b);
          if (n) lands.set(n.toLowerCase(), a + b);
        }
    }
  } catch {
    /* no names on this computer */
  }
  return lands;
};
// The destinations of plan_schedule, with the names that it reads.
export const PORTS = [
  ['US_EAST', 'US East Coast', 'New York', '美东', '美国东岸'],
  ['US_WEST', 'US West Coast', 'Los Angeles', 'California', '美西', '美国西岸'],
  ['DE', 'Germany', '德国'],
  ['NL', 'Netherlands', 'Holland', '荷兰'],
  ['EU_NORTH', 'EU', 'Europe', 'Northern Europe', 'FR', 'France', 'BE', 'Belgium', '欧洲', '法国', '比利时'],
  ['GB', 'UK', 'United Kingdom', 'England', 'Britain', '英国'],
  ['CA_WEST', 'Vancouver', '温哥华'],
  ['CA_EAST', 'Toronto', 'Montreal', '多伦多', '蒙特利尔'],
  ['AU', 'Australia', '澳大利亚', '澳洲'],
];
export const portOf = (v) => PORTS.find((l) => l.some((n) => same(n) === same(v ?? '')))?.[0] ?? null,
  isPort = (v) => PORTS.some((l) => l[0] === String(v ?? '').trim());
// The countries that each destination stands for.
const LANDS = {
    US_EAST: ['US'],
    US_WEST: ['US'],
    DE: ['DE', 'EU'],
    NL: ['NL', 'EU'],
    EU_NORTH: ['EU', 'FR', 'BE', 'DE', 'NL'],
    GB: ['GB'],
    CA_WEST: ['CA'],
    CA_EAST: ['CA'],
    AU: ['AU'],
  },
  landAt = (p) => (LANDS[p] ? (p === 'EU_NORTH' ? 'EU' : LANDS[p][0]) : null);
// Names that hold the name of another country.
const PART_OF = {
  'new mexico': 'US',
  'new england': 'US',
  'new jersey': 'US',
  'jersey city': 'US',
  'northern ireland': 'GB',
  新墨西哥: 'US',
  新英格兰: 'US',
  马里兰: 'US',
  'south america': null,
  'north america': null,
  'central america': null,
  'latin america': null,
  georgia: null,
};
let finder = null;
const makeFinder = () => {
  if (finder) return finder;
  const land = new Map(landMap());
  for (const [k, v] of Object.entries(NAMES)) land.set(k, v);
  for (const l of PORTS)
    for (const n of l.slice(1)) if (!/^[A-Z]{2}$/.test(n) && !land.has(n.toLowerCase())) land.set(n.toLowerCase(), landAt(l[0]));
  for (const [k, v] of Object.entries(PART_OF)) land.set(k, v);
  const plain = new Map([...land].filter((x) => x[0] !== 'uk').map(([k, v]) => [k.replace(/(?<=\b[a-z])\./g, ''), v])),
    l = [...plain.keys()].sort((x, y) => y.length - x.length),
    safe = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    zh = (x) => /[\u3400-\u9fff]/.test(x);
  return (finder = {
    plain,
    re: new RegExp(
      '(?<!\\p{Script=Latin})(?:' +
        l
          .filter((x) => !zh(x))
          .map(safe)
          .join('|') +
        ')(?!\\p{Script=Latin})|' +
        l.filter(zh).map(safe).join('|'),
      'giu',
    ),
  });
};
// Every country in a delivery country, also in a longer text: "USA, Chicago", "Mexico (via USA)", "美国、德国". ports: the coasts that it names.
// It says only whether the text and a port fit together. No date comes from it.
export const placeOf = (v) => {
  const s = String(v ?? '').trim(),
    port = portOf(s),
    one = isPort(s) ? landAt(s) : (countryCode(s) ?? landMap().get(s.toLowerCase()) ?? landAt(port));
  if (one) return { lands: [one], ports: port ? [port] : [] };
  const { plain, re } = makeFinder(),
    lands = new Set(),
    ports = new Set(),
    rest = s.replace(/(?<=\b[A-Z])\./gi, '').replace(re, (x) => {
      const k = x.toLowerCase();
      if (plain.get(k)) lands.add(plain.get(k));
      if (portOf(k)) ports.add(portOf(k));
      return ' ';
    });
  // Two letters only for these: "San Diego, CA" is not in Canada.
  for (const [w, c] of [
    ['US', 'US'],
    ['UK', 'GB'],
    ['GB', 'GB'],
    ['EU', 'EU'],
  ])
    if (
      new RegExp('(?<!\\p{Script=Latin})' + w + '(?!\\p{Script=Latin})', 'u').test(rest) ||
      new RegExp('(?:^|[,;/()，、；（）])\\s*' + w + '\\s*(?:$|[,;/()，、；（）])|^' + w + '\\s', 'i').test(rest)
    )
      lands.add(c);
  if (lands.size > 1 && [...lands].some((c) => EU_OTHER.includes(c) || ['DE', 'FR', 'NL'].includes(c))) lands.delete('EU');
  return { lands: [...lands], ports: [...ports] };
};
// Countries for which plan_schedule has times.
const TIMED = ['US', 'CA', 'DE', 'NL', 'FR', 'BE', 'EU', 'GB', 'AU'];
// What a delivery country says against a port. two: more than one country. far: a country without times. country: another country. coast: another coast. unknown: no country is found in it. null: the two fit together.
export const against = (v, port) => {
  const { lands: l, ports } = placeOf(v);
  return l.length > 1
    ? 'two'
    : !l.length
      ? 'unknown'
      : !TIMED.includes(l[0])
        ? 'far'
        : !LANDS[port]?.includes(l[0])
          ? 'country'
          : /^(US|CA)_/.test(port) && ports.length && !ports.includes(port)
            ? 'coast'
            : null;
};
export const AGAINST = {
  two: N('It names more than one country.', '里面有不止一个国家。'),
  far: N('No times are stored for it.', '这里没有存它的时间。'),
  unknown: N('No country is recognized in it.', '认不出是哪个国家。'),
};
// A text that is no destination: the ones that it can mean, for the question.
export const portsFor = (v) => {
  const { lands, ports } = placeOf(v);
  return {
    several: lands.length > 1,
    ids: PORTS.map((l) => l[0]).filter((p) =>
      lands.some((c) => (/^(DE|NL)$/.test(c) ? p === c : LANDS[p].includes(c) && !(c === 'EU' && p !== 'EU_NORTH'))),
    ),
    named: ports.length === 1 ? ports[0] : null,
  };
};
export const countryCode = (v) => {
  if (v == null) return null;
  const s = String(v).trim();
  return NAMES[s.toLowerCase()] || (/^[A-Z]{2}$/i.test(s) ? s.toUpperCase() : /^(US|CA)_/.test(s) ? s.slice(0, 2) : null);
};
