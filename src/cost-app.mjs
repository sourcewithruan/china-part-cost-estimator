import {
  h,
  $,
  L,
  Lo,
  lang,
  onRender,
  redraw,
  frame,
  panels,
  setTab,
  paged,
  setPage,
  fitRows,
  fitFor,
  stack,
  narrow,
  field,
  guessed,
  numField,
  textField,
  pick,
  check,
  seg,
  act,
  link,
  num,
  usd,
  trim,
  today,
  store,
  download,
  csv,
  copy,
  toast,
  names,
  pickFile,
  parseLen,
} from './common.mjs';
import {
  RATES,
  GROUPS,
  SOURCES,
  READ,
  MATERIALS,
  PROCESSES,
  FORM_PROCESSES,
  FINISHES,
  finishOK,
  DESTS,
  MODES,
  CLASSES,
} from './cost-rates.mjs';
import { partCost, orderCost, withRange } from './cost-model.mjs';
import { valueOf, entry, CONSTS } from './cost-consts.mjs';
import { accuracy, noPlatform, noPlatformText } from './cost-extra.mjs';
import { ship, partBox } from './cost-ship.mjs';
import { gaps, request, untranslated, compareQuote, cheaperMode } from './cost-text.mjs';
import {
  fromDXF,
  buildDXF,
  fromSolids,
  fromForm,
  setProcess,
  linesAsBends,
  reform,
  checks,
  errorText,
  LIMITS,
  ReadError,
} from './cost-parts.mjs';
import { connect, refresh, markExample, addFile, fileOf, env, copyForAI, saveProject, pickProject } from './web-tools.mjs';
import { costRequest, costToProject, costFromRecord, costState, typedPart, applyPart, pageTwins, oddNames } from './page-state.mjs';
import { COVERS, MODE, back as wordOf, staysFlat } from './cost-fields.mjs';
import { NO_WAY, lineOf, known } from './project.mjs';
import { INCH } from './geo-flat.mjs';
import { flatSVG, solidView } from './view.mjs';
import { analyseSTEP } from './kernel.mjs';
import { EXAMPLES } from './examples.mjs';

const st = {
  cur: 0,
  name: '',
  parts: [],
  items: [],
  qty: [10, 50, 100],
  pickQ: 1,
  dest: 'US',
  mode: 'courier',
  cls: 'parts',
  seller: null,
  ownRate: null,
  freightOwn: null,
  freightFor: null,
  freightScope: null,
  freightCovers: null,
  more: {},
  vatCN: false,
  remote: false,
  battery: null,
  waiting: [],
  sel: null,
  view: 'flat',
  form: null,
  quote: null,
  quoteScope: 'factory',
  busy: null,
  errors: [],
  rateTab: 'sheet',
  reqLang: lang,
  by: 'cost',
};
const over = store.get('ruan-cost-rates') || {};
for (const k of Object.keys(over)) if (!RATES[k] || !Number.isFinite(over[k])) delete over[k];
const rate = (id) => (id in over ? over[id] : valueOf(id));
const bounds = (id) => {
  const R = RATES[id];
  if (id in over) return [over[id], over[id]];
  return [R[3], R[5]];
}; // a rate you set yourself has no range
const ids = Object.keys(RATES),
  fx = () => rate('fx');
const sel = () => st.parts.find((p) => p.id === st.sel) || st.parts[0];
// Without a choice the factory price is shown large and the platform price beside it.
const seller = () => st.seller || 'factory',
  otherSeller = () => (seller() === 'factory' ? 'online_platform' : 'factory'),
  SELLERS = { online_platform: ['Online platform', '线上平台'], factory: ['Factory', '工厂'] };
const closes = (c) => c.level === 'stop' || c.level === 'unpriced',
  good = () => {
    const P = st.parts
      .map((p) => {
        p.seller = seller();
        return p;
      })
      .filter((p) => p.ok && !checks(p).some(closes));
    if (seller() !== 'online_platform') return P;
    const off = noPlatform(P, st.qty[st.pickQ]).map((o) => o.p);
    return P.filter((p) => !off.includes(p));
  };
// A freight quotation holds for the quantity it was given for.
const quoteAt = (s, n) => ({ ...s, freightOwn: s.freightOwn != null && (s.freightFor ?? st.qty[st.pickQ]) === n ? s.freightOwn : null });
// Without a destination there is no freight and no duty: the page shows the factory price only.
const noShip = () => st.mode === 'none' || !st.dest;
const priced = () => ({
  ...st,
  ...(st.dest ? {} : { dest: 'US', mode: 'none' }),
  seller: seller(),
  parts: good(),
  items: st.items
    .filter((i) => i.unit > 0 || i.once > 0 || (i.kind === 'assembly' && i.minutes > 0))
    .map((i) => ({ ...i, unit: i.unit || 0, once: i.once || 0, minutes: i.kind === 'assembly' && !i.unit ? (i.minutes ?? null) : null })),
});

let memo = null;
const grade = (k) => ids.filter((id) => entry(id).evidence === k).length;
// The numbers built into the formulas: not on this page, and many of them are guesses.
const FIXED = Object.keys(CONSTS),
  FIXED_GUESS = FIXED.filter((id) => entry(id).evidence === 'guess').length;
const BASIS = () =>
  L(
    `An estimate from ${ids.length} rates: ${grade('sourced')} from public sources, ${grade('partly_guess')} partly guessed, ${grade('guess')} guessed. Not counted here: ${FIXED.length} fixed numbers in the formulas, ${FIXED_GUESS} of them guesses. It is not a quotation.`,
    `用 ${ids.length} 项费率估算：${grade('sourced')} 项有公开来源，${grade('partly_guess')} 项部分是猜测，${grade('guess')} 项是猜测。算法里另有 ${FIXED.length} 个固定的数没有算进来，其中 ${FIXED_GUESS} 个是猜的。不是报价。`,
  );
// Order values that nobody chose: not changed on this page and not stated in the opened project.
const ORDER = {
  q: ['quantities', L2('quantities', '数量')],
  dest: ['destination', L2('destination', '目的地')],
  mode: ['freight', L2('freight', '运输')],
};
const unset = () => Object.keys(ORDER).filter((k) => !touched.has(k) && !stated.has(k) && (k !== 'dest' || st.dest));
const order = (k, label, ...v) =>
  unset().includes(k)
    ? guessed(
        label,
        record && k === 'q' && known(lineOf(record, 'quantity_batch'))
          ? L('please set it here', '请在这里填')
          : record
            ? narrow()
              ? L('not in the project', '项目里没写')
              : L('not in the project, please set it here', '项目里没写，请在这里填')
            : L('default value', '默认值'),
        k,
        () => touched.add(k),
        ...v,
      )
    : field(label, ...v);
const twinLines = () => {
  const l = pageTwins(record, ask());
  return [
    ...l.slice(0, 2).map((w) => h('div', { class: 'msg' }, Lo(w.detail))),
    l.length > 2
      ? h(
          'div',
          { class: 'msg' },
          L(`${l.length - 2} more facts have two values in the project.`, `项目里还有 ${l.length - 2} 项写了两个数。`),
        )
      : null,
  ].filter(Boolean);
};
const rfq = (l) => request({ ...st, undecided: unset().map((k) => ORDER[k][1]) }, l);
const LEFT_OUT = () => L('Inspection, prototypes, fixtures, insurance and Chinese VAT', '检验、打样、治具、保险和中国增值税');
function assumed() {
  const P = good(),
    c = [
      [P.filter((p) => p.asks.material).length, L('material', '材料')],
      [P.filter((p) => p.process === 'sheet' && p.asks.t).length, L('thickness', '板厚')],
      [P.filter((p) => p.geo.kind === 'flat' && partBox(p).how === 'assumed').length, L('size after bending', '折弯后外形')],
      [P.filter((p) => p.src.guessed).length, L('drawing unit', '图纸单位')],
    ].filter((x) => x[0]);
  const u = unset().map((k) => Lo(ORDER[k][1]));
  return c.length || u.length
    ? L(
        `Assumed, not given: ${[...u, ...c.map((x) => `${x[1]} of ${x[0]} ${x[0] === 1 ? 'part' : 'parts'}`)].join(', ')}. `,
        `这些是默认值，不是您给的：${[...u, ...c.map((x) => `${x[0]} 个零件的${x[1]}`)].join('，')}。`,
      )
    : '';
}
function results() {
  const key = JSON.stringify([
    st.qty,
    st.seller,
    st.vatCN,
    st.dest,
    st.mode,
    st.cls,
    st.ownRate,
    st.freightOwn,
    st.freightFor,
    st.freightCovers,
    st.freightOwn != null || st.seller === 'online_platform' ? st.pickQ : 0,
    st.more,
    over,
    st.items,
    st.parts.map((p) => [
      p.id,
      p.ok,
      p.process,
      p.material,
      p.t,
      p.finish,
      p.pre,
      p.taps,
      p.sinks,
      p.pems,
      p.weld,
      p.tol,
      p.bends,
      p.folded,
      p.per,
      p.geo?.sheet?.cut,
      p.geo?.volume,
      p.spots,
      p.heat,
      p.mark,
      p.silk,
      p.cmm,
      p.wire,
      p.sideActions,
      p.sheetPrice,
    ]),
  ]);
  if (memo?.key === key) return memo.v;
  const s = priced(),
    used = ids.filter((id) => id !== 'kf'),
    v = st.qty.map((q) => withRange((r) => orderCost(quoteAt(s, q), q, r, ship), rate, used, bounds));
  const f = st.qty.map((q) => withRange((r) => orderCost(s, q, r, null), rate, used, bounds));
  memo = {
    key,
    v: v.map((x, i) => ({ ...x, factory: f[i] })),
    other: s.parts.length
      ? st.qty.map((q) => {
          const off = otherSeller() === 'online_platform' ? noPlatform(s.parts, q)[0] : null;
          return off
            ? { none: noPlatformText(off) }
            : withRange((r) => orderCost({ ...quoteAt(s, q), seller: otherSeller() }, q, r, ship), rate, used, bounds);
        })
      : null,
    weak: st.qty.map((q) => accuracy(s, [seller()], q).reference_only.length > 0),
  };
  return memo.v;
}

