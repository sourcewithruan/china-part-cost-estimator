// Trade words get half a sentence of explanation where they appear first on a page.
const T = [
  ['EXW', 'collected at the factory door, you pay freight and export', '工厂门口交货，运费和出口手续由您出'],
  ['FCA', 'the supplier clears the export and hands the goods to your carrier', '供应商办好出口，交给您指定的承运人'],
  ['FOB', 'the supplier pays until the goods are on board, you pay from there', '供应商管到装上船，之后由您出'],
  ['CFR', 'the supplier pays the sea freight to the port, not the insurance', '供应商出到港海运费，不含保险'],
  ['CIF', 'the supplier pays sea freight and insurance to the port', '供应商出到港海运费和保险'],
  ['CPT', 'the supplier pays the freight to the named place', '供应商出到指定地点的运费'],
  ['DAP', 'delivered to your door, you pay duty and import tax', '送到您门口，关税和进口税由您出'],
  ['DDP', 'delivered to your door with duty paid by the supplier', '送到您门口，关税由供应商出'],
  ['ISO 2768', 'the usual table of general tolerances', '通用公差表'],
  ['RAL(?: ?\\d{4}| 色号| number)?', 'a numbered set of colors', '按编号选颜色的色卡'],
  ['UN ?38\\.3', 'the transport test for lithium batteries', '锂电池运输测试'],
  ['MJF', 'a powder printing process for nylon', '尼龙粉末打印'],
  ['SLA', 'printing in liquid resin', '光敏树脂打印'],
  ['FDM', 'printing with a plastic wire', '塑料丝打印'],
  ['SLM', 'metal powder printing with a laser', '金属粉末激光打印'],
  ['SLS', 'nylon powder printing with a laser', '尼龙粉末激光打印'],
  ['H32', 'a hardness of aluminum sheet', '铝板的硬度状态'],
  ['MOQ', 'the smallest order a supplier takes', '起订量'],
  ['货代', null, '帮您订运输的公司'],
  ['报关行', null, '帮您向海关申报的公司'],
  ['税则号(?: \\d[\\d.]*)?', null, '海关给货物分的类，决定税率'],
  ['治具', null, '加工或检查时固定零件的工具'],
  ['压铆(?:件|螺母)?', null, '压进薄板的螺母或螺柱'],
  ['装夹(?!次数)', null, '把零件固定到机床上一次'],
  ['开机费?', null, '开工前编程和调机'],
  ['海运拼箱', null, '和别人的货合用一个集装箱'],
  ['复模件?', null, '用硅胶模翻制塑料件'],
  ['抽查', null, '只查其中几件'],
].map(([w, en, zh]) => [new RegExp(`(?<![A-Za-z0-9/])(?:${w})(?![A-Za-z])`), en, zh]);
// Names of functions and fields in plain words, for pages that people read. The JSON keeps the names, and pointers stay as they are.
const SAY = {
  estimate_cost: ['the cost tool', '估价工具'],
  plan_schedule: ['the schedule tool', '排期工具'],
  read_part_file: ['the file reader', '读图纸的工具'],
  list_assumptions: ['the list of numbers', '列出数字的工具'],
  folded_size_mm: ['the size after bending', '折弯后的外形尺寸'],
  weight_kg: ['the weight', '重量'],
  drawing_unit: ['the unit of the drawing', '图纸单位'],
  close_gaps_mm: ['the size of the gaps to close', '允许补上的缺口大小'],
  dxf_layers: ['the list of layers (dxf_layers)', '图层说明（dxf_layers）'],
  bend_k_factor: ['the K factor', 'K 系数'],
  thickness_mm: ['the thickness', '板厚'],
  tapped_holes: ['tapped holes', '攻丝孔数'],
  countersinks: ['countersinks', '沉孔数'],
  tolerance_mm: ['the tolerance', '公差'],
  hole_diameter_mm: ['the hole diameter', '孔径'],
  sheet_price_cny_per_m2: ['the price of the board per square meter', '每平方米的板材价'],
  duty_rate_percent: ['the duty rate', '关税率'],
  rate_overrides: ['your own rates', '您自己的费率'],
  own_rate: ['your own rate', '自己填的税率'],
  ex_works: ['collection at the factory', '工厂自提'],
  air_freight: ['air freight', '空运'],
  sea_lcl: ['a shared container', '海运拼箱'],
  sea_fcl: ['a full container', '整柜'],
  factory_closing: ['the closing days of the factory', '工厂的停工日期'],
  start_date: ['the start date', '开始日期'],
  needed_by: ['the date needed', '需要的日期'],
  status_date: ['the date of the last news', '最新消息的日期'],
  first_day: ['the first day', '第一天'],
  last_day: ['the last day', '最后一天'],
  count_working_days: ['the count of working days', '数工作日'],
  prototype_rounds: ['the number of prototype rounds', '打样轮数'],
  duration_overrides: ['your own durations', '您自己的天数'],
  sheet_metal: ['sheet metal', '钣金件'],
  cnc_parts: ['machined parts', '机加工件'],
  circuit_board: ['a circuit board', '电路板'],
  molded_parts: ['molded parts', '注塑件'],
  approval_tests: ['approval tests', '认证测试'],
  instant_quote_site: ['a website with instant prices', '当场出价的网站'],
};
// A piece of JSON, such as "thickness_mm": 1.5, is there to be copied. It stays as it is.
const COPY = '"\\w+": ?(?:"[^"]*")?',
  KEEP = new RegExp('(`[^`]*`|https?\\S+|' + COPY + ')'),
  CODE = new RegExp('(`[^`]*`|' + COPY + ')'),
  noCode = (s) =>
    s
      .split(CODE)
      .filter((_, i) => i % 2 === 0)
      .join('');
