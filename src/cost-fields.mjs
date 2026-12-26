// The request of estimate_cost and read_part_file: names with units, the words that are understood, and the inner codes.
import { str, numb, int, bool, date, list, obj, dict, one } from './check.mjs';
import { RATES, MATERIALS, FINISHES } from './cost-rates.mjs';

export const PROCESS = {
  sheet_metal: 'sheet',
  cnc_milling: 'mill',
  cnc_turning: 'turn',
  printing_3d: 'print',
  laser_cut_plastic_or_wood: 'laser',
  vacuum_casting: 'vcast',
  injection_molding_soft_tool: 'mold',
};
export const MATERIAL = {
  STEEL_SPCC: 'SPCC',
  STEEL_SGCC: 'SGCC',
  SS_304: 'S304',
  SS_316L: 'S316',
  AL_5052: 'A5052',
  AL_6061: 'A6061',
  AL_7075: 'A7075',
  STEEL_C45: 'C45',
  BRASS: 'BRASS',
  COPPER_C110: 'COPPER',
  TITANIUM_TC4: 'TC4',
  POM: 'POM',
  ABS: 'ABS',
  PC: 'PC',
  ACRYLIC: 'PMMA',
  MDF: 'MDF',
  RESIN_PU_CAST: 'PU',
  RESIN_SLA: 'SLA',
  NYLON_PA12_MJF: 'MJF',
  STEEL_316L_SLM: 'SLM',
  NYLON_SLS: 'SLS',
  PLA_FDM: 'PLA',
  ABS_FDM: 'ABSP',
  ASA_FDM: 'ASA',
  TPU_FDM: 'TPU',
  NYLON_CF_FDM: 'CFP',
  TITANIUM_TC4_SLM: 'TC4P',
};
// The stated process or material allows no bends, such as a laser-cut board of MDF.
export const staysFlat = (q) =>
  PROCESS[q.process] ? PROCESS[q.process] !== 'sheet' : !!MATERIAL[q.material] && !MATERIALS[MATERIAL[q.material]].p.includes('sheet');
// The usual name of a material, when the part is printed.
export const PRINTED = { ABS: 'ABS_FDM', TITANIUM_TC4: 'TITANIUM_TC4_SLM', SS_316L: 'STEEL_316L_SLM' };
export const SELLER = ['online_platform', 'factory'];
export const FINISH = {
  none: 'none',
  powder_coat: 'powder',
  anodize_clear: 'anod',
  anodize_color: 'anodC',
  zinc_plate: 'zinc',
  brush: 'brush',
  bead_blast: 'blast',
  passivate: 'passiv',
  spray_paint: 'paint',
};
export const HEAT = { none: null, quench_and_temper: 'heatT', carburize: 'heatC', nitride: 'heatN' };
export const BATTERY = { none: null, inside_product: null, packed_with_product: 'dhlBattery', dangerous_goods: 'dhlDanger' };
export const MODE = { courier: 'courier', air_freight: 'air', sea_lcl: 'sea', ex_works: 'none' };
export const CUSTOMS = { parts_by_material: 'parts', finished_electronics: 'elec', own_rate: 'own' };
export const DUTY_KIND = { electronic: 'elec', steel: 'steel', aluminum: 'alum', copper: 'copper', plastic: 'plastic' };
export const back = (map, v) => Object.keys(map).find((k) => map[k] === v) ?? v;