/* ---------- files ---------- */
async function addFiles(files) {
  st.errors = [];
  st.form = null;
  for (const f of files) {
    const ext = (f.name.match(/\.([^.]+)$/) || [])[1]?.toLowerCase();
    st.busy = f.name;
    redraw();
    await new Promise((r) => setTimeout(r, 30));
    try {
      if (!['dxf', 'step', 'stp'].includes(ext)) throw new ReadError('ext');
      if (f.size > 60e6) throw new ReadError('big');
      const name = addFile(f.name, new Uint8Array(await f.arrayBuffer())),
        wanted = st.waiting.filter((x) => x.file.split(/[\\/]/).pop() === f.name);
      let list = [];
      if (wanted.length) {
        for (const r of wanted) list.push(await filePart(r, name));
        st.waiting = st.waiting.filter((x) => !wanted.includes(x));
      } else list = await partsOf(name);
      st.parts.push(...list);
      st.sel = list[0].id;
      st.view = list[0].geo.mesh ? 'solid' : 'flat';
    } catch (e) {
      if (!(e instanceof ReadError)) console.error(e);
      st.errors.push({ name: f.name, text: Lo(errorText(e, f.name)) });
    }
  }
  st.busy = null;
  setPage('parts', 99);
  if (st.errors.length && narrow()) setTab('s0', 0);
  redraw();
}
// All parts of one file that the page holds. opt: unit, gaps and layers as in a request.
async function partsOf(name, opt = {}) {
  const b = fileOf(name),
    l = /\.dxf$/i.test(name)
      ? fromDXF(name, decode(b), {
          scale: opt.drawing_unit === 'mm' ? 1 : opt.drawing_unit === 'inch' ? INCH : 0,
          closeGaps: opt.close_gaps_mm || 0,
          bends: opt.bends ?? null,
          flat: staysFlat(opt),
          layers: Object.fromEntries(Object.entries(opt.dxf_layers || {}).map(([k, v]) => [k, v === 'ignore' ? 'skip' : v])),
        })
      : fromSolids(name, await env.analyseSTEP(b, 'kf' in over ? over.kf : valueOf('kfT')));
  for (const p of l) p.src.key = name;
  return l;
}
async function filePart(r, name) {
  const l = await partsOf(name, r),
    p = l[(r.body || 1) - 1] || l[0];
  if (r.body && p.src.type === 'dxf' && (l.length > 1 || r.body <= (p.inFile || 1))) {
    p.picked = true;
    p.per = 1;
  }
  if (p.ok) applyPart(p, r);
  else p.rid = r.id;
  return p;
}
function decode(b) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(b);
  } catch {
    return new TextDecoder('gb18030').decode(b);
  }
}
function example() {
  addFiles(EXAMPLES.map((e) => new File([e.text], e.name))).then(() => {
    const by = (n) => st.parts.find((p) => p.name.startsWith(n));
    st.name = L2('Sensor enclosure', '传感器外壳');
    const a = by('enclosure-base'),
      b = by('front-panel'),
      c = by('mounting-block'),
      d = by('spacer');
    if (a) Object.assign(a, { material: 'A5052', finish: 'powder', taps: 4, asks: {} });
    if (b) Object.assign(b, { material: 'A5052', t: 2, finish: 'anodC', asks: {} });
    if (c) Object.assign(c, { material: 'A6061', finish: 'anod', asks: {} });
    if (d) Object.assign(d, { material: 'A6061', per: 4, asks: {} });
    st.items = [
      {
        id: 'i1',
        name: L2('Circuit board, assembled', '电路板，已贴片'),
        kind: 'circuit_board',
        unit: 14,
        once: 60,
        per: 1,
        kg: 0.05,
        duty: 'elec',
      },
    ];
    st.sel = a?.id;
    redraw();
    markExample();
  });
}
addEventListener('dragover', (e) => {
  e.preventDefault();
  $('.drop')?.classList.add('over');
});
addEventListener('dragleave', (e) => {
  if (!e.relatedTarget) $('.drop')?.classList.remove('over');
});
addEventListener('drop', (e) => {
  e.preventDefault();
  if (e.dataTransfer?.files.length) {
    st.cur = 0;
    addFiles([...e.dataTransfer.files]);
  }
});
addEventListener('beforeunload', (e) => {
  if (st.parts.some((p) => p.src.type !== 'typed') && !window.__quiet) e.preventDefault();
});

/* ---------- step 1 ---------- */
const choose = () => pickFile('.dxf,.step,.stp', true, addFiles);
const newForm = () => {
  st.form = {
    u: st.unit || 'mm',
    bad: {},
    kind: 'sheet',
    name: '',
    w: 100,
    h: 60,
    t: 2,
    z: 20,
    d: 20,
    l: 50,
    holes: 4,
    th: 0,
    bends: 0,
    fill: 60,
    setups: 2,
    dd: 5,
  };
  if (narrow()) setTab('s0', 1);
  redraw();
};
const size = (p) => {
  const s = p.geo?.size;
  if (!s) return '';
  const flat = p.geo.kind === 'flat',
    a = (flat ? s.slice(0, 2) : s).filter((x) => x > 0).map((x) => trim(x, 1));
  if (flat) a.push(trim(p.t, 2));
  return a.join(' × ');
};
const mark = (p) => {
  const c = checks(p);
  return c.some(closes)
    ? L('No price', '不报价')
    : c.some((x) => x.level === 'warn')
      ? L(`${c.filter((x) => x.level === 'warn').length} to check`, `${c.filter((x) => x.level === 'warn').length} 处要核对`)
      : '';
};