export function spoken(text, l) {
  const i = l === 'zh' ? 1 : 0;
  return text
    .split(KEEP)
    .map((s, k) =>
      k % 2
        ? s
        : s
            .replace(l === 'zh' ? /(?<=[\u4e00-\u9fff]) ([a-z]+(?:_[a-z0-9]+)+)/g : /$^/, (m, w) => (SAY[w] ? w : m))
            .replace(/(?<![\w/.])[a-z]+(?:_[a-z0-9]+)+(?![\w/])/g, (w) => SAY[w]?.[i] ?? w)
            .replace(
              l === 'zh'
                ? new RegExp(
                    `(${Object.values(SAY)
                      .map((x) => x[1])
                      .sort((x, y) => y.length - x.length)
                      .join('|')}) (?=[\\u4e00-\\u9fff])`,
                    'g',
                  )
                : /$^/,
              '$1',
            ),
    )
    .join('');
}
export function explain(text, l) {
  const L = text.split('\n'),
    last = [];
  for (const [re, en, zh] of T) {
    const say = l === 'zh' ? zh : en;
    if (!say) continue;
    let i = L.findIndex((x) => !/^\|/.test(x) && !/^\*\*[^*]*\*\*$/.test(x) && re.test(noCode(x)));
    if (i >= 0) {
      let done = false;
      L[i] = L[i]
        .split(CODE)
        .map((s, k) =>
          done || k % 2
            ? s
            : s.replace(re, (m, ...a) => {
                done = true;
                const before = a.at(-1).slice(0, a.at(-2));
                if (say.length > 3 && before.includes(say.slice(0, l === 'zh' ? 4 : 12))) return m;
                return l === 'zh' ? `${m}（${zh}）` : `${m} (${en})`;
              }),
        )
        .join('');
    } else if (L.some((x) => re.test(noCode(x))))
      last.push(`${L.map((x) => x.match(re)?.[0]).find(Boolean)}${l === 'zh' ? '：' : ': '}${say}`);
  }
  if (last.length)
    L.push(
      ...(L.at(-1) === '' ? [] : ['']),
      (l === 'zh' ? '词语：' : 'Words: ') + last.join(l === 'zh' ? '；' : '; ') + (l === 'zh' ? '。' : '.'),
      '',
    );
  return L.join('\n');
}