export const COVERS = { freight_only: null, freight_and_clearance: 'clear', freight_clearance_and_duty: 'duty' };
export const COUNTRY_WORDS = [
  ['EU', 'European Union', 'other EU country', '欧盟', '其他欧盟国家'],
  ['US', 'USA', 'United States', 'America', 'U.S.', '美国'],
  ['DE', 'Germany', 'Deutschland', '德国'],
  ['FR', 'France', '法国'],
  ['NL', 'Netherlands', 'Holland', '荷兰'],
  ['GB', 'UK', 'United Kingdom', 'England', 'Britain', 'Great Britain', '英国'],
];
export const F_PROCESS = [
  ['auto'],
  ['sheet_metal', 'sheet', 'sheetmetal', 'laser cutting and bending', '钣金'],
  ['cnc_milling', 'milling', 'cnc', 'mill', 'machining', 'cnc machining', 'CNC 铣', '铣', '数控铣'],
  ['cnc_turning', 'turning', 'lathe', 'cnc lathe', 'CNC 车', '车', '车削'],
  ['printing_3d', '3d printing', '3d print', 'additive', '3D 打印', '3d_printing'],
  [
    'laser_cut_plastic_or_wood',
    'laser cut acrylic',
    'acrylic laser cutting',
    'laser cut plastic',
    'laser cut wood',
    '激光切亚克力',
    '亚克力切割',
  ],
  ['vacuum_casting', 'urethane casting', 'vacuum cast', 'silicone mold casting', '真空复模', '复模'],
  [
    'injection_molding_soft_tool',
    'injection molding',
    'injection moulding',
    'soft tool molding',
    'aluminum tool molding',
    '注塑',
    '软模注塑',
    '铝模注塑',
  ],
];
export const F_MATERIAL = [
  ['STEEL_SPCC', 'SPCC', 'cold rolled steel', 'mild steel', 'CRS', 'carbon steel', 'DC01', 'Q235', '冷轧板', '冷板', '碳钢'],
  ['STEEL_SGCC', 'SGCC', 'galvanized steel', 'galvanised steel', 'GI', '镀锌板'],
  [
    'SS_304',
    '304',
    'SUS304',
    'stainless 304',
    'stainless steel 304',
    '304 stainless',
    '304 stainless steel',
    '1.4301',
    '不锈钢 304',
    '304 不锈钢',
  ],
  [
    'SS_316L',
    '316L',
    '316',
    'SUS316L',
    'stainless 316L',
    'stainless steel 316L',
    '316L stainless steel',
    '1.4404',
    '不锈钢 316L',
    '316L 不锈钢',
  ],
  ['AL_5052', '5052', 'AL5052', 'A5052', '5052-H32', 'aluminum 5052', 'aluminium 5052', '5052 aluminum', '铝 5052', '5052 铝'],
  ['AL_6061', '6061', 'AL6061', 'A6061', '6061-T6', 'aluminum 6061', 'aluminium 6061', '6061 aluminum', '铝 6061', '6061 铝'],
  ['AL_7075', '7075', 'AL7075', 'A7075', '7075-T6', 'aluminum 7075', 'aluminium 7075', '7075 aluminum', '铝 7075', '7075 铝'],
  ['STEEL_C45', 'C45', '45#', '1045', 'S45C', '45 steel', '45 号钢', '45钢'],
  ['BRASS', 'H62', 'H59', 'C360', '黄铜'],
  ['COPPER_C110', 'copper', 'C110', 'T2', 'C11000', '紫铜', '铜 T2'],
  ['TITANIUM_TC4', 'titanium', 'TC4', 'Ti-6Al-4V', 'Ti6Al4V', 'grade 5 titanium', '钛', '钛合金'],
  ['PC', 'polycarbonate', '聚碳酸酯'],
  ['ACRYLIC', 'PMMA', 'plexiglass', 'perspex', '亚克力', '有机玻璃'],
  ['MDF', 'fiberboard', '密度板', '中纤板'],
  ['RESIN_PU_CAST', 'polyurethane', 'PU', 'urethane', '复模树脂', '聚氨酯'],
  ['POM', 'acetal', 'delrin', '聚甲醛', '赛钢'],
  ['ABS'],
  ['RESIN_SLA', 'SLA', 'resin', '光敏树脂', '树脂'],
  ['NYLON_PA12_MJF', 'MJF', 'PA12', 'nylon', 'MJF nylon', '尼龙'],
  ['STEEL_316L_SLM', 'SLM', 'metal 3d print', '金属打印'],
  ['NYLON_SLS', 'SLS', 'SLS nylon', 'PA12 SLS', 'SLS 尼龙'],
  ['PLA_FDM', 'PLA', 'PLA FDM', 'polylactic acid', '聚乳酸'],
  ['ABS_FDM', 'ABS FDM', 'printed ABS', '打印 ABS'],
  ['ASA_FDM', 'ASA', 'ASA FDM'],
  ['TPU_FDM', 'TPU', 'TPU FDM', 'flexible filament', '软胶打印'],
  ['NYLON_CF_FDM', 'PA-CF', 'PA12-CF', 'carbon fiber nylon', 'carbon fibre nylon', '碳纤尼龙'],
  ['TITANIUM_TC4_SLM', 'TC4 SLM', 'titanium SLM', 'printed titanium', '钛合金打印'],
];
export const MATERIAL_TWO = {
  aluminum: ['AL_5052', 'AL_6061', 'AL_7075'],
  aluminium: ['AL_5052', 'AL_6061', 'AL_7075'],
  alu: ['AL_5052', 'AL_6061', 'AL_7075'],
  铝: ['AL_5052', 'AL_6061', 'AL_7075'],
  铝合金: ['AL_5052', 'AL_6061', 'AL_7075'],
  steel: ['STEEL_SPCC', 'STEEL_SGCC', 'STEEL_C45'],
  钢: ['STEEL_SPCC', 'STEEL_SGCC', 'STEEL_C45'],
  'stainless steel': ['SS_304', 'SS_316L'],
  stainless: ['SS_304', 'SS_316L'],
  不锈钢: ['SS_304', 'SS_316L'],
  plastic: [
    'POM',
    'ABS',
    'PC',
    'ACRYLIC',
    'NYLON_PA12_MJF',
    'NYLON_SLS',
    'RESIN_SLA',
    'PLA_FDM',
    'ABS_FDM',
    'ASA_FDM',
    'TPU_FDM',
    'NYLON_CF_FDM',
  ],
  塑料: [
    'POM',
    'ABS',
    'PC',
    'ACRYLIC',
    'NYLON_PA12_MJF',
    'NYLON_SLS',
    'RESIN_SLA',
    'PLA_FDM',
    'ABS_FDM',
    'ASA_FDM',
    'TPU_FDM',
    'NYLON_CF_FDM',
  ],
  wood: ['MDF'],
  木板: ['MDF'],
};
export const F_FINISH = [
  ['none', 'no finish', 'raw', 'as machined', 'mill finish', '无', '不处理'],
  ['powder_coat', 'powder coat', 'powder coating', 'powder', 'powdercoat', '喷粉', '喷塑', '粉末喷涂'],
  [
    'anodize_clear',
    'clear anodize',
    'anodize clear',
    'clear anodizing',
    'natural anodize',
    'type II clear',
    '本色阳极',
    '本色氧化',
    '阳极氧化本色',
  ],
  [
    'anodize_color',
    'black anodize',
    'anodize black',
    'color anodize',
    'colour anodize',
    'black anodizing',
    '黑色阳极',
    '彩色阳极',
    '阳极氧化黑色',
    '黑色阳极氧化',
  ],
  ['zinc_plate', 'zinc plating', 'zinc', 'galvanize', '镀锌', '电镀锌'],
  ['brush', 'brushed', 'brushing', '拉丝'],
  ['bead_blast', 'bead blasting', 'sandblast', 'sandblasting', 'blast', '喷砂'],
  ['passivate', 'passivation', 'passivated', '钝化'],
  ['spray_paint', 'spray painting', 'painted', 'paint', '喷漆', '喷油'],
];
// The names that the page and the result show are understood too.
const shown = (list, map, names) => {
  for (const x of list) {
    const n = names[map[x[0]]]?.n;
    for (const t of [n?.en, n?.zh]) if (t && !list.some((y) => y.includes(t))) x.push(t);
  }
};
shown(F_MATERIAL, MATERIAL, MATERIALS);
shown(F_FINISH, FINISH, FINISHES);
export const FINISH_TWO = {
  anodise: ['anodize_clear', 'anodize_color'],
  anodised: ['anodize_clear', 'anodize_color'],
  anodising: ['anodize_clear', 'anodize_color'],
  spray: ['powder_coat', 'spray_paint'],
  coating: ['powder_coat', 'spray_paint'],
  coated: ['powder_coat', 'spray_paint'],
  喷涂: ['powder_coat', 'spray_paint'],
  anodize: ['anodize_clear', 'anodize_color'],
  anodized: ['anodize_clear', 'anodize_color'],
  anodizing: ['anodize_clear', 'anodize_color'],
  阳极氧化: ['anodize_clear', 'anodize_color'],
  氧化: ['anodize_clear', 'anodize_color'],
};
export const F_MODE = [
  ['courier', 'express', 'DHL', 'FedEx', 'UPS', 'express courier', 'DHL express', 'DHL courier', 'EMS', 'by courier', '快递', '国际快递'],
  ['air_freight', 'air freight', 'air cargo', 'airfreight', '空运'],
  [
    'sea_lcl',
    'sea',
    'by sea',
    'ocean',
    'sea freight',
    'ocean freight',
    'LCL',
    'shared container',
    'ship',
    'boat',
    '海运',
    '海运拼箱',
    '拼箱',
  ],
  ['ex_works', 'EXW', 'pickup', 'collected', 'none', '自提', '工厂自提'],
];
export const MODE_TWO = {
  air: ['courier', 'air_freight'],
  'by air': ['courier', 'air_freight'],
  'air express': ['courier', 'air_freight'],
  航空: ['courier', 'air_freight'],
};
export const MODE_HINT = { plane: 'air_freight', airplane: 'air_freight', flight: 'air_freight', 飞机: 'air_freight' };
// Words with another meaning than the known ones: said plainly, never turned into the nearest one.
const NO_RAIL = {
    en: 'No price for rail or road is stored. plan_schedule knows the time of rail freight.',
    zh: '没有存铁路和公路的价格。plan_schedule 里有铁路的时间。',
  },
  NO_FCL = {
    en: 'No price for a full container is stored. sea_lcl is a shared container. Give a quoted price in quoted_usd with the mode of the quotation.',
    zh: '没有存整柜的价格。sea_lcl 是拼箱。有整柜报价时，用 quoted_usd 填进来。',
  };