function partTable(per, cols) {
  const pg = paged('parts', st.parts, per);
  return [
    h(
      'table',
      null,
      h(
        'thead',
        null,
        h(
          'tr',
          null,
          h('th', null, L('Part', '零件')),
          cols.map((c) => h('th', { class: c.r ? 'r' : null }, c.h)),
        ),
      ),
      h(
        'tbody',
        null,
        pg.rows.map((p) =>
          h(
            'tr',
            {
              class: 'pick' + (p === sel() ? ' on' : ''),
              onclick: (e) => {
                if (e.target.closest('input,select')) return;
                st.sel = p.id;
                st.view = p.geo?.mesh ? st.view : 'flat';
                if (narrow() && !e.target.closest('button.x')) setTab('s' + st.cur, 1);
                redraw();
              },
            },
            h('td', null, h('button', { type: 'button', 'data-k': 'sel' + p.id, style: 'overflow-wrap:anywhere' }, p.name)),
            cols.map((c) => h('td', { class: c.r ? 'r' : null }, c.f(p))),
          ),
        ),
      ),
    ),
    pg.bar,
  ];
}
function step1() {
  const p = sel(),
    tall = innerHeight > 760;
  const errs = [
    ...st.errors,
    ...[...new Set(st.waiting.map((x) => x.file.split(/[\\/]/).pop()))].map((name) => ({
      name,
      text: L('Named in the project. Add this file to price the part.', '项目里写了这个文件，加进来才能估价。'),
    })),
  ]
    .slice(0, 3)
    .map((e) => h('div', { class: 'msg' }, h('span', { class: 'b' }, e.name), ' ', e.text));
  if (st.busy) errs.unshift(h('div', { class: 'msg', role: 'status' }, L(`Reading ${st.busy}`, `正在读取 ${st.busy}`)));
  const two = twinLines(),
    left = st.parts.length
      ? [
          ...two,
          h('h2', null, L('Parts', '零件')),
          ...partTable(fitRows(150 + (errs.length + two.length) * 52, tall ? 35 : 32), [
            { h: L('Size, mm', '尺寸 mm'), f: size },
            {
              h: L('Read as', '识别为'),
              f: (p) =>
                h(
                  'span',
                  null,
                  Lo(PROCESSES[p.process]) || '',
                  mark(p) ? h('span', { class: 'grey' }, (p.process ? ', ' : '') + mark(p)) : '',
                ),
            },
            {
              h: '',
              r: true,
              f: (p) =>
                h(
                  'button',
                  {
                    type: 'button',
                    class: 't x grey',
                    'data-k': 'rm' + p.id,
                    'aria-label': L('Remove ', '删除 ') + p.name,
                    onclick: (e) => {
                      e.stopPropagation();
                      st.parts = st.parts.filter((q) => q !== p);
                      redraw();
                    },
                  },
                  L('Remove', '删除'),
                ),
            },
          ]),
          h(
            'div',
            { class: 'acts', style: 'margin:14px 0 10px' },
            act('add', L('Add files', '添加文件'), choose),
            act('typ', L('Type dimensions', '手填尺寸'), newForm),
            act('opp', L('Open a project', '打开项目'), pickProject),
          ),
          ...errs,
        ]
      : [
          ...two,
          h(
            'div',
            { class: 'drop', style: 'flex:1;max-height:340px' },
            h('h2', { style: 'margin:0' }, L('DXF or STEP files', 'DXF 或 STEP 文件')),
            h(
              'p',
              { class: 'grey' },
              L(
                'Drop files here, several at once. Files are read on this computer and are not uploaded.',
                '把文件拖到这里，可以一次放多个。文件只在这台电脑上读取，不上传。',
              ),
            ),
            h('button', { type: 'button', class: 'btn ink', 'data-k': 'choose', onclick: choose }, L('Choose files', '选择文件')),
            h(
              'div',
              { class: 'acts' },
              act('typ', L('Type dimensions', '手填尺寸'), newForm),
              act('ex', L('Load an example', '看一个例子'), example),
              act('opp', L('Open a project', '打开项目'), pickProject),
            ),
          ),
          h('div', { style: 'height:10px' }),
          ...errs,
        ];
  const right = st.form
    ? formPanel()
    : p
      ? partPanel(p)
      : [
          h('h2', null, L('Included in the estimate', '估算包含什么')),
          h(
            'div',
            { class: 'dl' },
            [
              [L('Processes', '工艺'), L('Sheet metal, CNC milling, CNC turning, 3D printing', '钣金、CNC 铣、CNC 车、3D 打印')],
              [L('Bought items', '外购件'), L('Circuit boards, cables, packaging at your price', '电路板、线材、包装，填您的价格')],
              [L('Quantities', '数量'), L('Three side by side', '三个数量并排')],
              [L('Delivered cost', '到岸成本'), L('Freight, duty, customs clearance', '运费、关税、清关')],
              [L('Result', '结果'), L('A range, and a request text for factories', '价格区间，加发给工厂的询价文字')],
              [L('Not included', '不包含'), LEFT_OUT()],
            ].flatMap((r) => [h('div', null, r[0]), h('div', null, r[1])]),
          ),
          h('p', { class: 'small', style: 'margin-top:14px' }, BASIS()),
        ];
  return panels('c2', 's0', [
    { tab: L('Files', '文件'), body: left },
    { tab: st.form ? L('Dimensions', '尺寸') : p ? L('Drawing', '图形') : L('Contents', '内容'), body: right },
  ]);
}
function formPanel() {
  const f = st.form,
    inch = f.u === 'in',
    meta = {},
    n = (k, label, o = {}) => {
      const len = o.u == null;
      meta['f' + k] = [label, o.min ?? 0.1, o.max ?? 5000, len];
      return field(
        label,
        numField(
          'f' + k,
          f[k],
          (v) => {
            f[k] = v;
          },
          {
            min: 0.1,
            max: 5000,
            d: 2,
            label,
            keep: f.bad,
            ...(len ? { parse: (s) => parseLen(s, inch), show: (v) => trim(inch ? v / INCH : v, inch ? 3 : 2) } : {}),
            ...o,
          },
        ),
        o.u ?? f.u,
      );
    };
  const rows = {
    sheet: () => [
      n('w', L('Flat length', '展开长')),
      n('h', L('Flat width', '展开宽')),
      n('t', L('Thickness', '板厚'), { min: 0.3, max: 20 }),
      n('holes', L('Holes', '孔数'), { min: 0, max: 500, int: true, u: '' }),
      n('dd', L('Hole diameter', '孔径'), { max: 1000 }),
      n('bends', L('Bends', '折弯数'), { min: 0, max: 40, int: true, u: '' }),
    ],
    mill: () => [
      n('w', L('Length', '长')),
      n('h', L('Width', '宽')),
      n('z', L('Height', '高')),
      n('fill', L('Part volume, share of the block', '零件占毛坯的体积'), { min: 1, max: 100, u: '%' }),
      n('holes', L('Holes', '孔数'), { min: 0, max: 500, int: true, u: '' }),
      n('setups', L('Sides machined', '加工几个面'), { min: 1, max: 6, int: true, u: '' }),
    ],
    turn: () => [
      n('d', L('Outside diameter', '外径'), { max: 1000 }),
      n('l', L('Length', '长')),
      n('fill', L('Part volume, share of the bar', '零件占棒料的体积'), { min: 1, max: 100, u: '%' }),
      n('th', L('Holes', '孔数'), { min: 0, max: 500, int: true, u: '' }),
    ],
    print: () => [
      n('w', L('Length', '长')),
      n('h', L('Width', '宽')),
      n('z', L('Height', '高')),
      n('fill', L('Part volume, share of the outer box', '零件占外框的体积'), { min: 1, max: 100, u: '%' }),
    ],
  }[f.kind]();
  const wrong = () => {
    const k = Object.keys(f.bad).find((k) => meta[k]);
    if (k) {
      const [lb, lo, hi, len] = meta[k],
        sh = (v) => num(len && inch ? v / INCH : v, len && inch && v < 100 ? 3 : v < 1 ? 1 : 0);
      return L(
        `${lb}: enter a number from ${sh(lo)} to ${sh(hi)}${len ? ' ' + f.u : ''}.`,
        `${lb}：请填 ${sh(lo)} 到 ${sh(hi)}${len ? ' ' + f.u : ''} 之间的数字。`,
      );
    }
    if (f.kind === 'sheet' && f.holes > 0) {
      const c = Math.ceil(Math.sqrt((f.holes * f.w) / f.h)) || 1;
      if (f.dd > Math.min(f.w / c, f.h / Math.ceil(f.holes / c))) return L('The holes do not fit on this part.', '这些孔在零件上放不下。');
    }
    return null;
  };
  const w = wrong();
  return [
    h(
      'div',
      { style: 'display:flex;justify-content:space-between;gap:16px;align-items:baseline' },
      h('h2', null, L('Dimensions', '尺寸')),
      seg(
        'fu',
        f.u,
        [
          ['mm', 'mm'],
          ['in', L('Inch', '英寸')],
        ],
        (v) => {
          f.u = st.unit = v;
        },
        L('Unit', '单位'),
      ),
    ),
    seg(
      'fk',
      f.kind,
      Object.entries(PROCESSES)
        .filter(([k]) => FORM_PROCESSES.includes(k))
        .map(([k, v]) => [k, Lo(v)]),
      (v) => {
        f.kind = v;
      },
      L('Process', '工艺'),
    ),
    h('div', { style: 'height:8px' }),
    ...stack(
      'form' + f.kind,
      [
        field(
          L('Part name', '零件名'),
          textField(
            'fn',
            f.name,
            (v) => {
              f.name = v;
            },
            { style: 'width:190px', 'aria-label': L('Part name', '零件名') },
          ),
        ),
        ...rows,
      ],
      w ? 180 : 140,
      41,
      'r',
    ),
    w ? h('div', { class: 'msg', role: 'alert', style: 'margin-top:12px' }, w) : null,
    h(
      'div',
      { class: 'acts', style: 'margin-top:18px' },
      h(
        'button',
        {
          type: 'button',
          class: 'btn ink',
          'data-k': 'fok',
          onclick: () => {
            if (wrong()) {
              redraw();
              return;
            }
            const p = fromForm({ ...f, d: f.kind === 'turn' ? f.d : f.dd, holes: f.kind === 'turn' ? f.th : f.holes });
            if (p.auto) Object.defineProperty(p, 'name', { get: () => Lo(p.auto), enumerable: true });
            st.parts.push(p);
            st.sel = p.id;
            st.view = 'flat';
            st.form = null;
            setPage('parts', 99);
            redraw();
          },
        },
        L('Add the part', '加入这个零件'),
      ),
      act('fno', L('Cancel', '取消'), () => {
        st.form = null;
        redraw();
      }),
    ),
  ];
}
function rebuild(p, change) {
  const old = st.parts.filter((q) => q.src === p.src),
    at = st.parts.indexOf(old[0]);
  const src = Object.assign({}, p.src, change);
  try {
    const list = buildDXF(src, old);
    st.parts = st.parts.filter((q) => !old.includes(q));
    st.parts.splice(at, 0, ...list);
    st.sel = list[0].id;
  } catch (e) {
    toast(Lo(errorText(e, src.name)));
  }
  redraw();
}
// A stated number of bends settles the lines that run across the part, as in a request.
function setBends(p, v) {
  if (p.src.type === 'dxf' && st.parts.filter((q) => q.src === p.src).length === 1) {
    rebuild(p, { bends: v });
    p = sel();
  }
  if (!p?.geo?.sheet) return;
  p.bends = v === p.geo.sheet.bends.length ? null : v;
  p.bendsSaid = true;
  if (p.src.type === 'dxf' && !p.issues.some((x) => x.code === 'several')) linesAsBends(p);
}
function partPanel(p) {
  const g = p.geo,
    s = g.sheet,
    sheet = p.process === 'sheet' && s,
    has3 = !!g.mesh,
    views = [];
  if (has3) views.push(['solid', L('Solid', '立体')]);
  if (s || !has3) views.push(['flat', has3 ? L('Flat pattern', '展开图') : L('Drawing', '图形')]);
  if (p.src.type === 'dxf' && p.src.doc.layers.length > 1) views.push(['layers', L('Layers', '图层')]);
  if (!views.some((v) => v[0] === st.view)) st.view = views[0][0];
  const list = checks(p),
    pg = paged('chk' + p.id, list, innerHeight > 860 ? 3 : 2);
  const kg = p.ok && p.material ? partCost(p, 1, rate)?.weight : 0,
    weight = [L('Weight', '重量'), kg >= 1 ? num(kg, 2) + ' kg' : num(kg * 1000, kg < 0.01 ? 1 : 0) + ' g'];
  const facts = sheet
    ? [
        [L('Flat size', '展开尺寸'), `${trim(s.blank[0], 1)} × ${trim(s.blank[1], 1)} mm`],
        [L('Cut length', '切割长度'), num(s.cut) + ' mm'],
        [L('Holes and cutouts', '孔和开口'), s.pierces - 1],
        [
          L('Bends', '折弯'),
          s.bends.length
            ? s.bends.length + (s.bends.length < 5 ? ` (${s.bends.map((b) => Math.round(b.angle) + '°').join(', ')})` : '')
            : 0,
        ],
        weight,
      ]
    : g.solid || g.round || g.volume
      ? [
          [L('Size', '尺寸'), size(p) + ' mm'],
          [L('Volume', '体积'), num(g.volume / 1000, 1) + ' cm³'],
          weight,
          ...(p.process === 'print'
            ? []
            : [
                [
                  L('Material cut away', '切除量'),
                  num(Math.max(0, (g.solid?.stockVol || g.size[0] * g.size[1] * g.size[2]) - g.volume) / 1000, 1) + ' cm³',
                ],
                [L('Holes', '孔'), g.solid ? g.solid.holes.length : ''],
              ]),
        ].filter((r) => r[1] !== '')
      : [];
  const view =
    st.view === 'solid' ? solidView(g.mesh, p.name) : st.view === 'layers' ? layers(p) : flatSVG(s ? s : null, { gaps: g.gaps || [] });
  return [
    h(
      'div',
      { style: 'display:flex;justify-content:space-between;gap:16px;align-items:baseline' },
      h('h2', { style: 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, p.name),
      views.length > 1
        ? seg(
            'vw',
            st.view,
            views,
            (v) => {
              st.view = v;
            },
            L('View', '视图'),
          )
        : null,
    ),
    h('div', { style: 'flex:1 1 0;min-height:90px;max-height:430px;overflow:hidden' }, view),
    st.view === 'solid' || st.view === 'layers' ? null : null,
    h(
      'div',
      { class: 'dl', style: innerWidth > 1300 || narrow() ? null : null },
      facts.flatMap((r) => [h('div', null, r[0]), h('div', null, r[1])]),
    ),
    h(
      'div',
      { style: 'margin-top:12px' },
      pg.rows.map((c) =>
        h(
          'div',
          { class: 'msg' },
          Lo(c.text),
          c.ref ? [' ', link(LIMITS[c.ref].u, LIMITS[c.ref].n)] : null,
          c.fix === 'close'
            ? [' ', act('close', L(`Close gaps up to ${c.mm} mm`, `补上 ${c.mm} mm 以内的缺口`), () => rebuild(p, { closeGaps: c.mm }))]
            : c.fix === 'unit'
              ? [
                  ' ',
                  act('unit', c.to === 'mm' ? L('It is in millimeters', '应为毫米') : L('It is in inches', '应为英寸'), () =>
                    rebuild(p, { scale: c.to === 'mm' ? 1 : INCH, guessed: false }),
                  ),
                  ' ',
                  act('unitok', L('Correct', '没错'), () => rebuild(p, { guessed: false })),
                ]
              : c.fix === 'several'
                ? [' ', act('several', L('All are parts', '都是零件'), () => rebuild(p, { several: true }))]
                : null,
        ),
      ),
      pg.bar,
    ),
  ];
}
function layers(p) {
  const pg = paged('lay' + p.id, p.src.doc.layers, 6),
    role = (l) => (Object.hasOwn(p.src.layers, l.name) ? p.src.layers[l.name] : p.src.read?.get(l.name) || l.role);
  return h(
    'div',
    null,
    h(
      'table',
      null,
      h(
        'thead',
        null,
        h(
          'tr',
          null,
          h('th', null, L('Layer in the file', '文件里的图层')),
          h('th', { class: 'r' }, L('Lines', '线条')),
          h('th', null, L('Read as', '识别为')),
        ),
      ),
      h(
        'tbody',
        null,
        pg.rows.map((l) =>
          h(
            'tr',
            null,
            h('td', null, l.name),
            h('td', { class: 'r' }, l.count),
            h(
              'td',
              null,
              pick(
                'ly' + l.name,
                role(l),
                [
                  ['cut', L('Cut', '切割')],
                  ['bend', L('Bend line', '折弯线')],
                  ['skip', L('Ignored', '忽略')],
                ],
                (v) => rebuild(p, { layers: { ...p.src.layers, [l.name]: v } }),
                { 'aria-label': l.name },
              ),
            ),
          ),
        ),
      ),
    ),
    pg.bar,
  );
}

/* ---------- step 2 ---------- */
const matOpts = (proc) =>
  Object.entries(MATERIALS)
    .filter(([, m]) => m.p.includes(proc))
    .map(([k, m]) => [k, Lo(m.n)]);
const finOpts = (p) =>
  Object.keys(FINISHES)
    .filter((f) => finishOK(f, p.process, p.material))
    .map((f) => [f, Lo(FINISHES[f].n)]);
const procOpts = (p) =>
  Object.entries(PROCESSES)
    .filter(([k]) => FORM_PROCESSES.includes(k) || k === p.process)
    .filter(([k]) =>
      k === p.process
        ? true
        : k === 'turn' && !p.geo.round && p.process !== 'turn' && p.src.first?.kind !== 'turn'
          ? false
          : p.geo.volume
            ? k !== 'sheet' || p.geo.sheet || p.geo.notSheet?.sheet
            : k === 'sheet',
    )
    .map(([k, v]) => [k, Lo(v)]);
function step2() {
  const p = sel();
  if (!p) return empty();
  const all = p.ok,
    tall = innerHeight > 760;
  const lost = (was, why) => {
    if (was !== 'none' && p.finish === 'none')
      toast(
        L(
          `${Lo(FINISHES[was].n)} does not suit ${why}. The finish is now None.`,
          `${why}不能做${Lo(FINISHES[was].n)}，表面处理已改成“无”。`,
        ),
        7000,
      );
  };
  const setM = (v) => {
    const was = p.finish;
    setTimeout(() => lost(was, Lo(MATERIALS[v].n)));
    p.material = v;
    p.asks.material = false;
    if (!finishOK(p.finish, p.process, v)) p.finish = 'none';
  };
  const left = [
    h('h2', null, L('Specification', '规格')),
    ...partTable(fitRows(90, tall ? 35 : 32), [
      { h: L('Process', '工艺'), f: (q) => Lo(PROCESSES[q.process]) || mark(q) },
      {
        h: L('Material', '材料'),
        f: (q) => (q.material ? h('span', { class: q.asks.material ? 'grey' : null }, Lo(MATERIALS[q.material].n)) : ''),
      },
      { h: L('Finish', '表面'), f: (q) => Lo(FINISHES[q.finish].n) },
      { h: L('Per product', '每套'), r: true, f: (q) => q.per },
    ]),
    h(
      'p',
      { class: 'tiny', style: 'padding-top:8px' },
      st.parts.some((q) => q.asks.material)
        ? L('Materials in grey are assumed. Choose the part to set them.', '灰色的材料是默认值，点零件可以改。')
        : '',
    ),
  ];
  const right = [h('h2', { style: 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, p.name)];
  if (!all)
    right.push(
      h(
        'p',
        { class: 'lead' },
        L('This part has no closed outline yet. Correct it in step 1.', '这个零件的轮廓还没闭合，请回第 1 步处理。'),
      ),
    );
  else
    right.push(
      ...stack(
        'spec' + p.id,
        [
          field(
            L('Process', '工艺'),
            pick(
              'proc',
              p.process,
              procOpts(p),
              (v) => {
                const was = p.finish;
                if (p.src.form && p.geo.volume) reform(p, v);
                else setProcess(p, v);
                lost(was, Lo(PROCESSES[v]));
              },
              { 'aria-label': L('Process', '工艺') },
            ),
          ),
          field(L('Material', '材料'), pick('mat', p.material, matOpts(p.process), setM, { 'aria-label': L('Material', '材料') })),
          p.process === 'sheet'
            ? field(
                [
                  L('Thickness', '板厚'),
                  p.asks.t ? h('span', { class: 'tiny' }, L(' assumed, not in the file', ' 默认值，文件里没有')) : '',
                ],
                p.geo.volume
                  ? h('span', null, trim(p.t, 2))
                  : numField(
                      't',
                      p.t,
                      (v) => {
                        p.t = v;
                        p.asks.t = false;
                      },
                      { min: 0.3, max: 25, d: 2, label: L('Thickness', '板厚') },
                    ),
                'mm',
              )
            : null,
          field(
            L('Finish', '表面处理'),
            pick(
              'fin',
              p.finish,
              finOpts(p),
              (v) => {
                p.finish = v;
              },
              { 'aria-label': L('Finish', '表面处理') },
            ),
          ),
          field(
            L('Quantity in one product', '每套产品用几件'),
            numField(
              'per',
              p.per,
              (v) => {
                p.per = v;
              },
              { min: 1, max: 1000, int: true, label: L('Quantity in one product', '每套产品用几件') },
            ),
          ),
          p.process === 'sheet'
            ? field(
                [
                  L('Bends', '折弯数'),
                  p.bends == null && p.src.type !== 'typed' ? h('span', { class: 'tiny' }, L(' from the file', ' 来自文件')) : '',
                ],
                numField('bends', p.bends ?? p.geo.sheet.bends.length, (v) => setBends(p, v), {
                  min: 0,
                  max: 60,
                  int: true,
                  label: L('Bends', '折弯数'),
                }),
              )
            : null,
          p.process === 'sheet' && p.geo.kind === 'flat' && (p.bends ?? p.geo.sheet.bends.length)
            ? field(
                [
                  L('Size after bending', '折弯后外形'),
                  h(
                    'span',
                    { class: 'tiny' },
                    { lines: L(' from the bend lines', ' 按折弯线算'), assumed: L(' assumed', ' 默认值') }[partBox(p).how] || '',
                  ),
                ],
                [0, 1, 2].map((i) =>
                  numField(
                    'fold' + i,
                    partBox(p).size[i],
                    (v) => {
                      const b = partBox(p).size.slice();
                      b[i] = v;
                      p.folded = b;
                    },
                    { min: 0.3, max: 5000, d: 0, w: 46, label: L('Size after bending ', '折弯后外形 ') + (i + 1) },
                  ),
                ),
                'mm',
              )
            : null,
          p.process !== 'print'
            ? field(
                L('Tapped holes', '攻丝孔'),
                numField(
                  'taps',
                  p.taps,
                  (v) => {
                    p.taps = v;
                  },
                  { min: 0, max: 500, int: true, label: L('Tapped holes', '攻丝孔') },
                ),
              )
            : null,
          p.process === 'sheet'
            ? [
                field(
                  L('Countersinks', '沉孔'),
                  numField(
                    'sinks',
                    p.sinks,
                    (v) => {
                      p.sinks = v;
                    },
                    { min: 0, max: 500, int: true, label: L('Countersinks', '沉孔') },
                  ),
                ),
                field(
                  L('Pressed nuts and studs', '压铆螺母和螺柱'),
                  numField(
                    'pems',
                    p.pems,
                    (v) => {
                      p.pems = v;
                    },
                    { min: 0, max: 500, int: true, label: L('Pressed nuts and studs', '压铆螺母和螺柱') },
                  ),
                ),
                field(
                  L('Weld length', '焊缝长度'),
                  numField(
                    'weld',
                    p.weld,
                    (v) => {
                      p.weld = v;
                    },
                    { min: 0, max: 20000, label: L('Weld length', '焊缝长度') },
                  ),
                  'mm',
                ),
              ]
            : null,
          p.process === 'mill' || p.process === 'turn'
            ? field(
                L('Tightest tolerance', '最严公差'),
                pick(
                  'tol',
                  p.tol || 'standard',
                  [['standard', L('±0.1 mm or wider', '±0.1 mm 或更宽')], ...['0.05', '0.02', '0.01', '0.005'].map((v) => [v, `±${v} mm`])],
                  (v) => {
                    p.tol = v;
                  },
                  { 'aria-label': L('Tightest tolerance', '最严公差') },
                ),
              )
            : null,
        ],
        40,
        41,
        'r',
      ),
    );
  return panels('c2', 's1', [
    { tab: L('Parts', '零件'), body: left },
    { tab: L('Details', '细节'), body: right },
  ]);
}
// Parts are there and none has a price: the reason stands here, not "no parts yet".
const noPrice = () => {
  const why = st.parts.map((p) => [p, checks(p).find(closes)]).filter((x) => x[1]);
  return h(
    'div',
    { class: 'panel' },
    h('h2', null, L('No price', '没有价')),
    ...why.slice(0, 5).map(([p, c]) => h('p', { class: 'lead', style: 'max-width:620px' }, `${p.name}${L(': ', '：')}${Lo(c.text)}`)),
    why.length > 5
      ? h('p', { class: 'small' }, L(`${why.length - 5} more parts have no price.`, `另有 ${why.length - 5} 个零件没有价。`))
      : null,
    h(
      'div',
      { class: 'acts', style: 'margin-top:16px' },
      act('go1', L('Go to step 1', '去第 1 步'), () => go(0)),
    ),
  );
};
const empty = () =>
  st.parts.some((p) => checks(p).some(closes))
    ? noPrice()
    : h(
        'div',
        { class: 'panel' },
        h('h2', null, L('No parts yet', '还没有零件')),
        h(
          'p',
          { class: 'lead', style: 'max-width:520px' },
          L('Add a file or type the dimensions in step 1, or load an example.', '先在第 1 步添加文件或手填尺寸，也可以看一个例子。'),
        ),
        h(
          'div',
          { class: 'acts', style: 'margin-top:16px' },
          act('go1', L('Go to step 1', '去第 1 步'), () => go(0)),
          act('ex', L('Load an example', '看一个例子'), example),
        ),
      );

/* ---------- step 3 ---------- */
function step3() {
  const items = paged('items', st.items, Math.min(4, fitRows(narrow() ? 130 : 270, narrow() ? 150 : 120, 'r'))),
    dutyO = [
      ['elec', L('Electronic', '电子')],
      ['steel', L('Steel', '钢')],
      ['alum', L('Aluminum', '铝')],
      ['plastic', L('Plastic', '塑料')],
    ];
  const add = (en, zh, kg, duty, kind = 'other') => {
    st.items.push({ id: 'i' + Date.now(), kind, name: L2(en, zh), unit: null, once: null, per: 1, kg, duty });
    setPage('items', 99);
    redraw();
  };
  const left = [
    ...twinLines(),
    h('h2', null, L('Order', '订单')),
    field(
      L('Product name', '产品名'),
      textField(
        'pn',
        Lo(st.name),
        (v) => {
          st.name = named(st.name, v);
        },
        { style: 'width:200px', 'aria-label': L('Product name', '产品名') },
      ),
    ),
    order(
      'q',
      L('Quantities to compare', '比较三个数量'),
      [0, 1, 2].map((i) =>
        numField(
          'q' + i,
          st.qty[i],
          (v) => {
            st.qty[i] = v;
          },
          { min: 1, max: 1000, int: true, w: 62, label: L('Quantity ', '数量 ') + (i + 1) },
        ),
      ),
    ),
    order(
      'dest',
      L('Destination', '目的地'),
      pick(
        'dest',
        st.dest,
        [...(st.dest ? [] : [['', L('Please choose', '请选择')]]), ...Object.entries(DESTS).map(([k, d]) => [k, Lo(d.n)])],
        (v) => {
          st.dest = v;
          st.country = null;
        },
        { 'aria-label': L('Destination', '目的地') },
      ),
    ),
    order(
      'mode',
      L('Freight', '运输'),
      pick(
        'mode',
        st.mode,
        Object.entries(MODES).map(([k, d]) => [k, Lo(d)]),
        (v) => {
          st.mode = v;
        },
        { 'aria-label': L('Freight', '运输') },
      ),
    ),
    st.mode === 'none'
      ? null
      : field(
          st.freightOwn == null
            ? L('Freight quoted to you, if any', '已有的运费报价')
            : L(
                `Freight quoted to you, for ${num(st.freightFor ?? st.qty[st.pickQ])} products`,
                `已有的运费报价，${num(st.freightFor ?? st.qty[st.pickQ])} 套的`,
              ),
          numField(
            'fown',
            st.freightOwn,
            (v) => {
              st.freightOwn = v;
              st.freightFor = v == null ? null : st.qty[st.pickQ];
            },
            { min: 0, max: 1e6, empty: true, label: L('Freight quoted to you', '已有的运费报价') },
          ),
          'USD',
        ),
    st.mode === 'none' || st.freightOwn == null
      ? null
      : field(
          L('The quote includes', '报价里含'),
          pick(
            'fscope',
            st.freightScope || '',
            [
              ['', L('Not known', '没写明')],
              ['freight_only', L('Freight only', '只有运费')],
              ['freight_and_clearance', L('Freight and clearance', '运费和清关')],
              ['freight_clearance_and_duty', L('Freight, clearance and duty', '运费、清关和关税')],
            ],
            (v) => {
              st.freightScope = v || null;
              st.freightCovers = COVERS[v] ?? null;
            },
            { 'aria-label': L('What the freight quote includes', '运费报价包含什么') },
          ),
        ),
    noShip() || st.dest === 'XX'
      ? null
      : field(
          L('Customs class', '海关归类'),
          pick(
            'cls',
            st.cls,
            Object.entries(CLASSES).map(([k, d]) => [k, Lo(d)]),
            (v) => {
              st.cls = v;
            },
            { 'aria-label': L('Customs class', '海关归类') },
          ),
        ),
    st.mode !== 'none' && (st.cls === 'own' || st.dest === 'XX')
      ? field(
          L('Duty rate, all layers', '关税合计税率'),
          numField(
            'own',
            st.ownRate,
            (v) => {
              st.ownRate = v;
            },
            { min: 0, max: 400, empty: true, label: L('Duty rate', '关税税率') },
          ),
          '%',
        )
      : null,
    h(
      'p',
      { class: 'small', style: 'padding-top:10px' },
      !st.dest
        ? L(
            `The project says "${st.country}". This country is not in the list. Choose the destination, or "Other country" and enter the duty rate. Until then only the factory price is shown.`,
            `项目里写的是「${st.country}」，列表里没有这个国家。请选目的地；没有收录的国家选「其他国家」，再填关税率。选好之前只显示出厂价。`,
          )
        : st.dest === 'US' && st.mode !== 'none'
          ? L(
              'US duty depends on the tariff code. Added up from the official layers, an aluminum part shipped alone can owe 77.5% and a finished MIDI controller 40.1%. For other electronic products 40.1% is a guess. A customs broker confirms the code.',
              '美国关税取决于税号。按官方各项税率相加，铝件单独寄可能是 77.5%，MIDI 控制器成品是 40.1%。其他电子产品用 40.1% 是猜测。税号要由报关行确认。',
            )
          : st.dest === 'XX'
            ? L(
                'Rates for this country are not included. Enter the duty rate. Freight uses the prices for Europe.',
                '这个国家的税率没有收录，请自己填。运费按欧洲价格算。',
              )
            : DESTS[st.dest].vat
              ? L(
                  `Import VAT of ${DESTS[st.dest].vat}% is shown separately. A registered business usually reclaims it.`,
                  `进口增值税 ${DESTS[st.dest].vat}% 单独列出，注册企业一般可以抵扣。`,
                )
              : st.dest === 'EU'
                ? L(
                    'The EU duty rates count for every member state. The import VAT of this country is not stored.',
                    '欧盟各国的关税税率相同。这个国家的进口增值税率没有收录。',
                  )
                : '',
    ),
  ];
  const right = [
    h('h2', null, L('Bought items and assembly', '外购件和组装')),
    st.items.length
      ? h(
          'div',
          null,
          items.rows.map((i) =>
            h(
              'div',
              { style: 'border-top:1px solid var(--ink);margin-bottom:12px' },
              h(
                'div',
                { class: 'f' },
                h(
                  'div',
                  { class: 'v', style: 'flex:1' },
                  textField(
                    'in' + i.id,
                    Lo(i.name),
                    (v) => {
                      i.name = named(i.name, v);
                    },
                    { style: 'width:100%', 'aria-label': L('Item', '项目') },
                  ),
                ),
                h(
                  'button',
                  {
                    type: 'button',
                    class: 't grey',
                    'data-k': 'ix' + i.id,
                    onclick: () => {
                      st.items = st.items.filter((q) => q !== i);
                      redraw();
                    },
                  },
                  L('Remove', '删除'),
                ),
              ),
              h(
                'div',
                { style: `display:grid;gap:0 24px;grid-template-columns:${narrow() ? '1fr 1fr' : 'repeat(2,1fr)'}` },
                field(
                  L('Unit price', '单价'),
                  numField(
                    'iu' + i.id,
                    i.unit,
                    (v) => {
                      i.unit = v;
                    },
                    { min: 0, max: 1e6, empty: true, w: 64, label: L('Unit price, USD', '单价 USD') },
                  ),
                  '$',
                ),
                field(
                  L('One-time cost', '一次性费用'),
                  numField(
                    'io' + i.id,
                    i.once,
                    (v) => {
                      i.once = v;
                    },
                    { min: 0, max: 1e6, empty: true, w: 64, label: L('One-time cost, USD', '一次性费用 USD') },
                  ),
                  '$',
                ),
                field(
                  L('Per product', '每套'),
                  numField(
                    'ip' + i.id,
                    i.per,
                    (v) => {
                      i.per = v;
                    },
                    { min: 1, max: 1000, int: true, w: 64, label: L('Per product', '每套') },
                  ),
                ),
                field(
                  L('Weight', '重量'),
                  numField(
                    'ik' + i.id,
                    i.kg,
                    (v) => {
                      i.kg = v;
                    },
                    { min: 0, max: 500, w: 64, label: L('Weight, kg', '重量 kg') },
                  ),
                  'kg',
                ),
              ),
            ),
          ),
          items.bar,
        )
      : h(
          'p',
          { class: 'lead', style: 'max-width:440px' },
          L(
            'Add what the factory buys or does outside these parts, at a price you already have. An item without a price is listed in the request and left out of the total.',
            '把这些零件以外、需要外购或外包的内容加进来，填您已有的价格。没填价格的会写进询价，但不计入合计。',
          ),
        ),
    h(
      'div',
      { class: 'acts', style: 'margin-top:14px' },
      act('a1', L('Circuit board', '电路板'), () => add('Circuit board, assembled', '电路板，已贴片', 0.05, 'elec', 'circuit_board')),
      act('a2', L('Assembly', '组装'), () => add('Assembly labor', '组装人工', 0, 'elec', 'assembly')),
      act('a3', L('Packaging', '包装'), () => add('Printed box', '彩盒', 0.1, 'plastic', 'packaging')),
      act('a4', L('Other item', '其他'), () => add('Item', '项目', 0.05, 'elec')),
    ),
  ];
  const mt = modeTable();
  if (mt && !narrow()) right.push(mt);
  return panels('c2', 's2', [
    { tab: L('Order', '订单'), body: left },
    { tab: L('Bought items', '外购件'), body: right },
    mt && narrow() ? { tab: L('Freight', '运输'), body: mt } : null,
  ]);
}

function modeTable() {
  if (!good().length || noShip() || (innerHeight <= 760 && st.items.length > 1)) return null;
  const q = st.qty[st.pickQ],
    s = priced();
  const row = (m) => {
    const o = orderCost({ ...s, mode: m, freightOwn: m === st.mode ? quoteAt(s, q).freightOwn : null }, q, rate, ship);
    return h(
      'tr',
      null,
      h(
        'td',
        null,
        h(
          'button',
          {
            type: 'button',
            class: m === st.mode ? 'blue' : 't',
            'data-k': 'md' + m,
            onclick: () => {
              st.mode = m;
              touched.add('mode');
              redraw();
            },
          },
          Lo(MODES[m]),
        ),
      ),
      h('td', { class: 'r' }, D(o.freight)),
      h('td', { class: 'r' }, D(o.clear)),
      h('td', { class: 'r' }, D(o.total / q)),
    );
  };
  return h(
    'div',
    { style: narrow() ? null : 'margin-top:22px' },
    h('h2', null, L(`Freight compared, ${num(q)} products`, `运输方式对比，${num(q)} 套`)),
    h(
      'table',
      null,
      h(
        'thead',
        null,
        h(
          'tr',
          null,
          h('th', null, L('Freight', '运输')),
          h('th', { class: 'r' }, L('Freight', '运费')),
          h('th', { class: 'r' }, L('Clearance', '清关')),
          h('th', { class: 'r' }, L('Delivered, each', '到岸，每套')),
        ),
      ),
      h('tbody', null, ['courier', 'air', 'sea'].map(row)),
    ),
  );
}

/* ---------- step 4 ---------- */
const D = (v) => (v == null ? '–' : usd(v / fx()));
const LINES = [
  ['material', L2('Material', '材料')],
  ['tool', L2('Tools and molds', '模具和原型件')],
  ['setup', L2('Setup and programming', '开机和编程')],
  ['cut', L2('Cutting and machining', '切割和加工')],
  ['bend', L2('Bending', '折弯')],
  ['extra', L2('Threads, hardware, welds', '攻丝、压铆、焊接')],
  ['hand', L2('File check and support removal', '审图和去支撑')],
  ['finish', L2('Finish', '表面处理')],
  ['margin', L2('Factory overhead and profit', '工厂管理费和利润')],
  ['minimum', L2('Raised to minimum charge', '补足最低收费')],
  ['bought', L2('Bought items', '外购件')],
  ['pack', L2('Packing', '包装')],
  ['orderMin', L2('Raised to minimum order', '补足最低订单')],
  ['vatCN', L2('Chinese VAT', '中国增值税')],
];
function L2(en, zh) {
  return { en, zh };
} // names that this tool fills in are kept in both languages
const named = (old, v) => (v === Lo(old) ? old : v);
// Names typed in Chinese are not translated. The panel says so when the request is in English.
function inChinese() {
  const s = st.reqLang === 'en' ? untranslated(st) : [],
    few = s.slice(0, 3);
  return s.length
    ? [
        L(
          `Names still in Chinese in the English text: ${few.join(', ')}${s.length > 3 ? ` and ${s.length - 3} more` : ''}`,
          `英文询价里还是中文的名称：${few.join('、')}${s.length > 3 ? ` 等 ${s.length} 个` : ''}`,
        ),
      ]
    : [];
}
const billed = (o) =>
  quoteAt(st, o.qty).freightOwn != null
    ? L(', as quoted to you', '，按您的报价')
    : st.mode === 'sea'
      ? `, ${trim(o.billed, 1)} m³`
      : `, ${trim(o.billed, 1)} kg`;
const FACTORY = () =>
    seller() === 'factory' ? L('Factory price, packed', '出厂价，含包装') : L('Platform price, packed', '平台价，含包装'),
  DELIVERED = (R) => (R[0].mid.noDuty ? L('Delivered cost, without duty', '到岸成本，不含关税') : L('Delivered cost', '到岸成本'));
const shipRows = (R) => [
  [L('Freight, ', '运费，') + Lo(MODES[st.mode]).toLowerCase() + billed(R[st.pickQ].mid), R.map((x) => x.mid.freight)],
  R[0].mid.noDuty
    ? [L('Duty, rate not entered', '关税，还没填税率'), R.map(() => null)]
    : [
        L('Duty', '关税') +
          ', ' +
          trim((R[st.pickQ].mid.duty / (R[st.pickQ].mid.goods + (DESTS[st.dest].z === 'US' ? 0 : R[st.pickQ].mid.freight))) * 100, 1) +
          '%',
        R.map((x) => x.mid.duty),
      ],
  [L('Customs clearance', '清关费'), R.map((x) => x.mid.clear)],
];
function goodsRows(R) {
  if (st.by === 'part')
    return [
      ...good().map((p) => [p.name + (p.per > 1 ? ` × ${p.per}` : ''), R.map((x) => x.mid.parts.find((c) => c.id === p.id)?.total || 0)]),
      ...['bought', 'pack', 'orderMin', 'vatCN'].map((k) => [Lo(LINES.find((l) => l[0] === k)[1]), R.map((x) => x.mid.lines[k] || 0)]),
    ].filter((r) => r[1].some((v) => v > 0.005));
  return LINES.map(([k, n]) => [Lo(n), R.map((x) => x.mid.lines[k] || 0)]).filter((r) => r[1].some((v) => v > 0.005));
}
const missing = () => st.parts.length - good().length;
// What the price does not hold, each with the reason: [name, reason].
function notCounted() {
  const P = good(),
    off =
      seller() === 'online_platform'
        ? noPlatform(
            st.parts.filter((p) => p.ok && !checks(p).some(closes)),
            st.qty[st.pickQ],
          )
        : [],
    why = (p) => checks(p).find(closes)?.text || ((o) => o && noPlatformText(o))(off.find((o) => o.p === p)) || L2('no price', '没有价格');
  return [
    ...st.parts.filter((p) => !P.includes(p)).map((p) => [p.name, Lo(why(p))]),
    ...st.waiting.map((x) => [x.name || x.file, L('its file is not added', '还没有添加它的文件')]),
    ...st.items
      .filter((i) => !(i.unit > 0 || i.once > 0 || (i.kind === 'assembly' && i.minutes > 0)))
      .map((i) => [
        Lo(i.name),
        ((u) => (u ? L(...NO_WAY[u.missing]) : L('no price entered', '没填价格')))(st.unmade?.find((u) => u.id === i.id)),
      ]),
  ];
}
// The first sentence is enough beside the price. The whole text stands in step 1 and in the tooltip. Several parts share one line.
// Long lists keep the start and the end of a name, because names often differ only at the end.
const shortNames = (l) => {
  const m = Math.max(17, Math.floor(130 / Math.min(6, l.length))),
    all = l.slice(0, 6).map((x) => x[0]),
    cut =
      all.join().length > 130
        ? all.map((n) => (n.length > m ? n.slice(0, Math.ceil(m / 2) - 1).trimEnd() + '…' + n.slice(-Math.floor(m / 2)).trimStart() : n))
        : all;
  return [...cut, ...(l.length > 6 ? [L(`${l.length - 6} more`, `另 ${l.length - 6} 项`)] : [])].join(L(', ', '、'));
};
const outLines = (l) =>
  l.length > 1
    ? [
        h(
          'p',
          { class: 'small', 'data-k': 'out', style: 'margin:3px 0 0', title: l.map((x) => x.join(L(': ', '：'))).join('\n') },
          L(`${l.length} are not counted: ${shortNames(l)}.`, `${l.length} 项没有算：${shortNames(l)}。`),
        ),
      ]
    : l.map(([n, w]) =>
        h(
          'p',
          { class: 'small', 'data-k': 'out', style: 'margin:3px 0 0', title: w },
          L(`${n} is not counted: `, `${n} 没有算：`) + w.split(/(?<=。)|(?<=\.)\s/)[0],
        ),
      );
function step4() {
  if (!good().length && !priced().items.length) return empty();
  const R = results(),
    q = st.pickQ,
    x = R[q],
    per = (v) => D(v / st.qty[q]),
    none = noShip(),
    two = twinLines(),
    tall = innerHeight > 760;
  const rows = goodsRows(R),
    rh = tall ? 36 : 32,
    room = fitRows(92 + two.length * 44 + (4 + (none ? 0 : 4)) * rh, rh),
    pg = paged('lines', rows, rows.length <= room ? room : Math.max(1, room - 1));
  const tr = (c, name, vals, f = D) =>
    h(
      'tr',
      { class: c },
      h('td', null, name),
      vals.map((v, i) => h('td', { class: 'r' + (i === q ? '' : ' grey') }, f(v, i))),
    );
  const vat = DESTS[st.dest]?.vat;
  const left = [
    ...two,
    st.dest
      ? null
      : h(
          'div',
          { class: 'msg' },
          L(
            `No destination yet: "${st.country}" is not in the list. Choose it in step 3. This is the factory price only.`,
            `还没有目的地：列表里没有「${st.country}」，请在第 3 步选。这里只到出厂价。`,
          ),
        ),
    h(
      'div',
      { style: 'display:flex;justify-content:space-between;align-items:baseline;gap:14px' },
      h('h2', null, L('Estimate, USD', '估算，美元')),
      seg(
        'by',
        st.by,
        [
          ['cost', L('By cost', '按费用')],
          ['part', L('By part', '按零件')],
        ],
        (v) => {
          st.by = v;
          setPage('lines', 0);
        },
        L('Rows', '行'),
      ),
    ),
    h(
      'table',
      null,
      h(
        'thead',
        null,
        h(
          'tr',
          null,
          h('th', null, L('Products', '套数')),
          st.qty.map((n, i) =>
            h(
              'th',
              { class: 'r' },
              h(
                'button',
                {
                  type: 'button',
                  'data-k': 'pq' + i,
                  'aria-pressed': String(i === q),
                  class: i === q ? 'blue b' : 't',
                  onclick: () => {
                    st.pickQ = i;
                    touched.add('q');
                    redraw();
                  },
                },
                num(n),
              ),
            ),
          ),
        ),
      ),
      h(
        'tbody',
        null,
        pg.rows.map((r) => tr('', ...r)),
        pg.bar ? h('tr', null, h('td', { colspan: 4, style: 'padding:0 0 6px' }, pg.bar)) : null,
        tr(
          'tot sum',
          FACTORY(),
          R.map((x) => x.mid.goods),
        ),
        none
          ? null
          : [
              shipRows(R).map((r) => tr('', ...r)),
              tr(
                'tot sum',
                DELIVERED(R),
                R.map((x) => x.mid.total),
              ),
            ],
        tr(
          'tot',
          L('For one product', '每套'),
          R.map((x) => x.mid.total),
          (v, i) => D(v / st.qty[i]),
        ),
        narrow() && innerHeight < 720
          ? null
          : tr('', L('Range', '区间'), R, (v, i) => `${D(Math.max(0, v.lo) / st.qty[i])} – ${D(v.hi / st.qty[i])}`),
      ),
    ),
    h(
      'p',
      { class: 'tiny', style: 'padding-top:6px' },
      L('Not included: ', '不包含：') + LEFT_OUT() + L('. ', '。'),
      assumed(),
      Object.keys(over).length
        ? [
            h(
              'span',
              { class: 'acts', style: 'display:inline' },
              act(
                'own',
                L(
                  `${Object.keys(over).length === 1 ? '1 rate is' : Object.keys(over).length + ' rates are'} yours.`,
                  `有 ${Object.keys(over).length} 项费率是您填的。`,
                ),
                () => openRates(RATES[Object.keys(over)[0]][0]),
              ),
            ),
            ' ',
          ]
        : '',
      narrow()
        ? ''
        : missing()
          ? L(
              `${missing()} ${missing() === 1 ? 'part has no price and is' : 'parts have no price and are'} left out. `,
              `有 ${missing()} 个零件没有价格，未计入。`,
            )
          : '',
      !narrow() && st.items.some((i) => !(i.unit > 0) && !(i.once > 0))
        ? L('Bought items without a price are left out. ', '没填价格的外购件未计入。')
        : '',
      vat && !none
        ? L(
            `Import VAT of about ${D(x.mid.vat)} at ${num(st.qty[q])} is not included.`,
            `进口增值税约 ${D(x.mid.vat)}（${num(st.qty[q])} 套）未计入。`,
          )
        : '',
    ),
  ];
  // A phone shows the two panels one at a time, so both name the parts.
  const out = outLines(notCounted());
  if (narrow()) left.push(...outLines(notCounted()));
  const mv = x.moves.slice(0, Math.min(6, fitRows((narrow() ? 185 : 285) + out.length * 24, tall ? 46 : 40, 'r'))),
    mx = Math.max(...mv.map((m) => m.span), 1e-9),
    W = 100;
  const lo = Math.max(...mv.map((m) => -m.dn), 0),
    hi = Math.max(...mv.map((m) => m.up), 0),
    S = lo + hi || 1;
  const ch = cheaperMode(quoteAt(priced(), st.qty[st.pickQ]), st.qty[st.pickQ], rate),
    right = [
      h(
        'h2',
        null,
        none
          ? L(`One product at ${num(st.qty[q])}, collected`, `${num(st.qty[q])} 套时每套，自提`)
          : L(`One product at ${num(st.qty[q])}, delivered`, `${num(st.qty[q])} 套时每套，到岸`),
      ),
      h(
        'div',
        { style: 'display:flex;justify-content:space-between;align-items:baseline;gap:14px' },
        h('div', { style: `font-size:${tall ? 48 : 38}px;line-height:1.1;letter-spacing:-.03em;font-weight:500` }, per(x.mid.total)),
        good().length
          ? seg(
              'sl',
              seller(),
              Object.entries(SELLERS).map(([k, n]) => [k, L(...n)]),
              (v) => {
                st.seller = v;
              },
              L('Who makes the parts', '谁来做'),
            )
          : null,
      ),
      ...out,
      memo.other
        ? h(
            'p',
            { class: 'grey', 'data-k': 'other', style: 'margin:4px 0 0' },
            memo.other[q].none
              ? Lo(memo.other[q].none)
              : L(
                  `${SELLERS[otherSeller()][0]}: ${per(memo.other[q].mid.total)}, between ${per(Math.max(0, memo.other[q].lo))} and ${per(memo.other[q].hi)}. `,
                  `${SELLERS[otherSeller()][1]}：${per(memo.other[q].mid.total)}，在 ${per(Math.max(0, memo.other[q].lo))} 到 ${per(memo.other[q].hi)} 之间。`,
                ),
            memo.weak[q] ? L('Only a reference, no better than the estimate of an AI model.', '只作参考，不比 AI 自己估得准。') : '',
          )
        : null,
      h(
        'p',
        { class: 'grey', style: 'margin:4px 0 12px' },
        x.mid.noDuty ? L('Without duty, because no rate is entered. ', '还没填税率，不含关税。') : '',
        L(
          `Between ${per(Math.max(0, x.lo))} and ${per(x.hi)} when each rate moves between its low and high value. Before freight: ${per(x.mid.goods)}.`,
          `各项费率在高低值之间变动时，在 ${per(Math.max(0, x.lo))} 到 ${per(x.hi)} 之间。其中货价 ${per(x.mid.goods)}。`,
        ),
      ),
      ch
        ? h(
            'div',
            { class: 'acts', style: 'margin:0 0 12px;font-size:14.4px' },
            act(
              'cheap',
              L(`Change to ${Lo(MODES[ch[0]]).toLowerCase()}: ${D(ch[1])} delivered`, `改用${Lo(MODES[ch[0]])}：到岸 ${D(ch[1])}`),
              () => {
                st.mode = ch[0];
                touched.add('mode');
                redraw();
              },
            ),
          )
        : null,
      h(
        'div',
        { style: 'display:flex;justify-content:space-between;border-bottom:1px solid var(--ink);padding-bottom:5px' },
        h('span', { class: 'b' }, L('Largest uncertainties, per product', '最不确定的几项，每套')),
        act('torates', L('Change the rates', '修改费率'), () => {
          openRates(RATES[mv[0]?.id]?.[0]);
        }),
      ),
      mv.map((m) =>
        h(
          'div',
          {
            style:
              'display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr) auto;gap:14px;align-items:center;border-bottom:1px solid var(--line);padding:6px 0;font-size:14.4px',
            title: `${Lo(RATES[m.id][1])}: ${per(m.dn)} / +${per(m.up)}`,
          },
          h('span', { style: 'line-height:1.3' }, Lo(RATES[m.id][1])),
          h(
            'svg:svg',
            { viewBox: '0 0 100 10', preserveAspectRatio: 'none', style: 'width:100%;height:10px', 'aria-hidden': 'true' },
            h('svg:rect', { x: ((lo + m.dn) / S) * W, y: 1, width: Math.max(0.6, (m.span / S) * W), height: 8, fill: '#14181d' }),
            h('svg:rect', { x: (lo / S) * W - 0.6, y: 0, width: 1.2, height: 10, fill: '#fff' }),
          ),
          h('span', { class: 'grey nw' }, `−${per(-m.dn)} +${per(m.up)}`),
        ),
      ),
      narrow() ? null : quoteBox(x, q),
    ];
  return panels('c21', 's3', [
    { tab: L('Costs', '费用'), body: left },
    { tab: L('Range', '区间'), body: right },
    narrow() ? { tab: L('Quote received', '比价'), body: quoteBox(x, q) } : null,
  ]);
}
function quoteBox(x, q) {
  const f = st.quoteScope === 'factory' ? x.factory : x,
    n = st.qty[q],
    v = st.quote;
  let msg = null;
  if (v > 0) {
    const { percent: d, place } = compareQuote(v, f, n, fx()),
      where =
        place === 'below'
          ? L(
              'Below the range. Ask what is left out: finish, inspection, packing or material grade.',
              '低于区间。请问清少了什么：表面处理、检验、包装或材料牌号。',
            )
          : place === 'above'
            ? L(
                'Above the range. Ask for the setup, material and finish amounts one by one.',
                '高于区间。请对方把开机、材料、表面处理分开列。',
              )
            : L('Inside the range.', '在区间内。');
    msg = h(
      'p',
      { style: 'padding-top:7px;line-height:1.45' },
      h(
        'span',
        { class: 'b' },
        d === 0
          ? L('Same as the estimate. ', '和估算一样。')
          : L(`${Math.abs(d)}% ${d > 0 ? 'above' : 'below'} the estimate. `, `比估算${d > 0 ? '高' : '低'} ${Math.abs(d)}%。`),
      ),
      where,
    );
  }
  return h(
    'div',
    { style: 'margin-top:12px' },
    field(
      L('A quote you received, for one product', '您收到的报价，每套'),
      pick(
        'qs',
        st.quoteScope,
        [
          ['factory', L('Factory', '出厂价')],
          ['landed', L('Delivered', '到岸价')],
        ],
        (s) => {
          st.quoteScope = s;
        },
        { style: 'min-width:112px', 'aria-label': L('Quote basis', '报价口径') },
      ),
      numField(
        'quote',
        st.quote,
        (s) => {
          st.quote = s;
        },
        { min: 0, empty: true, w: 70, label: L('Quote received, USD', '收到的报价 USD') },
      ),
      '$',
    ),
    msg,
  );
}

/* ---------- step 5 ---------- */
function step5() {
  if (!st.parts.length && !st.items.length) return empty();
  const g = [...inChinese(), ...gaps({ ...st, undecided: unset().map((k) => ORDER[k][1]) }, lang)],
    pg = paged('gaps', g, fitRows(260, 41, 'r'));
  const left = [
    h(
      'div',
      { style: 'display:flex;justify-content:space-between;align-items:baseline;gap:14px' },
      h('h2', null, L('Request for quotation', '询价文字')),
      seg(
        'rl',
        st.reqLang,
        [
          ['en', 'English'],
          ['zh', '中文'],
        ],
        (v) => {
          st.reqLang = v;
        },
        L('Language', '语言'),
      ),
    ),
    h(
      'div',
      { style: 'flex:1;min-height:0;padding-bottom:4px' },
      h('textarea', { readonly: true, 'data-k': 'req', 'aria-label': L('Request text', '询价文字'), value: rfq(st.reqLang) }),
    ),
    narrow()
      ? h(
          'div',
          { style: 'padding:10px 0 2px' },
          h(
            'button',
            { type: 'button', class: 'btn ink', 'data-k': 'cp1', onclick: () => copy(rfq(st.reqLang)) },
            L('Copy the text', '复制文字'),
          ),
        )
      : null,
  ];
  const right = [
    h('h2', null, L('Still to decide', '还要定的')),
    h(
      'div',
      null,
      pg.rows.map((x) => h('div', { class: 'f' }, x)),
    ),
    pg.bar,
    h('h2', { style: 'margin-top:20px' }, L('Copies', '导出')),
    h(
      'div',
      { class: 'acts', style: 'gap:12px 22px' },
      h(
        'button',
        { type: 'button', class: 'btn ink', 'data-k': 'cp', onclick: () => copy(rfq(st.reqLang)) },
        L('Copy the text', '复制文字'),
      ),
      act('pr', L('Print the request, PDF', '打印询价，PDF'), () => printOut('request')),
      act('pe', L('Print the estimate, PDF', '打印估算，PDF'), () => printOut('estimate')),
      act('cs', L('Download the estimate, CSV', '下载估算表 CSV'), saveCSV),
      act('ai', L('Copy for AI', '复制给 AI'), copyForAI),
      act('sv', L('Save the project', '保存项目'), saveProject),
      act('op', L('Open a project', '打开项目'), pickProject),
    ),
    h(
      'p',
      { class: 'small', style: 'margin-top:14px' },
      L(
        'The request holds no price, so that factories quote on their own. Keep the estimate for yourself. Attach the drawings to the message.',
        '询价里不写估算价，让工厂自己报。估算表请自己留着。发送时请附上图纸。',
      ),
    ),
  ];
  return panels('c21', 's4', [
    { tab: L('Text', '文字'), body: left },
    { tab: L('Open points, copies', '待定和导出'), body: right },
  ]);
}
function table() {
  const R = results(),
    o = [
      [L('Part cost estimate', '零件成本估算'), Lo(st.name)],
      [BASIS(), today()],
      [],
      [
        L('Part', '零件'),
        L('File', '文件'),
        L('Process', '工艺'),
        L('Material', '材料'),
        L('Thickness, mm', '板厚 mm'),
        L('Finish', '表面'),
        L('Per product', '每套'),
        L('Size, mm', '尺寸 mm'),
        L('Checks', '核对'),
      ],
    ];
  for (const p of st.parts)
    o.push([
      p.name,
      p.src.name || '',
      Lo(PROCESSES[p.process]) || '',
      p.material ? Lo(MATERIALS[p.material].n) + (p.asks.material ? L(' (assumed)', '（默认值）') : '') : '',
      p.process === 'sheet' ? trim(p.t, 2) + (p.asks.t ? L(' (assumed)', '（默认值）') : '') : '',
      Lo(FINISHES[p.finish].n),
      p.per,
      size(p),
      checks(p)
        .map((c) => Lo(c.text))
        .join(' '),
    ]);
  o.push([], [L('USD, whole order', '美元，整单'), ...st.qty.map((q) => q + L(' products', ' 套'))]);
  const row = (n, v) => o.push([n, ...v.map((x) => (x == null ? '' : (x / fx()).toFixed(2)))]);
  for (const r of goodsRows(R)) row(...r);
  row(
    FACTORY(),
    R.map((x) => x.mid.goods),
  );
  if (!noShip()) {
    for (const r of shipRows(R)) row(...r);
    row(
      DELIVERED(R),
      R.map((x) => x.mid.total),
    );
    if (DESTS[st.dest].vat)
      row(
        L('Import VAT, not included', '进口增值税，未计入'),
        R.map((x) => x.mid.vat),
      );
  }
  row(
    L('For one product', '每套') + L(`, ${SELLERS[seller()][0].toLowerCase()}`, `，${SELLERS[seller()][1]}`),
    R.map((x, i) => x.mid.total / st.qty[i]),
  );
  if (memo.other)
    row(
      L('For one product', '每套') + L(`, ${SELLERS[otherSeller()][0].toLowerCase()}`, `，${SELLERS[otherSeller()][1]}`),
      memo.other.map((x, i) => x.mid.total / st.qty[i]),
    );
  row(
    L('Range, low, one product', '区间低值，每套'),
    R.map((x, i) => Math.max(0, x.lo) / st.qty[i]),
  );
  row(
    L('Range, high, one product', '区间高值，每套'),
    R.map((x, i) => x.hi / st.qty[i]),
  );
  o.push(
    [L('Not included', '不包含'), LEFT_OUT()],
    [
      L('Range', '区间'),
      L(
        'Each rate is moved to its low and its high value, one at a time. The differences are combined as the root of the sum of their squares. The range is not a probability.',
        '逐项把费率换成低值和高值，再把差额按平方和开方合并。区间不是概率。',
      ),
    ],
  );
  if (assumed()) o.push([L('Assumed', '默认值'), assumed().trim()]);
  return o;
}
const rateRow = (id) => {
  const R = RATES[id];
  return {
    id,
    name: Lo(R[1]),
    unit: R[2],
    lo: R[3],
    v: rate(id),
    hi: R[5],
    src: (R[6] || []).map((k) => SOURCES[k]),
    note: Lo(R[7]),
    guess: !R[6] || !!R[8],
    own: id in over,
  };
};
function saveCSV() {
  if (!good().length && !priced().items.length) return toast(L('Nothing to export yet', '还没有内容可以导出'));
  const o = table();
  o.push(
    [],
    [
      L('Rate', '费率'),
      L('Used', '采用值'),
      L('Low', '低'),
      L('High', '高'),
      L('Unit', '单位'),
      L('Source', '来源'),
      L('Page date', '页面日期'),
      L('Read', '读取日期'),
    ],
  );
  for (const id of ids) {
    const r = rateRow(id);
    o.push([
      r.name,
      r.v,
      r.lo,
      r.hi,
      r.unit,
      r.own ? L('Yours', '您填的') : [r.guess ? L('Guess', '猜测') : '', ...r.src.map((s) => s.u)].filter(Boolean).join(' '),
      r.src.map((s) => s.d || L('not given', '未注明')).join(' '),
      r.src.length ? READ : '',
    ]);
  }
  download((Lo(st.name) || 'part-cost-estimate').replace(/[\\/:*?"<>|]/g, '-') + '.csv', csv(o), 'text/csv');
}
function printOut(kind) {
  if (kind === 'request') {
    $('#print').replaceChildren(h('pre', null, rfq(st.reqLang)));
    window.print();
    return;
  }
  if (!good().length && !priced().items.length) return toast(L('Nothing to print yet', '还没有内容可以打印'));
  const t = table(),
    cut = t.findIndex((r, i) => i > 3 && !r.length),
    pr = $('#print'),
    tb = (rows) =>
      h(
        'table',
        null,
        h(
          'tbody',
          null,
          rows.map((r, i) =>
            h(
              'tr',
              { class: i ? null : 'sum' },
              r.map((c, j) => h('td', { class: j && rows === cost ? 'r' : null }, c)),
            ),
          ),
        ),
      );
  const cost = t.slice(cut + 1);
  pr.replaceChildren(
    h('h1', null, Lo(st.name) || L('Part cost estimate', '零件成本估算')),
    h('p', { class: 'small' }, BASIS() + L(' For your own use, not for a factory. ', '供自己参考，不要发给工厂。') + today()),
    h('h2', null, L('Parts', '零件')),
    tb(t.slice(3, cut)),
    h('h2', null, L('Costs', '费用')),
    tb(cost),
    h('h2', null, L('Rates that matter most here', '影响最大的费率')),
    h(
      'table',
      null,
      h(
        'tbody',
        null,
        (results()[st.pickQ]?.moves || []).slice(0, 12).map((m) => {
          const r = rateRow(m.id);
          return h(
            'tr',
            null,
            h('td', null, r.name),
            h('td', { class: 'r' }, `${r.v} ${r.unit}`),
            h(
              'td',
              null,
              r.own ? L('Yours', '您填的') : (r.guess ? L('Guess. ', '猜测。') : '') + r.src.map((s) => Lo(s.n) + ', ' + s.u).join('; '),
            ),
          );
        }),
      ),
    ),
  );
  window.print();
}

/* ---------- rates ---------- */
let back = 0;
const openRates = (g) => {
  if (st.cur >= 0) back = st.cur;
  if (g) st.rateTab = g;
  st.cur = -1;
  redraw();
};
function rates() {
  const list = ids.filter((id) => RATES[id][0] === st.rateTab).map(rateRow),
    pg = paged('rt' + st.rateTab, list, fitRows(narrow() ? 130 : 140, narrow() ? 70 : 42)),
    set = (id, v) => {
      if (v == null || v === RATES[id][4]) delete over[id];
      else over[id] = v;
      store.set('ruan-cost-rates', over);
    };
  const srcs = (r) =>
    r.own
      ? h(
          'button',
          {
            type: 'button',
            class: 't',
            'data-k': 'rs' + r.id,
            onclick: () => {
              set(r.id, null);
              redraw();
            },
          },
          L('Yours. Restore the default', '您填的，恢复默认'),
        )
      : [
          r.guess ? h('span', { class: 'b' }, L('Guess. ', '猜测。')) : null,
          r.src.map((s, i) => [i ? ', ' : '', link(s.u, Lo(s.n)), h('span', { class: 'grey' }, ' ' + (s.d || L('no date', '无日期')))]),
        ];
  const inp = (r) =>
    numField('r' + r.id, r.v, (v) => set(r.id, v), {
      min: r.unit === 'CNY' && r.id === 'fx' ? 0.1 : 0,
      max: 1e6,
      empty: false,
      label: r.name,
    });
  const body = narrow()
    ? pg.rows.map((r) =>
        h(
          'div',
          { style: 'border-bottom:1px solid var(--line);padding:4px 0 7px' },
          h(
            'div',
            { class: 'f', style: 'border:0;min-height:38px' },
            h('span', { style: 'color:var(--ink)' }, r.name),
            h('div', { class: 'v' }, inp(r), h('span', { class: 'tiny' }, r.unit)),
          ),
          h('div', { class: 'tiny' }, r.lo !== r.hi && !r.own ? `${r.lo} – ${r.hi}. ` : '', srcs(r), r.note && !r.own ? '. ' + r.note : ''),
        ),
      )
    : h(
        'table',
        null,
        h(
          'thead',
          null,
          h(
            'tr',
            null,
            h('th', null, L('Rate', '费率')),
            h('th', { class: 'r' }, L('Low', '低')),
            h('th', { class: 'r' }, L('Used', '采用')),
            h('th', { class: 'r' }, L('High', '高')),
            h('th', null, L('Unit', '单位')),
            h('th', { style: 'width:44%' }, L('Source and page date', '来源和页面日期')),
          ),
        ),
        h(
          'tbody',
          null,
          pg.rows.map((r) =>
            h(
              'tr',
              null,
              h('td', null, r.name),
              h('td', { class: 'r grey' }, r.own ? '' : r.lo),
              h('td', { class: 'r', style: 'padding-top:2px;padding-bottom:2px' }, inp(r)),
              h('td', { class: 'r grey' }, r.own ? '' : r.hi),
              h('td', { class: 'nw' }, r.unit),
              h(
                'td',
                { class: 'small', style: 'color:var(--ink)' },
                srcs(r),
                r.note && !r.own ? h('div', { class: 'grey' }, r.note) : null,
              ),
            ),
          ),
        ),
      );
  return h(
    'div',
    { class: 'panel', style: 'height:100%' },
    h('h2', null, L('Rates and sources', '费率和来源')),
    h(
      'div',
      { style: 'overflow:hidden' },
      narrow()
        ? pick(
            'rgp',
            st.rateTab,
            GROUPS.map((g) => [g[0], Lo(g[1])]),
            (v) => {
              st.rateTab = v;
            },
            { 'aria-label': L('Group', '分组') },
          )
        : seg(
            'rg',
            st.rateTab,
            GROUPS.map((g) => [g[0], Lo(g[1])]),
            (v) => {
              st.rateTab = v;
            },
            L('Group', '分组'),
          ),
    ),
    h('div', { style: 'height:6px' }),
    body,
    h(
      'div',
      { style: 'display:flex;gap:26px;flex-wrap:wrap;align-items:center' },
      pg.bar,
      h(
        'div',
        { class: 'acts', style: 'padding-top:8px;font-size:14.4px' },
        act('rx', L('Save my rates', '导出费率'), () => download('rates.json', JSON.stringify(over, null, 1), 'application/json')),
        act('ri', L('Open saved rates', '导入费率'), () =>
          pickFile('.json', false, async (f) => {
            try {
              const j = JSON.parse(await f[0].text());
              let n = 0;
              for (const [k, v] of Object.entries(j))
                if (RATES[k] && Number.isFinite(v) && v >= 0) {
                  over[k] = v;
                  n++;
                }
              store.set('ruan-cost-rates', over);
              toast(L(`${n} rates opened`, `导入了 ${n} 项`));
            } catch {
              toast(L('This file holds no rates', '这个文件里没有费率'));
            }
            redraw();
          }),
        ),
        Object.keys(over).length
          ? act(
              'rr',
              L(
                `Restore the defaults of ${Object.keys(over).length === 1 ? '1 rate' : Object.keys(over).length + ' rates'}`,
                `全部恢复默认（${Object.keys(over).length} 项）`,
              ),
              () => {
                for (const k of Object.keys(over)) delete over[k];
                store.set('ruan-cost-rates', over);
                redraw();
              },
            )
          : null,
        narrow()
          ? null
          : h(
              'span',
              { class: 'tiny' },
              L(
                `Sources read ${READ}, US time. Some pages show the date in China. A rate you change is kept in this browser.`,
                `来源读取于 ${READ}（美国时间），部分页面显示中国日期。改过的费率保存在这个浏览器里。`,
              ),
            ),
      ),
    ),
  );
}

/* ---------- the same functions for programs, and project files ---------- */
const empty0 = () => !good().length && !priced().items.length,
  ask = () => (empty0() ? null : costRequest(st, over, good()));
// What a person chose here. Everything else on the page is a value of the page and is not recorded as said.
const touched = new Set();
addEventListener(
  'change',
  (e) => {
    const k = e.target?.dataset?.k;
    if (k) touched.add(/^q\d/.test(k) ? 'q' : k === 'fin' ? 'fin' + st.sel : k);
  },
  true,
);
addEventListener(
  'kept',
  (e) => {
    if (/^q\d/.test(e.target?.dataset?.k) && !touched.has('q')) {
      touched.add('q');
      redraw();
    }
  },
  true,
);
const stated = new Set(); // order values that the opened project states
let record = null; // the project record that was opened. Its other content is kept when the page saves.
const wait = () => [...new Set(st.waiting.map((x) => x.file.split(/[\\/]/).pop()))];
const lineList = (l) => l.map((k) => `${k.line_id} (${k.record})`).join(', ');
connect({
  page: 'cost',
  fn: 'estimate_cost',
  analyseSTEP,
  request: ask,
  empty: {
    en: 'No part yet. Add a file, type dimensions, or call ruanTools.run("estimate_cost", request).',
    zh: '还没有零件。请添加文件、手填尺寸，或调用 ruanTools.run("estimate_cost", request)。',
  },
  twins: (q) => pageTwins(record, q),
  defaults: () =>
    unset().map((k) => ({
      pointer: '/' + ORDER[k][0],
      value: k === 'q' ? st.qty[st.pickQ] : k === 'dest' ? st.dest : wordOf(MODE, st.mode),
      detail: L2('Default value of the page. Nobody chose it.', '网页的默认值，没有人选过。'),
    })),
  left: () => [...st.parts.filter((p) => !good().includes(p)).map((p) => p.name), ...st.waiting.map((x) => x.name || x.file)],
  save(quiet) {
    if (empty0()) return record ? { project: record } : null;
    const q = costRequest(st, over, good()),
      W = costToProject(record, q, {
        day: today(),
        shown: st.qty,
        assumed: [
          touched.has('q') ? '' : 'quantity_batch',
          touched.has('dest') ? '' : 'delivery_country',
          touched.has('mode') ? '' : 'freight_mode',
          ...st.parts.map((p, i) => (p.finish === 'none' && !touched.has('fin' + p.id) ? `finish:${p.rid || `part${i + 1}`}` : '')),
        ].filter(Boolean),
      }),
      n = st.qty[st.pickQ],
      R = results()[st.pickQ],
      cent = (v) => +(v / fx()).toFixed(2),
      e = {
        id: 'E' + ((W.project.estimates || []).length + 1),
        at: today(),
        rev: W.project.project.current_rev || 0,
        kind: 'cost',
        answer: {
          quantity: n,
          currency: 'USD',
          factory_order: cent(R.mid.goods),
          delivered_order: noShip() ? null : cent(R.mid.total),
          per_product: { value: cent(R.mid.total / n), low: cent(Math.max(0, R.lo) / n), high: cent(R.hi / n) },
        },
        data_date: READ,
        private: true,
      },
      was = (W.project.estimates ||= []).at(-1);
    if (JSON.stringify(was?.answer) !== JSON.stringify(e.answer)) W.project.estimates.push(e);
    if (!quiet) {
      record = W.project;
      for (const p of st.parts) {
        const i = st.parts.indexOf(p),
          k = W.ids[p.rid || `part${i + 1}`];
        if (k) p.rid = k;
      }
      for (const i of st.items) if (W.ids[i.id]) i.id = W.ids[i.id];
      refresh();
    }
    return {
      project: W.project,
      note: [
        W.kept.length
          ? L(
              `These settled lines differ from the page and stay as they are: ${lineList(W.kept)}. To change one, edit it in project.json.`,
              `这几行已定，和页面上的不一样，保持原样：${lineList(W.kept)}。要改请直接改 project.json 里的那一行。`,
            )
          : '',
        W.not_on_page.length
          ? L(
              `In the project but not on this page: ${W.not_on_page.join(', ')}.`,
              `项目里有、页面上没有的零件：${W.not_on_page.join('、')}。`,
            )
          : '',
        W.assumed.length
          ? L(
              `Saved as assumptions, because you did not choose them here: ${names(W.assumed)}.`,
              `这几项您没有选过，只按假设存：${names(W.assumed)}。`,
            )
          : '',
      ]
        .filter(Boolean)
        .join(' '),
    };
  },
  async open(R) {
    const { request, shown, guessed, unmade } = costFromRecord(R),
      { state, odd } = costState(request, shown),
      { parts, over: rates, ...o } = state,
      lost = [];
    record = R;
    touched.clear();
    stated.clear();
    for (const [k, f] of [
      ['q', 'qty'],
      ['dest', 'dest'],
      ['mode', 'mode'],
    ])
      if (o[f] && !guessed.includes(ORDER[k][0])) stated.add(k);
    Object.assign(
      st,
      {
        name: '',
        items: [],
        qty: [10, 50, 100],
        pickQ: 1,
        dest: 'US',
        mode: 'courier',
        cls: 'parts',
        seller: null,
        ownRate: null,
        freightOwn: null,
        freightFor: null,
        freightScope: null,
        freightCovers: null,
        errors: [],
        waiting: [],
        parts: [],
        unmade,
        form: null,
        quote: null,
        cur: 0,
      },
      o,
    );
    for (const k of Object.keys(over)) delete over[k];
    Object.assign(over, rates);
    store.set('ruan-cost-rates', over);
    for (const r of parts) {
      if (r.file) {
        const ex = EXAMPLES.find((e) => e.name === r.file.split(/[\\/]/).pop());
        if (ex && !fileOf(r.file)) addFile(ex.name, ex.text);
        if (fileOf(r.file)) {
          try {
            st.parts.push(await filePart(r, r.file.split(/[\\/]/).pop()));
          } catch (e) {
            st.errors.push({ name: r.file, text: Lo(errorText(e, r.file)) });
          }
        } else st.waiting.push(r);
        continue;
      }
      const p = typedPart(r);
      if (p) {
        if (p.auto) Object.defineProperty(p, 'name', { get: () => Lo(p.auto), enumerable: true });
        st.parts.push(p);
      } else lost.push(r.name || r.id);
    }
    st.sel = st.parts[0]?.id || null;
    st.view = st.parts[0]?.geo?.mesh ? 'solid' : 'flat';
    redraw();
    const miss = unset().map((k) => Lo(ORDER[k][1]));
    return [
      miss.length
        ? L(
            `Not in the project, please set in step 3: ${miss.join(', ')}. Default values stand there now.`,
            `项目里没写，请在第 3 步填：${miss.join('、')}。现在是默认值。`,
          )
        : '',
      st.dest
        ? ''
        : L(
            `The destination "${st.country}" is not in the list. Please choose it in step 3.`,
            `列表里没有「${st.country}」这个目的地，请在第 3 步选。`,
          ),
      st.waiting.length ? L(`Add these files now: ${wait().join(', ')}.`, `请把这些文件加进来：${wait().join('、')}。`) : '',
      lost.length
        ? L(`No file and no dimensions, so not on this page: ${lost.join(', ')}.`, `没有文件也没有尺寸，没放到页面上：${lost.join('、')}。`)
        : '',
      odd.length
        ? L(`Not clear enough to use, please choose here: ${oddNames(odd, 'en')}.`, `写得不够明确，请在页面上选：${oddNames(odd, 'zh')}。`)
        : '',
    ]
      .filter(Boolean)
      .join(' ');
  },
});

/* ---------- frame ---------- */
function go(i) {
  if (i >= 0 && st.cur === -1 && i === 0 && back) {
    st.cur = i;
  }
  st.cur = i;
  st.form = null;
  $('.toast')?.remove();
  redraw();
}
onRender(() => {
  fitFor([st.cur, st.sel, st.form?.kind, st.rateTab, st.by, st.parts.length, st.items.length].join());
  const n = st.parts.length,
    R = st.cur === 3 || (n && good().length) ? null : null;
  void R;
  const steps = [
    { name: L('Parts', '零件'), info: n || '' },
    { name: L('Specification', '规格'), info: '' },
    { name: L('Order', '订单'), info: st.qty.map((q) => num(q)).join(' / ') },
    {
      name: L('Estimate', '估算'),
      info: good().length
        ? L(`${D(results()[st.pickQ].mid.total / st.qty[st.pickQ])} each`, `每套 ${D(results()[st.pickQ].mid.total / st.qty[st.pickQ])}`)
        : '',
    },
    { name: L('Request for quotation', '询价'), info: '' },
  ];
  frame({
    title: L('Part cost estimate', '零件成本估算'),
    note: L(
      'Factory price in China and delivered cost for a small batch, from CAD files. An estimate from published prices and labeled guesses, not a quotation.',
      '用 CAD 文件估算小批量零件的中国出厂价和到岸成本。按公开价格和标明的猜测估算，不是工厂报价。',
    ),
    steps,
    cur: st.cur,
    go: (i) => {
      if (st.cur === -1 && i === 0 && back > 0) i = back;
      go(i);
    },
    body: [step1, step2, step3, step4, step5][st.cur]?.() || rates(),
    nav: [
      h(
        'button',
        { type: 'button', class: st.cur === -1 ? 'on t' : 't', 'data-k': 'rates', onclick: () => openRates() },
        L('Rates and sources', '费率和来源'),
      ),
      h(
        'button',
        {
          type: 'button',
          class: 't wide',
          'data-k': 'lic',
          onclick: () =>
            toast(
              L(
                'Program: MIT License, Ruan. Geometry reading: Open CASCADE Technology (LGPL 2.1). Typeface: Geist (OFL 1.1). Texts and sources: github.com/sourcewithruan/china-part-cost-estimator',
                '程序：MIT 许可，Ruan。几何读取：Open CASCADE Technology（LGPL 2.1）。字体：Geist（OFL 1.1）。全文和来源：github.com/sourcewithruan/china-part-cost-estimator',
              ),
            ),
        },
        L('Licenses', '许可'),
      ),
    ],
  });
  refresh();
});
window.__st = st;
redraw();