export const MODE_SAY = {
  rail: NO_RAIL,
  train: NO_RAIL,
  'rail freight': NO_RAIL,
  truck: NO_RAIL,
  road: NO_RAIL,
  trucking: NO_RAIL,
  铁路: NO_RAIL,
  中欧班列: NO_RAIL,
  卡车: NO_RAIL,
  汽运: NO_RAIL,
  陆运: NO_RAIL,
  FCL: NO_FCL,
  'full container': NO_FCL,
  container: NO_FCL,
  整柜: NO_FCL,
};
const PRINT_WORD = {
    en: 'This is a way of 3D printing. Write process printing_3d and name the material, for example RESIN_SLA, PLA_FDM, NYLON_PA12_MJF or STEEL_316L_SLM.',
    zh: '这是 3D 打印的一种。process 写 printing_3d，再写材料，例如 RESIN_SLA、PLA_FDM、NYLON_PA12_MJF、STEEL_316L_SLM。',
  },
  NO_PRICE = { en: 'No price is stored for this process.', zh: '没有存这种工艺的价格。' };
export const PROCESS_SAY = {
  SLA: PRINT_WORD,
  FDM: PRINT_WORD,
  FFF: PRINT_WORD,
  SLS: PRINT_WORD,
  MJF: PRINT_WORD,
  SLM: PRINT_WORD,
  DMLS: PRINT_WORD,
  casting: NO_PRICE,
  'die casting': NO_PRICE,
  'sand casting': NO_PRICE,
  'investment casting': NO_PRICE,
  压铸: NO_PRICE,
  'silicone molding': NO_PRICE,
  'silicone moulding': NO_PRICE,
  硅胶模压: NO_PRICE,
  stamping: NO_PRICE,
  冲压: NO_PRICE,
  forging: NO_PRICE,
  锻造: NO_PRICE,
  extrusion: NO_PRICE,
  型材挤压: NO_PRICE,
};

const zero = (d, o) => int(d, { min: 0, max: 500, def: 0, quiet: true, ...o });
const F_SELLER = [
  [
    'online_platform',
    'platform',
    'online',
    'online platform',
    'instant quote',
    'JLCCNC',
    'JLC',
    'JLC3DP',
    'JLCPCB',
    'PCBWay',
    'Xometry',
    'RapidDirect',
    'Unionfab',
    '线上平台',
    '平台',
    '嘉立创',
    '即时报价',
  ],
  ['factory', 'workshop', 'job shop', 'local factory', 'supplier', 'manufacturer', '工厂', '加工厂', '供应商'],
];
export const PART = {
  id: str('Short id of the part, repeated in the result.', { max: 60 }),
  name: str('Part name.', { max: 120 }),
  file: str('Path of a STEP (.step, .stp) or DXF file. Leave out when you give the dimensions.', {
    max: 1000,
    aka: ['path', 'file_path', 'drawing', 'cad_file'],
  }),
  body: int(
    'For a file with several bodies or outlines: the number of the one to price, from 1. An outline of a DXF is then one piece. Left out: every body is a part.',
    { min: 1, max: 5000 },
  ),
  drawing_unit: one(
    [['auto'], ['mm', 'millimeter', 'millimetre', '毫米'], ['inch', 'in', 'inches', '英寸']],
    'Only for a DXF that states no unit. An error if the file states another unit. Typed sizes are always in mm.',
    { def: 'auto', quiet: true },
  ),
  bend_k_factor: numb('For a STEP file of a bent part: K factor used for the flat size. Left out: a table by thickness, 0.38 to 0.5.', {
    min: 0.2,
    max: 0.6,
    aka: ['k_factor'],
  }),
  close_gaps_mm: numb('Close gaps in a DXF outline up to this size.', { min: 0, max: 5, def: 0, quiet: true, unit: 'mm' }),
  dxf_layers: dict(
    one(
      [
        ['cut', '切割'],
        ['bend', 'bend line', '折弯线'],
        ['ignore', 'skip', '忽略'],
      ],
      'What the lines of this layer are.',
    ),
    'For a DXF: what a layer holds, by its name in the file, for example {"FOLD": "bend"}. Left out: read from the name.',
  ),
  process: one(F_PROCESS, 'How the part is made. auto reads it from the shape.', {
    def: 'auto',
    quiet: true,
    aka: ['kind', 'method', 'manufacturing_process'],
    hint: { laser: 'sheet_metal' },
    two: { 'laser cutting': ['sheet_metal', 'laser_cut_plastic_or_wood'], 激光切割: ['sheet_metal', 'laser_cut_plastic_or_wood'] },
    say: PROCESS_SAY,
  }),
  material: one(F_MATERIAL, 'Material.', { two: MATERIAL_TWO }),
  finish: one(F_FINISH, 'Surface finish.', { def: 'none', two: FINISH_TWO, aka: ['surface', 'surface_finish', 'coating'] }),
  pre_finish: one(
    F_FINISH.filter((x) => ['bead_blast', 'brush'].includes(x[0])),
    'A finish done before the main one. Example: pre_finish bead_blast, finish anodize_clear.',
    { aka: ['first_finish', 'finish_before'] },
  ),
  quantity_per_product: int(
    'Pieces of this part in one product. With body it is the exact number. Without body, equal bodies in one file count as well.',
    { min: 1, max: 1000, def: 1, aka: ['per_product', 'pieces_per_product', 'per_set', 'qty_per_product'] },
  ),
  length_mm: numb('Length. For sheet metal: flat length before bending.', {
    min: 0.1,
    max: 5000,
    unit: 'mm',
    aka: ['x_mm', 'flat_length_mm'],
  }),
  width_mm: numb('Width. For sheet metal: flat width before bending.', { min: 0.1, max: 5000, unit: 'mm', aka: ['y_mm', 'flat_width_mm'] }),
  height_mm: numb('Height of a milled or printed part.', { min: 0.1, max: 5000, unit: 'mm', aka: ['z_mm'] }),
  thickness_mm: numb('Sheet thickness.', { min: 0.3, max: 25, unit: 'mm', aka: ['t_mm', 'sheet_thickness_mm'] }),
  diameter_mm: numb('Outside diameter of a turned part.', { min: 0.1, max: 1000, unit: 'mm', aka: ['outside_diameter_mm', 'od_mm'] }),
  volume_percent: numb(
    'Volume of the finished part as a share of its bounding block or bar. Sheet metal and boards: the metal that remains of the flat rectangle after notches and openings.',
    { min: 1, max: 100, unit: '%', aka: ['fill_percent'] },
  ),
  cut_length_mm: numb('Sheet metal and boards given by dimensions: length of all cuts, when notches or openings are not in holes.', {
    min: 1,
    max: 1e6,
    unit: 'mm',
  }),
  holes: int('Number of holes, for a part given by dimensions.', { min: 0, max: 500, aka: ['hole_count'] }),
  hole_diameter_mm: numb('Diameter of these holes.', { min: 0.1, max: 1000, unit: 'mm' }),
  sides_machined: int('Clampings of a milled part.', { min: 1, max: 6, aka: ['setups', 'clampings'] }),
  bends: int('Number of bends. For a file: leave out to use the file.', { min: 0, max: 60, aka: ['bend_count'] }),
  folded_size_mm: list(
    numb('Side', { min: 0.3, max: 5000, unit: 'mm' }),
    'Outside size after bending, three sides. It sets the freight weight.',
    { min: 3, max: 3 },
  ),
  tapped_holes: zero('Tapped holes.', { aka: ['threads', 'threaded_holes', 'taps'] }),
  countersinks: int('Countersinks. Left out: the number in the STEP file, or 0.', { min: 0, max: 500, nul: true }),
  pressed_hardware: zero('Pressed nuts and studs, with hardware.', { aka: ['pem', 'pressed_nuts', 'inserts'] }),
  weld_length_mm: numb('Total weld length.', { min: 0, max: 20000, def: 0, quiet: true, unit: 'mm' }),
  tolerance_mm: one(
    [
      ['standard', 'normal', 'general', 'ISO 2768', 'ISO 2768-m', '0.1', '±0.1', '一般'],
      ['0.05', '±0.05', '+/-0.05'],
      ['0.02', '±0.02', '+/-0.02'],
      ['0.01', '±0.01', '+/-0.01'],
      ['0.005', '±0.005', '+/-0.005'],
    ],
    'Tightest tolerance on the drawing, as ± mm. standard is ±0.1 or wider.',
    { def: 'standard', aka: ['tolerance'] },
  ),
  spot_welds: zero('Spot welds.'),
  heat_treatment: one(
    [
      ['none', '无'],
      ['quench_and_temper', 'temper', 'QT', '调质'],
      ['carburize', 'case harden', '渗碳'],
      ['nitride', '氮化'],
    ],
    'Heat treatment of carbon steel.',
    { def: 'none', quiet: true },
  ),
  laser_marking: bool('A laser-marked logo or text.', { def: false, quiet: true }),
  silk_screen_colors: int('Silk-screen print: number of colors.', { min: 0, max: 8, def: 0, quiet: true }),
  measurement_report: bool('A measurement report for this part design.', { def: false, quiet: true }),
  wire_cut_mm2: numb('Cut face area made by slow-wire EDM.', { min: 0, max: 1e6, def: 0, quiet: true, unit: 'mm²' }),
  side_actions: int('Injection molding: side actions of the tool, for undercuts.', { min: 0, max: 12, aka: ['sliders', 'side_cores'] }),
  sheet_price_cny_per_m2: numb('Laser-cut plastic or wood: price of the board.', { min: 0, max: 1e5, unit: 'CNY/m²' }),
  tight_tolerance: bool('Old name. false is the same as leaving it out. For true give tolerance_mm instead.'),
};
export const ITEM = {
  id: str('Short id, repeated in the result.', { max: 60 }),
  name: str('Name of the item.', { req: true, min: 1, max: 120 }),
  kind: one(
    [
      ['bought', 'buy', 'purchased', '外购'],
      ['circuit_board', 'pcb', 'pcba', 'board', '电路板'],
      ['cable', 'harness', 'wiring', '线束', '线材'],
      ['packaging', 'box', 'carton', '包装', '彩盒'],
      ['assembly', 'assembly labor', '组装'],
      ['other', '其他'],
    ],
    'What it is.',
    { def: 'bought' },
  ),
  unit_price_usd: numb(
    'Your price for one piece. Leave out or null when there is no price: it is then listed as unknown, never counted as 0.',
    { nul: true, min: 0, max: 1e6, unit: 'USD', aka: ['price_usd', 'unit_price', 'price'] },
  ),
  one_time_usd: numb('One-time cost, for example a stencil or tool.', {
    nul: true,
    min: 0,
    max: 1e6,
    unit: 'USD',
    aka: ['setup_usd', 'tooling_usd'],
  }),
  quantity_per_product: int('Pieces in one product.', {
    min: 1,
    max: 1000,
    def: 1,
    quiet: true,
    aka: ['per_product', 'pieces_per_product', 'per_set'],
  }),
  weight_kg: numb('Weight of one piece.', { min: 0, max: 500, unit: 'kg' }),
  minutes_per_product: numb('For kind assembly: working minutes for one product. Priced at the assembly rate.', {
    nul: true,
    min: 0,
    max: 5000,
    unit: 'min',
  }),
  customs_material: one(
    [
      ['electronic', 'electronics', '电子'],
      ['steel', '钢'],
      ['aluminum', 'aluminium', '铝'],
      ['copper', 'brass', '铜'],
      ['plastic', '塑料'],
    ],
    'Which duty rate it follows when parts are declared by material.',
    {},
  ),
};
export const COST_REQUEST = obj(
  {
    schema: str('cost-request/1', { quiet: true, max: 40 }),
    name: str('Product name.', { max: 120, aka: ['product_name', 'product'] }),
    parts: list(
      obj(PART, 'One custom part, from a file or from dimensions.'),
      'Custom parts; length_mm and width_mm of sheet metal are the flat size before bending.',
      { max: 60, def: [], quiet: true },
    ),
    bought_items: list(
      obj(ITEM, 'Something bought, or work outside the custom parts.'),
      'Bought items, circuit boards, cables, packaging, assembly.',
      { max: 60, def: [], quiet: true, aka: ['items', 'bought', 'other_items'] },
    ),
    seller: one(
      F_SELLER,
      'Who makes the custom parts; left out: both prices. online_platform: pooled orders with an instant price (JLCCNC, JLC3DP, PCBWay). factory: a shop that sets up for this order, also a print service that quotes each order.',
      { aka: ['seller_type', 'supplier_type'] },
    ),
    quantities: list(int('Products', { min: 1, max: 1000 }), 'Numbers of products to price, 1 to 1000. The first one is the main answer.', {
      req: true,
      min: 1,
      max: 6,
      wrap: true,
      aka: ['quantity', 'qty', 'products'],
    }),
    destination: obj(
      {
        country: str('Two-letter code. Duty rates are stored for the US, the EU and GB. Other countries need customs.duty_rate_percent.', {
          req: true,
          max: 60,
        }),
      },
      'Where the goods go; duty rates are stored for the US, the EU and GB.',
      { req: true, short: 'country', aka: ['country', 'delivery_country', 'ship_to'] },
    ),
    freight: obj(
      {
        mode: one(F_MODE, 'courier, air_freight, sea_lcl (shared container) or ex_works (collected at the factory).', {
          req: true,
          two: MODE_TWO,
          hint: MODE_HINT,
          say: MODE_SAY,
          aka: ['freight_mode', 'method'],
        }),
        quoted_usd: numb('Freight price quoted to you for the whole order. State quote_includes with it.', {
          nul: true,
          min: 0,
          max: 1e6,
          unit: 'USD',
        }),
        quoted_on: date('Date of that quote.', { nul: true }),
        quote_includes: one(
          [
            ['freight_only', 'freight', '只含运费'],
            ['freight_and_clearance', 'clearance included', '含清关'],
            ['freight_clearance_and_duty', 'DDP', 'duty paid', '含税', '双清包税'],
          ],
          'What the quoted price covers. Left out: customs clearance and duty are added, with a warning.',
        ),
        quoted_for_quantity: int(
          'Number of products that quote is for. Left out: the first quantity. Other quantities get calculated freight.',
          { nul: true, min: 1, max: 100000 },
        ),
        remote_area: bool('Courier delivery to a remote area.', { def: false, quiet: true }),
        lithium_battery: one(
          [
            ['none', 'no', '没有'],
            ['inside_product', 'built in', '装在产品里'],
            ['packed_with_product', 'in the box', '和产品同包装'],
            ['dangerous_goods', 'dangerous goods', '危险品'],
          ],
          'Lithium battery in the goods.',
          { def: 'none', quiet: true },
        ),
      },
      'How the goods travel.',
      { req: true, short: 'mode', aka: ['freight_mode', 'shipping', 'shipping_mode'] },
    ),
    customs: obj(
      {
        class: one(
          [
            ['parts_by_material', 'parts', 'by material'],
            ['finished_electronics', 'finished electronic product', 'electronics'],
            ['own_rate', 'own', 'broker rate'],
          ],
          'How the goods are declared.',
          { def: 'parts_by_material' },
        ),
        duty_rate_percent: numb('Total duty rate from a customs broker.', {
          nul: true,
          min: 0,
          max: 400,
          unit: '%',
          aka: ['duty_percent', 'duty_rate'],
        }),
      },
      'Customs.',
      { fill: true },
    ),
    chinese_vat: one(
      [
        ['export_without_vat', 'export', 'without VAT', '出口', '不含税'],
        ['domestic_with_vat', 'domestic', 'with VAT', '国内', '含税'],
      ],
      'Chinese price without VAT (export) or with 13% VAT (domestic). Ask which one a Chinese quotation is before comparing.',
      { def: 'export_without_vat' },
    ),
    first_order: obj(
      {
        prototype_products: int('Products made as prototypes in one round.', { min: 1, max: 100 }),
        prototype_rounds: int('Prototype rounds.', { min: 0, max: 5 }),
        prototypes_usd: numb('Your price for all prototypes.', { nul: true, min: 0, max: 1e6, unit: 'USD' }),
        prototype_freight_usd: numb('Your price for prototype freight and duty.', { nul: true, min: 0, max: 1e6, unit: 'USD' }),
        fixtures_usd: numb('Fixtures.', { nul: true, min: 0, max: 1e6, unit: 'USD' }),
        molds_usd: numb('Molds that are not priced as a part.', { nul: true, min: 0, max: 1e6, unit: 'USD' }),
        inspection_days: numb('Inspector days before shipment.', { nul: true, min: 0, max: 60, unit: 'days' }),
        inspection_usd: numb('Your price for the inspection.', { nul: true, min: 0, max: 1e6, unit: 'USD' }),
        certification_usd: numb('Certification and laboratory tests.', { nul: true, min: 0, max: 1e6, unit: 'USD' }),
        cargo_insurance: bool('false: no cargo insurance.'),
        bank_fee_usd: numb('Bank fees.', { nul: true, min: 0, max: 1e6, unit: 'USD' }),
      },
      'One-time costs of a first order. What is left out is listed as unknown, never counted as 0.',
      { fill: true },
    ),
    rate_overrides: dict(
      numb('Your value', { min: 0, max: 1e6 }),
      'Your own values by rate id, from list_assumptions. They have no range.',
      { keys: Object.keys(RATES), def: {}, quiet: true, aka: ['rates'] },
    ),
    detail: one(
      [
        ['concise', 'short'],
        ['detailed', 'full', 'long'],
      ],
      'concise: about 4000 characters. detailed: up to 20000.',
      { def: 'concise', quiet: true },
    ),
  },
  'Cost of small batches of custom parts made in China: factory price and delivered cost.',
);
export const READ_REQUEST = obj(
  {
    schema: str('read-request/1', { quiet: true, max: 40 }),
    file: { ...PART.file, d: 'Path of a STEP (.step, .stp) or DXF file.', req: true, min: 1 },
    drawing_unit: PART.drawing_unit,
    close_gaps_mm: PART.close_gaps_mm,
    dxf_layers: PART.dxf_layers,
    bend_k_factor: PART.bend_k_factor,
    detail: COST_REQUEST.fields.detail,
  },
  'One STEP or DXF file to measure.',
);
