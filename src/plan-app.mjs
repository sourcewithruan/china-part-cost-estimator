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
  paged,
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
  today,
  store,
  download,
  csv,
  copy,
  toast,
  names,
  setPage,
} from './common.mjs';
import { connect, refresh, markExample, copyForAI, saveProject, pickProject } from './web-tools.mjs';
import { planRequest, planToProject, planFromRecord, planState, pageTwins, oddNames } from './page-state.mjs';
import { readPlan } from './plan-api.mjs';
import { Checker } from './check.mjs';
import { lineOf, known } from './project.mjs';
import { READ, SRC, GROUPS, DUR, LNY, LAST, HOLIDAYS, EXTRA_WORK, OFF, OFF_OF, LANES, DESTS, MODES } from './plan-data.mjs';
import { day, iso, plan, idsOf } from './plan-model.mjs';
import { fmt as dateText, stepName, changes, supplierMessage } from './plan-text.mjs';

const BLANK = {
  id: '',
  name: '',
  start: today(),
  need: iso(day(today()) + 365),
  stage: 0,
  rounds: 2,
  qty: 50,
  cnc: false,
  sheet: true,
  print: false,
  mold: false,
  pcb: true,
  finish: true,
  cosmetic: false,
  per: 1,
  assy: true,
  pack: true,
  inspect: true,
  cert: true,
  radio: 'none',
  battery: 'none',
  dest: 'USW',
  mode: 'air',
  longParts: true,
  batchEarly: false,
  earlyParts: false,
  earlyPack: false,
  earlyCert: false,
  earlyMold: false,
  rawProto: false,
  vacuum: false,
  silicone: false,
  cable: false,
  softcase: false,
  burnin: false,
  more: {},
};
const TYPES = {
  id: 'string',
  name: 'string',
  start: 'string',
  need: 'string',
  radio: 'string',
  battery: 'string',
  dest: 'string',
  mode: 'string',
  stage: 'number',
  rounds: 'number',
  qty: 'number',
  per: 'number',
  more: 'object',
};
const clean = (o) => {
  const s = { ...BLANK };
  for (const k in BLANK) if (o && typeof o[k] === (TYPES[k] || 'boolean')) s[k] = o[k];
  if (!DESTS[s.dest]) s.dest = 'USW';
  if (!LANES[s.dest][s.mode]) s.mode = 'air';
  s.per = Math.min(200, Math.max(1, Math.round(s.per)));
  s.rounds = Math.min(8, Math.max(1, Math.round(s.rounds)));
  s.stage = Math.min(4, Math.max(0, Math.round(s.stage)));
  s.more = o?.more && typeof o.more === 'object' && !Array.isArray(o.more) ? { ...o.more } : {};
  s.qty = Math.min(1000, Math.max(1, Math.round(s.qty)));
  for (const k of ['start', 'need']) if (!Number.isFinite(day(s[k])) || s[k] > LAST) s[k] = BLANK[k];
  if (s.name.length > 120) s.name = s.name.slice(0, 120);
  if (!/^[a-z0-9]{4,20}$/.test(s.id)) s.id = Math.random().toString(36).slice(2, 10).padEnd(4, '0');
  return s;
};
const saved = store.get('ruan-plan'),
  st = clean(saved);
if (saved && st.start < today()) st.start = today();
const view = (o) => ({ margin: o?.margin !== false, dir: o?.dir === 'back' ? 'back' : 'fwd' }); // which plan is shown goes with the plan, on reload and in the saved file
const ui = { cur: 0, ...view(store.get('ruan-plan-view')), tab: 'prep', lang, to: 'all', fresh: !saved };
const over = store.get('ruan-plan-days') || {};
for (const k in over)
  if (!DUR[k] || !Array.isArray(over[k]) || over[k].length !== 3 || over[k].some((v) => !(v >= 0 && v <= 400))) delete over[k];
const get = (id, lv) => (over[id] || DUR[id].slice(3, 6))[lv];
const keep = () => {
    ui.fresh = false;
    store.set('ruan-plan', st);
    store.set('ruan-plan-view', { margin: ui.margin, dir: ui.dir });
  },
  set = (k, v) => {
    st[k] = v;
    if (k === 'dest' && !LANES[v][st.mode]) st.mode = 'air';
    keep();
    redraw();
  };
// The plan is calculated from the same checked request as in plan_schedule. A plan with a fault, for example a needed date before the start, is still shown.
let memo = {};
const S = () => {
  const q = planRequest(st, over),
    k = JSON.stringify(q);
  if (memo.k !== k) {
    const r = readPlan(q, new Checker());
    memo = { k, s: r.st || st };
  }
  return memo.s;
};
const T = () => ({ typ: plan(S(), get, false), mar: plan(S(), get, true) });

/* dates in words */
const MON = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' '),
  fmt = (n, l = lang) => dateText(n, l),
  nameOf = (t, l = lang) => stepName(t, st.mode, l);
const span = (n, l = lang) => (l === 'zh' ? `${n} 天` : `${n} day${n === 1 ? '' : 's'}`);
const okDates = () => Number.isFinite(day(st.start)) && Number.isFinite(day(st.need)),
  MORE = [
    ['vacuum', 'Vacuum cast parts', '真空复模件'],
    ['silicone', 'Silicone parts', '硅胶件'],
    ['cable', 'Cables', '线束'],
    ['softcase', 'Soft case', '软包'],
    ['burnin', 'Running test', '老化测试'],
  ],
  anyPart = () => st.sheet || st.cnc || st.mold || st.print || st.pcb || st.vacuum || st.silicone || st.cable || st.softcase,
  ready = () => okDates() && anyPart();
const notReady = () =>
  h(
    'div',
    { class: 'panel' },
    h('h2', null, L('No parts chosen', '还没有选零件')),
    h('p', { class: 'lead' }, L('Choose at least one part of the product in step 1.', '请在第 1 步至少选一种零件。')),
    h(
      'div',
      { class: 'acts', style: 'margin-top:16px' },
      act('to1', L('Go to step 1', '去第 1 步'), () => {
        ui.cur = 0;
        redraw();
      }),
    ),
  );

/* ---------- step 1 ---------- */
const dateField = (k, label) => {
  const i = h('input', { type: 'date', 'data-k': k, value: st[k], min: '2026-12-01', max: LAST, 'aria-label': label });
  i.addEventListener('change', () => {
    if (!Number.isFinite(day(i.value)) || i.value < '2026-12-01' || i.value > LAST) {
      toast(
        L(
          'Choose a date from December 2026 to December 2029. The old date is kept.',
          '请选 2026 年 12 月到 2029 年 12 月之间的日期，已保留原来的日期。',
        ),
        7000,
      );
      i.value = st[k];
      return;
    }
    set(k, i.value);
  });
  return i;
};
const chk = (k, en, zh) =>
  field(
    L(en, zh),
    check(k, st[k], (v) => set(k, v), L(en, zh)),
  );
// In an opened project a value that is not from the project says so beside its name.
const notSaid = (k) =>
  record && unset().includes(k)
    ? k === 'dest' && known(lineOf(record, 'delivery_country'))
      ? L('please choose it here', '请在这里选')
      : k === 'qty' && known(lineOf(record, 'quantity_batch'))
        ? L(
            `the project reads "${String(lineOf(record, 'quantity_batch').value.v).slice(0, 20)}", please set it here`,
            `项目里写的是“${String(lineOf(record, 'quantity_batch').value.v).slice(0, 20)}”，请在这里填`,
          )
        : narrow()
          ? L('not in the project', '项目里没写')
          : L('not in the project, please set it here', '项目里没写，请在这里填')
    : null;
const mine = (k, label, ...v) => (notSaid(k) ? guessed(label, notSaid(k), k, () => touch(k), ...v) : field(label, ...v));
const sel = (k, label, opts, num2) =>
  mine(
    k,
    label,
    pick(k, st[k], opts, (v) => set(k, num2 ? +v : v), { 'aria-label': label }),
  );
function step1() {
  const two = twinLines(),
    left = [
      ...two,
      h('h2', null, L('Dates and order', '日期和订单')),
      ui.fresh
        ? h(
            'p',
            { class: 'small', style: 'margin-bottom:6px' },
            L('An example is filled in. Change it to your product.', '这里先填了一个例子，请改成您的产品。'),
          )
        : null,
      ...stack(
        'a',
        [
          field(
            L('Product name', '产品名'),
            textField(
              'name',
              st.name,
              (v) => {
                st.name = v;
                keep();
              },
              { style: 'width:190px', 'aria-label': L('Product name', '产品名') },
            ),
          ),
          mine('need', L('Goods needed at the destination by', '货要在哪天到目的地'), dateField('need', L('Date needed', '需要的日期'))),
          field(L('Work starts on', '从哪天开始'), dateField('start', L('Start date', '开始日期'))),
          sel(
            'stage',
            L('Already done', '已经完成'),
            [
              [0, L('Nothing yet', '还没开始')],
              [1, L('Drawings ready', '图纸齐了')],
              [2, L('Supplier chosen', '供应商定了')],
              [3, L('Prototype approved', '样品确认了')],
              ...(st.mold || st.stage === 4 ? [[4, L('Mold approved', '模具确认了')]] : []),
            ],
            true,
          ),
          st.stage < 3
            ? mine(
                'rounds',
                L('Prototype rounds', '打样轮数'),
                numField('rounds', st.rounds, (v) => set('rounds', v), {
                  min: 1,
                  max: 8,
                  int: true,
                  label: L('Prototype rounds', '打样轮数'),
                }),
              )
            : null,
          mine(
            'qty',
            L('Products in the batch', '批量套数'),
            numField('qty', st.qty, (v) => set('qty', v), { min: 1, max: 1000, int: true, label: L('Products in the batch', '批量套数') }),
          ),
          sel(
            'dest',
            L('Destination', '目的地'),
            Object.entries(DESTS).map(([k, v]) => [k, Lo(v)]),
          ),
          sel(
            'mode',
            L('Freight', '运输'),
            Object.entries(MODES)
              .filter(([k]) => LANES[st.dest][k])
              .map(([k, v]) => [k, Lo(v)]),
          ),
        ],
        (ui.fresh ? 70 : 40) + two.length * 48,
        41,
      ),
    ];
  const fly = st.battery === 'new' && st.stage < 3,
    none = !anyPart();
  const right = [
    h('h2', null, L('Parts of the product', '产品包含')),
    ...stack(
      'b',
      [
        chk('sheet', 'Sheet metal parts', '钣金件'),
        chk('cnc', 'CNC parts', 'CNC 件'),
        st.sheet || st.cnc ? chk('finish', 'Surface finish', '表面处理') : null,
        st.sheet || st.cnc ? chk('cosmetic', 'Visible surfaces must match, without marks', '外观面要颜色一致、没有痕迹') : null,
        st.sheet || st.cnc
          ? field(
              L('Pieces of the same metal part in one product', '一套里同一种金属件有几件'),
              numField('per', st.per, (v) => set('per', v), {
                min: 1,
                max: 200,
                int: true,
                label: L('Pieces of the same metal part in one product', '一套里同一种金属件有几件'),
              }),
            )
          : null,
        chk('mold', 'Molded plastic parts', '注塑件'),
        chk('print', '3D printed parts', '3D 打印件'),
        ...MORE.filter((x) => st[x[0]]).map((x) => chk(...x)),
        chk('pcb', 'Circuit board', '电路板'),
        st.pcb ? chk('longParts', 'Electronic parts that are not in stock', '有非现货的电子元件') : null,
        st.pcb
          ? sel('radio', L('Radio', '无线'), [
              ['none', L('None', '没有')],
              ['module', L('Certified module', '已认证的模块')],
              ['own', L('Own design', '自己设计')],
            ])
          : null,
        st.pcb ? chk('cert', 'Approval tests, US or EU', '美国或欧洲的认证测试') : null,
        sel('battery', L('Lithium battery', '锂电池'), [
          ['none', L('None', '没有')],
          ['tested', L('Has a UN 38.3 report', '已有 UN 38.3 报告')],
          ['new', L('No report yet', '还没有报告')],
        ]),
        chk('assy', 'Assembly in China', '在中国组装'),
        chk('pack', 'Printed packaging', '印刷包装'),
        chk('inspect', 'Inspection before shipment', '出货前验货'),
      ],
      fly || none ? 130 : 40,
      41,
      'r',
    ),
    none ? h('div', { class: 'msg', style: 'margin-top:12px' }, L('Choose at least one kind of part.', '请至少选一种零件。')) : null,
    fly
      ? h(
          'div',
          { class: 'msg', style: 'margin-top:12px' },
          L(
            'A prototype with an untested battery may fly on cargo aircraft only, and only with an approval. Send it without the battery, or ask the courier. ',
            '电池没做过测试的样品，只能走全货机，并且要事先批准。可以不带电池寄，或先问快递公司。',
          ),
          link(SRC.cfr.u, Lo(SRC.cfr.n)),
        )
      : null,
  ];
  return panels('c2', 'p0', [
    { tab: L('Dates', '日期'), body: left },
    { tab: L('Product', '产品'), body: right },
  ]);
}

/* ---------- step 2 ---------- */
const headline = (q) =>
  q.slack >= 0 ? L(`${span(q.slack)} in hand`, `余 ${span(q.slack)}`) : L(`${span(-q.slack)} late`, `晚 ${span(-q.slack)}`);
function summary(X) {
  const row = (q, m) =>
    h(
      'tr',
      {
        class: 'pick' + (ui.margin === m ? ' on' : ''),
        onclick: () => {
          ui.margin = m;
          keep();
          redraw();
        },
      },
      h(
        'td',
        null,
        h(
          'button',
          { type: 'button', 'data-k': 'mg' + m, 'aria-pressed': String(ui.margin === m) },
          m ? L('With margin', '留余量') : L('Typical', '通常'),
        ),
      ),
      h('td', null, fmt(q.finish)),
      h('td', null, headline(q)),
      h('td', null, fmt(q.latest), q.latest < day(today()) ? h('span', { class: 'grey' }, L(', past', '，已过')) : ''),
    );
  return h(
    'table',
    null,
    h(
      'thead',
      null,
      h(
        'tr',
        null,
        h('th', null, L('Durations', '工期')),
        h('th', null, L('Arrival', '到货')),
        h('th', null, narrow() ? L('Result', '结果') : L(`Against ${fmt(X.typ.need)}`, `和 ${fmt(X.typ.need)} 比`)),
        h('th', null, L('Latest start', '最晚开始')),
      ),
    ),
    h('tbody', null, row(X.typ, false), row(X.mar, true)),
    narrow() && innerHeight < 760
      ? null
      : h(
          'tbody',
          null,
          h(
            'tr',
            null,
            h(
              'td',
              { colspan: 4, class: 'tiny', style: 'border-bottom:0;padding-top:6px' },
              L(
                'With margin: one reserve for the whole plan, kept near the end, and a slower recovery after New Year.',
                '留余量：整份计划加一笔备用时间，放在后段，春节后的恢复也算得更慢。',
              ),
            ),
          ),
        ),
  );
}
const cur = () => plan(S(), get, ui.margin),
  when = (q, t) => (ui.dir === 'fwd' ? [t.es, t.ef] : [t.ls, t.lf]),
  order = (q) => q.tasks.filter((t) => t.len > 0).sort((a, b) => when(q, a)[0] - when(q, b)[0] || when(q, a)[1] - when(q, b)[1]);
function chart(q, rows) {
  const all = q.tasks.map((t) => when(q, t)),
    a = Math.min(...all.map((x) => x[0]), ui.dir === 'fwd' ? q.start : Infinity),
    b = Math.max(...all.map((x) => x[1]), q.need) + 3,
    W = b - a,
    X = (n) => ((n - a) / W) * 100;
  const bands = [];
  for (const y in LNY) {
    const c = day(LNY[y]),
      s = c - get('cnyBefore', 1),
      e = c + get('cnyAfter', 1) + 1;
    if (e > a && s < b) bands.push([Math.max(a, s), Math.min(b, e), y]);
  }
  const ticks = [];
  for (let d = new Date(a * 864e5), y = d.getUTCFullYear(), m = d.getUTCMonth() + 1; ;) {
    if (m > 11) {
      m = 0;
      y++;
    }
    const n = Date.UTC(y, m, 1) / 864e5;
    if (n >= b) break;
    ticks.push([n, m, y]);
    m++;
  }
  const step = Math.max(1, Math.ceil(ticks.length / (narrow() ? 5 : 9)));
  const back = () =>
    h(
      'svg:svg',
      {
        viewBox: '0 0 100 10',
        preserveAspectRatio: 'none',
        style: 'position:absolute;inset:0;width:100%;height:100%',
        'aria-hidden': 'true',
      },
      bands.map(([s, e]) => h('svg:rect', { x: X(s), y: 0, width: X(e) - X(s), height: 10, fill: '#e4e7ea' })),
      h('svg:rect', { x: X(q.need + 1) - 0.12, y: 0, width: 0.24, height: 10, fill: '#14181d' }),
    );
  const lane = (t) => {
    const [s, e] = when(q, t);
    return h(
      'div',
      { style: 'position:relative;height:100%;min-height:22px', title: `${nameOf(t)}: ${fmt(s)} – ${fmt(e)}` },
      back(),
      h(
        'svg:svg',
        {
          viewBox: '0 0 100 10',
          preserveAspectRatio: 'none',
          style: 'position:absolute;left:0;right:0;top:50%;height:10px;width:100%;margin-top:-5px',
          role: 'img',
          'aria-label': `${fmt(s)} – ${fmt(e)}`,
        },
        h('svg:rect', { x: X(s), y: 0, width: Math.max(0.35, X(e + 1) - X(s)), height: 10, fill: t.crit ? '#14181d' : '#9aa2aa' }),
      ),
    );
  };
  const head = h(
    'div',
    { style: 'position:relative;height:18px' },
    ticks
      .filter((_, i) => i % step === 0)
      .map(([n, m, y]) =>
        X(n) > (narrow() ? 85 : 89)
          ? null
          : h('span', { style: `position:absolute;left:${X(n)}%;white-space:nowrap` }, m === 0 ? y : lang === 'zh' ? `${m + 1}月` : MON[m]),
      ),
  );
  void rows;
  return { lane, head };
}
function step2() {
  if (!ready()) return notReady();
  const two = twinLines(),
    X = T(),
    q = cur(),
    list = order(q),
    tall = innerHeight > 760,
    rh = tall ? 31 : 28;
  const pg = paged('plan', list, ((n) => (list.length <= n ? n : n - 1))(fitRows((narrow() ? 285 : 228) + two.length * 44, rh, 'l', 3))),
    C = chart(q, pg.rows),
    pad = 'padding-top:4px;padding-bottom:4px;';
  const bar = h(
    'div',
    { style: 'display:flex;gap:10px 30px;flex-wrap:wrap;justify-content:space-between;margin:14px 0 4px' },
    seg(
      'dir',
      ui.dir,
      narrow()
        ? [
            ['fwd', L('From the start', '从开始日排')],
            ['back', L('Back from the end', '从到货日倒推')],
          ]
        : [
            ['fwd', L('From the start date', '从开始日往后排')],
            ['back', L('Back from the needed date', '从到货日往回推')],
          ],
      (v) => {
        ui.dir = v;
        setPage('plan', 0);
        setPage('planc', 0);
        keep();
      },
      L('Direction', '方向'),
    ),
    narrow()
      ? null
      : h(
          'span',
          { class: 'tiny', style: 'align-self:center' },
          L(
            'Black: sets the arrival date. Grey: has time to spare. Shaded: factories closed for New Year. Line: date needed.',
            '黑色：决定到货日。灰色：有富余。底色：春节停工。竖线：需要的日期。',
          ),
        ),
  );
  const dates = (t) => {
    const [s, e] = when(q, t),
      past = s < day(today());
    return [h('td', { class: 'nw' + (past ? ' b' : ''), style: pad }, fmt(s)), h('td', { class: 'nw', style: pad }, fmt(e))];
  };
  const tbl = (withBars) =>
    h(
      'table',
      { style: 'font-size:14.4px' },
      h(
        'thead',
        null,
        h(
          'tr',
          null,
          h('th', { style: withBars ? 'width:25%' : null }, L('Step', '步骤')),
          h('th', null, L('Start', '开始')),
          h('th', null, L('End', '结束')),
          h('th', { class: 'r nw' }, narrow() ? L('Days', '天数') : L('Calendar days', '自然日')),
          withBars ? h('th', { style: 'width:42%;padding-left:10px;padding-bottom:4px' }, C.head) : null,
        ),
      ),
      h(
        'tbody',
        null,
        pg.rows.map((t) =>
          h(
            'tr',
            null,
            h('td', { class: t.crit ? 'b' : '', style: pad }, nameOf(t)),
            dates(t),
            h(
              'td',
              { class: 'r', style: pad, title: L('Calendar days, weekends and holidays included', '自然日，含周末和假期') },
              when(q, t)[1] - when(q, t)[0] + 1,
            ),
            withBars ? h('td', { style: 'padding:0 0 0 10px;height:1px' }, C.lane(t)) : null,
          ),
        ),
      ),
    );
  const note =
    ui.dir === 'back' && q.latest < day(today())
      ? h(
          'p',
          { class: 'msg', style: 'padding:7px 0;border-top:0' },
          L(
            `The first step had to start by ${fmt(q.latest)}. See step 3 for ways to save time.`,
            `第一步最晚要在 ${fmt(q.latest)} 开始，已经过了。第 3 步列出了能省时间的办法。`,
          ),
        )
      : null;
  if (!narrow())
    return h(
      'div',
      { class: 'panel', style: 'height:100%' },
      two,
      h('h2', null, L('Plan', '计划')),
      summary(X),
      bar,
      note,
      tbl(true),
      pg.bar,
    );
  const cg = paged('planc', list, ((n) => (list.length <= n ? n : Math.max(1, n - 1)))(fitRows(150, 28, 'r'))),
    bars = h(
      'div',
      null,
      h('div', { class: 'tiny', style: 'border-bottom:1px solid var(--ink)' }, C.head),
      cg.rows.map((t) =>
        h(
          'div',
          {
            style:
              'border-bottom:1px solid var(--line);display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.5fr);gap:8px;align-items:stretch;font-size:13.4px;min-height:27px',
          },
          h('span', { style: 'align-self:center;line-height:1.25;padding:3px 0', class: t.crit ? 'b' : '' }, nameOf(t)),
          C.lane(t),
        ),
      ),
    );
  return panels('c2', 'p1', [
    { tab: L('Dates', '日期'), body: [two, summary(X), bar, tbl(false), pg.bar] },
    {
      tab: L('Chart', '图'),
      body: [
        h(
          'p',
          { class: 'tiny', style: 'margin-bottom:8px' },
          L(
            'Black: sets the arrival date. Shaded: New Year closing. Line: date needed.',
            '黑色：决定到货日。底色：春节停工。竖线：需要的日期。',
          ),
        ),
        chartOnly(q, bars),
        cg.bar,
      ],
    },
  ]);
}
function chartOnly(q, bars) {
  const g = bars.firstChild;
  g.replaceChildren(h('div', { style: 'margin-left:40%;padding-left:5px' }, ...g.childNodes));
  return bars;
}

/* ---------- step 3 ---------- */
function choices() {
  const base = cur().finish;
  return changes(S())
    .map((x) => ({ ...x, name: Lo(x.name), risk: Lo(x.risk), gain: base - plan({ ...S(), ...x.patch }, get, ui.margin).finish }))
    .sort((a, b) => b.gain - a.gain);
}
function step3() {
  if (!ready()) return notReady();
  const X = T(),
    q = cur(),
    list = choices(),
    tall = innerHeight > 760,
    pg = paged('ch', list, ((n) => (list.length <= n ? n : Math.max(1, n - 1)))(fitRows(narrow() ? 150 : 170, tall ? 56 : 50)));
  const sign = (g) =>
    g === 0 ? L('No change', '不变') : g > 0 ? L(`${span(g)} earlier`, `早 ${span(g)}`) : L(`${span(-g)} later`, `晚 ${span(-g)}`);
  const left = [
    h('h2', null, L('Changes and their effect', '改一项，差几天')),
    h(
      'p',
      { class: 'small', style: 'margin-bottom:6px' },
      L(
        `Now: arrival on ${fmt(q.finish)}, ${headline(q)}, ${ui.margin ? 'with margin' : 'typical durations'}.`,
        `现在：${fmt(q.finish)} 到货，${headline(q)}，按${ui.margin ? '留余量的' : '通常的'}工期。`,
      ),
    ),
    h(
      'table',
      null,
      h('thead', null, h('tr', null, h('th', null, L('Change', '改动')), h('th', null, L('Arrival', '到货')), h('th', null, ''))),
      h(
        'tbody',
        null,
        pg.rows.map((x) =>
          h(
            'tr',
            null,
            h('td', null, x.name, x.risk ? h('div', { class: 'tiny' }, x.risk) : null),
            h('td', { class: 'nw' + (x.gain > 0 ? ' b' : '') }, sign(x.gain)),
            h(
              'td',
              { class: 'r' },
              act('u' + x.id, x.patch[x.id] === false ? L('Undo', '撤销') : L('Use', '采用'), () => {
                Object.assign(st, x.patch);
                keep();
                redraw();
              }),
            ),
          ),
        ),
      ),
    ),
    pg.bar,
  ];
  const need = [
    ['payP1', 'Prototype order and payment', '下样品单并付款'],
    ['payP' + st.rounds, 'Last prototype order', '下最后一轮样品单'],
    ['payM', 'Mold order', '下模具单'],
    ['payB', 'Batch deposit', '付批量定金'],
    ['parts', 'Electronic parts order', '订电子元件'],
    ['packS', 'Packaging artwork', '包装设计稿'],
    ['cert', 'Prototypes to the test lab', '样品送认证'],
    ['un383', 'Batteries to the test lab', '电池送检'],
    ['inspect', 'Batch ready for inspection', '批量做完，可以验货'],
    ['freight', 'Goods handed to the carrier', '货交给承运人'],
  ]
    .filter((r, i, a) => q.by[r[0]] && a.findIndex((z) => z[0] === r[0]) === i)
    .sort((a, b) => X.mar.by[a[0]].ls - X.mar.by[b[0]].ls);
  const kp = paged('key', need, ((n) => (need.length <= n ? n : Math.max(1, n - 1)))(fitRows(narrow() ? 110 : 120, tall ? 36 : 32, 'r'))),
    late = (n) => (n < day(today()) ? h('span', { class: 'b' }, fmt(n)) : fmt(n));
  const right = [
    h('h2', null, L('Latest dates', '最晚日期')),
    h(
      'p',
      { class: 'small', style: 'margin-bottom:6px' },
      L(`To arrive by ${fmt(q.need)}. Bold dates have passed.`, `要在 ${fmt(q.need)} 前到货。粗体表示已经过了。`),
    ),
    h(
      'table',
      null,
      h(
        'thead',
        null,
        h('tr', null, h('th', null, L('Step', '步骤')), h('th', null, L('Typical', '通常')), h('th', null, L('With margin', '留余量'))),
      ),
      h(
        'tbody',
        null,
        kp.rows.map((r) =>
          h(
            'tr',
            null,
            h('td', null, L(r[1], r[2])),
            h('td', { class: 'nw' }, late(X.typ.by[r[0]].ls)),
            h('td', { class: 'nw' }, late(X.mar.by[r[0]].ls)),
          ),
        ),
      ),
    ),
    kp.bar,
    closing(q),
  ];
  return panels('c21', 'p2', [
    { tab: L('Changes', '改动'), body: left },
    { tab: L('Latest dates', '最晚日期'), body: right },
  ]);
}
function closing(q) {
  const y = Object.keys(LNY).find((k) => {
    const c = day(LNY[k]) + get('cnyAfter', 1);
    return c >= q.start && c - get('cnyAfter', 1) - get('cnyBefore', 1) <= Math.max(q.finish, q.need);
  });
  const c = y && day(LNY[y]);
  return h(
    'p',
    { class: 'small', style: 'padding-top:12px' },
    y
      ? L(
          `New Year ${y}: factories are taken as closed from ${fmt(c - get('cnyBefore', 1))} to ${fmt(c + get('cnyAfter', 1))}. Ask each supplier for its own dates. `,
          `${y} 年春节：按 ${fmt(c - get('cnyBefore', 1))} 到 ${fmt(c + get('cnyAfter', 1))} 停工计算，请向每家供应商问清日期。`,
        )
      : null,
    L('Not counted: contract, freight booking, a failed test, a customs check.', '没有计入：签合同、订舱、测试不过重来、海关查验。'),
  );
}

/* ---------- step 4 ---------- */
const PARTS = () => [
  ['all', 'Whole product', '整个产品'],
  ...(st.sheet || st.cnc ? [['metal', 'Metal parts', '金属件']] : []),
  ...(st.pcb ? [['pcb', 'Circuit boards', '电路板']] : []),
  ...(st.mold || st.print ? [['plastic', 'Plastic parts', '塑料件']] : []),
  ...(st.pack ? [['pack', 'Packaging', '包装']] : []),
];
const tag = (s) => {
  let x = 5381;
  for (const c of s) x = (x * 33 + c.codePointAt(0)) >>> 0;
  return x.toString(36);
};
const fold = (s) => {
  const out = [];
  let line = '',
    n = 0;
  for (const c of s) {
    const b = new TextEncoder().encode(c).length;
    if (n + b > 73) {
      out.push(line);
      line = ' ' + c;
      n = 1 + b;
    } else {
      line += c;
      n += b;
    }
  }
  out.push(line);
  return out.join('\r\n');
};
const message = (l) =>
  supplierMessage(
    st,
    cur(),
    ui.dir,
    PARTS().find((p) => p[0] === ui.to),
    day(today()),
    l,
  );
export function ics(q) {
  const esc = (s) => s.replace(/([\\;,])/g, '\\$1').replace(/\n/g, '\\n'),
    d = (n) => iso(n).replace(/-/g, ''),
    now = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z',
    pre = st.name ? st.name + ': ' : '',
    o = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Ruan//Delivery date planner//EN',
      'CALSCALE:GREGORIAN',
      'X-WR-CALNAME:' + esc(st.name || L('Delivery plan', '交付计划')),
    ];
  const ev = (id, s, e, t) =>
    o.push(
      'BEGIN:VEVENT',
      `UID:${id}-${st.id}-${tag(st.name)}@plan.local`,
      'DTSTAMP:' + now,
      'DTSTART;VALUE=DATE:' + d(s),
      'DTEND;VALUE=DATE:' + d(e + 1),
      'SUMMARY:' + esc(pre + t),
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
    );
  for (const t of order(q)) ev(t.id, ...when(q, t), nameOf(t));
  ev('need', q.need, q.need, L('Goods needed', '需要到货'));
  o.push('END:VCALENDAR');
  return o.map(fold).join('\r\n') + '\r\n';
}
const file = (x) => (st.name || 'delivery-plan').replace(/[\\/:*?"<>|]/g, '-') + x;
function rowsOut() {
  const q = cur();
  return [
    [L('Step', '步骤'), L('Start', '开始'), L('End', '结束'), L('Calendar days', '自然日'), L('Sets the arrival date', '决定到货日')],
    ...order(q).map((t) => [
      nameOf(t),
      iso(when(q, t)[0]),
      iso(when(q, t)[1]),
      when(q, t)[1] - when(q, t)[0] + 1,
      t.crit ? L('Yes', '是') : '',
    ]),
  ];
}
const srcText = (id) =>
  over[id]
    ? L('Yours', '您填的')
    : [DUR[id][6] && !DUR[id][8] ? '' : L('Guess', '猜测'), ...(DUR[id][6] || []).map((k) => SRC[k].u)].filter(Boolean).join(' ');
const KIND = (k) =>
  ({
    cn: L('factory days', '工厂工作日'),
    desk: L('office days in China', '中国办公日'),
    bank: L('bank days in China', '中国银行工作日'),
    own: L('working days', '工作日'),
    day: L('calendar days', '自然日'),
    week: L('weekdays', '周一到周五'),
    '%': '%',
  })[k];
const overview = () => {
  const X = T();
  return [
    [L('Goods needed by', '需要到货'), iso(X.typ.need)],
    [L('Start', '开始'), iso(X.typ.start)],
    [L('Arrival, typical', '到货，通常'), iso(X.typ.finish)],
    [L('Arrival, with margin', '到货，留余量'), iso(X.mar.finish)],
    [L('Latest start, typical', '最晚开始，通常'), iso(X.typ.latest)],
    [L('Latest start, with margin', '最晚开始，留余量'), iso(X.mar.latest)],
    [
      L('Table below', '下表'),
      `${ui.margin ? L('with margin', '留余量') : L('typical', '通常')}, ${ui.dir === 'fwd' ? L('from the start date', '从开始日往后排') : L('back from the needed date', '从到货日往回推')}`,
    ],
  ];
};
const daysOut = () => [
  [
    L('Duration', '工期'),
    L('Short', '短'),
    L('Typical', '通常'),
    L('Long', '长'),
    L('Unit', '单位'),
    L('Source', '来源'),
    L('Page date', '页面日期'),
    L('Read', '读取日期'),
  ],
  ...Object.keys(DUR).map((id) => [
    Lo(DUR[id][1]),
    get(id, 0),
    get(id, 1),
    get(id, 2),
    KIND(DUR[id][2]),
    srcText(id),
    over[id] ? '' : (DUR[id][6] || []).map((k) => SRC[k].d || L('not given', '未注明')).join(' '),
    DUR[id][6] && !over[id] ? READ : '',
  ]),
];
function fillPrint() {
  if (!ready())
    return $('#print').replaceChildren(
      h('p', null, L('Choose at least one part of the product in step 1.', '请在第 1 步至少选一种零件。')),
    );
  const tb = (rows, head = true) =>
      h(
        'table',
        null,
        h(
          'tbody',
          null,
          rows.map((r, i) =>
            h(
              'tr',
              { class: head && !i ? 'sum' : null },
              r.map((c) => h('td', null, c)),
            ),
          ),
        ),
      ),
    used = new Set(cur().tasks.flatMap(idsOf));
  $('#print').replaceChildren(
    h('h1', null, st.name || L('Delivery plan', '交付计划')),
    h(
      'p',
      { class: 'small' },
      L('Planned from published durations. Not a promise from a factory. ', '按公开工期排的计划，不是工厂的承诺。') + today(),
    ),
    tb(overview(), false),
    h('h2', null, L('Steps', '步骤')),
    tb(rowsOut()),
    h('h2', null, L('Durations used', '采用的工期')),
    tb([
      [L('Duration', '工期'), L('Short / typical / long', '短 / 通常 / 长'), L('Source', '来源')],
      ...Object.keys(DUR)
        .filter((id) => used.has(id))
        .map((id) => [Lo(DUR[id][1]), `${get(id, 0)} / ${get(id, 1)} / ${get(id, 2)} ${KIND(DUR[id][2])}`, srcText(id)]),
    ]),
    h('h2', null, L('Message to the supplier', '给供应商的消息')),
    h('pre', null, message(ui.lang)),
  );
}
addEventListener('beforeprint', fillPrint); // the browser's own print command gives the current plan too
const printAll = () => {
  fillPrint();
  window.print();
};
function step4() {
  if (!ready()) return notReady();
  const q = cur(),
    P = PARTS();
  if (!P.some((p) => p[0] === ui.to)) ui.to = 'all';
  const left = [
    h(
      'div',
      { style: 'display:flex;justify-content:space-between;align-items:baseline;gap:6px 14px;flex-wrap:wrap' },
      h('h2', null, L('Message to the supplier', '给供应商的消息')),
      seg(
        'ml',
        ui.lang,
        [
          ['en', 'English'],
          ['zh', '中文'],
        ],
        (v) => {
          ui.lang = v;
        },
        L('Language', '语言'),
      ),
    ),
    field(
      L('This supplier makes', '这家供应商做'),
      pick(
        'to',
        ui.to,
        P.map((p) => [p[0], L(p[1], p[2])]),
        (v) => {
          ui.to = v;
        },
        { 'aria-label': L('This supplier makes', '这家供应商做') },
      ),
    ),
    h('div', { style: 'height:10px' }),
    h(
      'div',
      { style: 'flex:1 1 0;min-height:0;padding-bottom:4px' },
      h('textarea', { readonly: true, 'data-k': 'msg', 'aria-label': L('Message', '消息'), value: message(ui.lang) }),
    ),
  ];
  const right = [
    h('h2', null, L('Copies', '导出')),
    h(
      'p',
      { class: 'small', style: 'margin-bottom:12px' },
      L(
        `All copies use the ${ui.margin ? 'plan with margin' : 'typical plan'}, ${ui.dir === 'fwd' ? 'from the start date' : 'counted back from the needed date'}. Step 2 changes this.`,
        `导出的是${ui.margin ? '留余量' : '通常工期'}的计划，${ui.dir === 'fwd' ? '从开始日往后排' : '从到货日往回推'}。在第 2 步可以改。`,
      ),
    ),
    h(
      'div',
      { style: 'display:grid;gap:14px;justify-items:start', class: 'acts' },
      h(
        'button',
        { type: 'button', class: 'btn ink', 'data-k': 'cp', onclick: () => copy(message(ui.lang)) },
        L('Copy the message', '复制消息'),
      ),
      act('ic', L('Calendar file for Google, Outlook, Apple', '日历文件，Google、Outlook、苹果都能用'), () =>
        download(file('.ics'), ics(cur()), 'text/calendar'),
      ),
      act('cs', L('Table, CSV', '表格 CSV'), () =>
        download(file('.csv'), csv([...overview(), [], ...rowsOut(), [], ...daysOut()]), 'text/csv'),
      ),
      act('pr', L('Print or save as PDF', '打印或存成 PDF'), printAll),
      act('ai', L('Copy for AI', '复制给 AI'), copyForAI),
      act('sv', L('Save the project', '保存项目'), saveProject),
      act('op', L('Open a project', '打开项目'), pickProject),
      act('nw', L('Clear and start again', '清空重来'), () => {
        if (
          !confirm(
            L(
              'Clear this plan and the durations you changed? This cannot be undone. Save the project first if you need it.',
              '清空这份计划和您改过的工期？清空后不能恢复，需要的话请先保存。',
            ),
          )
        )
          return;
        setRecord(null);
        touched.clear();
        touch();
        Object.assign(st, clean(null));
        for (const k in over) delete over[k];
        store.set('ruan-plan-days', over);
        Object.assign(ui, view(null));
        keep();
        ui.cur = 0;
        redraw();
      }),
    ),
    q.latest < day(today()) && ui.dir === 'back'
      ? h(
          'p',
          { class: 'small', style: 'padding-top:14px' },
          L(
            'The latest dates of this plan have passed, so the message uses the plan from the start date.',
            '最晚日期已经过了，所以消息里用的是从开始日往后排的日期。',
          ),
        )
      : null,
  ];
  return panels('c21', 'p3', [
    { tab: L('Message', '消息'), body: left },
    { tab: L('Copies', '导出'), body: right },
  ]);
}
// The project record that was opened. Its other content is kept when the page saves.
const touched = new Set(store.get('ruan-plan-set') || []),
  touch = (...k) => {
    k.forEach((x) => touched.add(x));
    store.set('ruan-plan-set', [...touched]);
  };
addEventListener(
  'change',
  (e) => {
    const k = e.target?.dataset?.k;
    if (k) touch(k);
  },
  true,
);
addEventListener(
  'kept',
  (e) => {
    const k = e.target?.dataset?.k;
    if (unset().includes(k)) {
      touch(k);
      redraw();
    }
  },
  true,
); // what a person chose here
// Order values that nobody chose: not changed on this page and not stated in the opened project.
const SAID = {
  need: ['needed_by', (q) => q.needed_by],
  qty: ['quantity', (q) => q.quantity],
  dest: ['destination', (q) => q.destination],
  mode: ['freight_mode', (q) => q.freight_mode],
  rounds: ['prototype_rounds', (q) => q.prototype_rounds],
};
let stated = new Set(store.get('ruan-plan-stated') || []);
const unset = () => Object.keys(SAID).filter((k) => !touched.has(k) && !stated.has(k) && !(k === 'rounds' && st.stage >= 3));
const twinLines = () => {
  const l = pageTwins(record, ready() ? planRequest(st, over) : {}, touched.has('dest'));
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
let record = store.get('ruan-plan-project');
const setRecord = (p) => {
    record = p;
    store.set('ruan-plan-project', p);
  },
  setDays = (o) => {
    for (const k in over) delete over[k];
    Object.assign(over, o);
    store.set('ruan-plan-days', over);
  };
connect({
  page: 'schedule',
  fn: 'plan_schedule',
  request: () => (ready() ? planRequest(st, over) : null),
  empty: {
    en: 'No parts chosen. Choose them on the page, or call ruanTools.run("plan_schedule", request).',
    zh: '还没有选零件。请在页面上选，或调用 ruanTools.run("plan_schedule", request)。',
  },
  twins: (q) => pageTwins(record, q, touched.has('dest')),
  defaults: () =>
    unset().map((k) => ({
      pointer: '/' + SAID[k][0],
      value: SAID[k][1](planRequest(st, over)),
      detail: { en: 'Default value of the page. Nobody chose it.', zh: '网页的默认值，没有人选过。' },
    })),
  save(quiet) {
    if (!ready()) return record ? { project: record } : null;
    const W = planToProject(record, planRequest(st, over), {
        day: today(),
        view: { margin: ui.margin, dir: ui.dir },
        assumed: [
          ['need', 'needed_by'],
          ['qty', 'quantity_batch'],
          ['dest', 'delivery_country'],
          ['mode', 'freight_mode'],
          ['rounds', 'prototype_rounds'],
        ]
          .filter((x) => !touched.has(x[0]))
          .map((x) => x[1]),
      }),
      X = T(),
      e = { at: today(), action: 'schedule_calculated', ref: `arrival ${iso(X.typ.finish)}, with reserve ${iso(X.mar.finish)}` },
      was = (W.project.events ||= []).at(-1);
    if (was?.ref !== e.ref) W.project.events.push(e);
    if (!quiet) setRecord(W.project);
    const list = W.kept.map((k) => `${k.line_id} (${k.record})`).join(', ');
    return {
      project: W.project,
      note: list
        ? L(
            `These settled lines differ from the page and stay as they are: ${list}. To change one, edit it in project.json.`,
            `这几行已定，和页面上的不一样，保持原样：${list}。要改请直接改 project.json 里的那一行。`,
          )
        : W.assumed.length
          ? L(
              `Saved as assumptions, because you did not choose them here: ${names(W.assumed)}.`,
              `这几项您没有选过，只按假设存：${names(W.assumed)}。`,
            )
          : '',
    };
  },
  // files that this page saved before there were projects
  old(j) {
    if (!j || typeof j.plan !== 'object' || !j.plan) return null;
    const c = clean(j.plan),
      days = {};
    let odd = Object.keys(BLANK).filter((k) => k in j.plan && k !== 'more' && j.plan[k] !== c[k]).length;
    for (const [k, v] of Object.entries(j.days || {}))
      if (DUR[k] && Array.isArray(v) && v.length === 3 && v.every((x, i) => x >= 0 && x <= 400 && (!i || x >= v[i - 1]))) days[k] = v;
      else odd++;
    Object.assign(st, c);
    setDays(days);
    setRecord(null);
    touch('need', 'qty', 'dest', 'mode', 'rounds');
    Object.assign(ui, view(j.view));
    keep();
    ui.cur = 0;
    toast(
      odd
        ? L(
            `Plan opened. ${odd} ${odd === 1 ? 'value was' : 'values were'} not usable and got replaced. Please check step 1.`,
            `已打开。有 ${odd} 个数值不能用，已换成别的，请看一下第 1 步。`,
          )
        : L('Plan opened', '已打开'),
      odd ? 9000 : 2600,
    );
    redraw();
    return { status: 'ok' };
  },
  async open(R) {
    const { request, view: v, guessed } = planFromRecord(R),
      { state, over: days, odd } = planState(request),
      base = {
        ...BLANK,
        id: '',
        sheet: false,
        pcb: false,
        finish: false,
        assy: false,
        pack: false,
        inspect: false,
        cert: false,
        longParts: false,
      };
    Object.assign(st, clean({ ...base, ...state }));
    setDays(days);
    setRecord(R);
    touched.clear();
    touch();
    stated = new Set(Object.keys(SAID).filter((k) => state[k] != null && !guessed.includes(SAID[k][0])));
    store.set('ruan-plan-stated', [...stated]);
    Object.assign(ui, view(v));
    keep();
    ui.cur = 0;
    redraw();
    const miss = [
      ['start', L('start date', '开始日期')],
      ['need', L('date needed', '需要的日期')],
      ['qty', L('quantity', '数量')],
      ['dest', L('destination', '目的地')],
      ['mode', L('freight', '运输')],
    ]
      .filter((x) => state[x[0]] == null && !odd.some((e) => e.pointer.startsWith('/' + SAID[x[0]]?.[0])))
      .map((x) => x[1]);
    return [
      miss.length ? L(`Not in the project, please set here: ${miss.join(', ')}.`, `项目里没有，请在这里填：${miss.join('、')}。`) : '',
      odd.length
        ? L(`Not clear enough to use, please choose here: ${oddNames(odd, 'en')}.`, `写得不够明确，请在页面上选：${oddNames(odd, 'zh')}。`)
        : '',
    ]
      .filter(Boolean)
      .join(' ');
  },
});

/* ---------- durations ---------- */
let back = 0;
const open = (v) => {
  if (ui.cur >= 0) back = ui.cur;
  ui.cur = v;
  redraw();
};
function durations() {
  const list = Object.keys(DUR).filter((k) => DUR[k][0] === ui.tab),
    pg = paged('d' + ui.tab, list, fitRows(narrow() ? 130 : 140, narrow() ? 100 : 42));
  const put = (id, lv, v) => {
      const a = [0, 1, 2].map((i) => get(id, i));
      a[lv] = v;
      for (let i = lv - 1; i >= 0; i--) a[i] = Math.min(a[i], a[i + 1]);
      for (let i = lv + 1; i < 3; i++) a[i] = Math.max(a[i], a[i - 1]);
      const d = DUR[id].slice(3, 6);
      if (a.every((x, i) => x === d[i])) delete over[id];
      else over[id] = a;
      store.set('ruan-plan-days', over);
    },
    one = (id) => DUR[id][0] === 'cny'; // New Year rows: one value for each plan
  const inp = (id, lv) =>
    numField(
      id + lv,
      get(id, lv),
      (v) => {
        if (one(id)) {
          const a = [1, 1, 2].map((i) => get(id, i));
          a[lv] = v;
          if (lv === 1) a[0] = v;
          if (a[1] === DUR[id][4] && a[2] === DUR[id][5]) delete over[id];
          else over[id] = a;
          store.set('ruan-plan-days', over);
        } else put(id, lv, v);
      },
      { min: id === 'slowPace' ? 10 : 0, max: id === 'slowPace' ? 100 : 400, int: true, w: 48, label: Lo(DUR[id][1]) },
    );
  const src = (id) =>
    over[id]
      ? h(
          'button',
          {
            type: 'button',
            class: 't',
            'data-k': 'x' + id,
            onclick: () => {
              delete over[id];
              store.set('ruan-plan-days', over);
              redraw();
            },
          },
          L('Yours. Restore the default', '您填的，恢复默认'),
        )
      : [
          !DUR[id][6] || DUR[id][8] ? h('span', { class: 'b' }, L('Guess. ', '猜测。')) : null,
          (DUR[id][6] || []).map((k, i) => [
            i ? ', ' : '',
            link(SRC[k].u, Lo(SRC[k].n)),
            h('span', { class: 'grey' }, ' ' + (SRC[k].d || L('no date', '无日期'))),
          ]),
        ];
  const vals = (id) => (one(id) ? [inp(id, 1), inp(id, 2)] : [0, 1, 2].map((i) => inp(id, i)));
  const body = narrow()
    ? pg.rows.map((id) =>
        h(
          'div',
          { style: 'border-bottom:1px solid var(--line);padding:5px 0 7px' },
          h('div', null, Lo(DUR[id][1])),
          h('div', { style: 'display:flex;gap:10px;align-items:center' }, vals(id), h('span', { class: 'tiny' }, KIND(DUR[id][2]))),
          h('div', { class: 'tiny' }, src(id)),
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
            h('th', null, L('Duration', '工期')),
            ui.tab === 'cny'
              ? [L('Typical', '通常'), L('With margin', '留余量')].map((x) => h('th', { class: 'r' }, x))
              : [L('Short', '短'), L('Typical', '通常'), L('Long', '长')].map((x) => h('th', { class: 'r' }, x)),
            h('th', null, L('Unit', '单位')),
            h('th', { style: 'width:42%' }, L('Source and page date', '来源和页面日期')),
          ),
        ),
        h(
          'tbody',
          null,
          pg.rows.map((id) =>
            h(
              'tr',
              null,
              h('td', null, Lo(DUR[id][1])),
              [].concat(vals(id)).map((x) => h('td', { class: 'r', style: 'padding-top:2px;padding-bottom:2px' }, x)),
              h('td', { class: 'nw' }, KIND(DUR[id][2])),
              h(
                'td',
                { class: 'small', style: 'color:var(--ink)' },
                src(id),
                DUR[id][7] && !over[id] ? h('div', { class: 'grey' }, Lo(DUR[id][7])) : null,
              ),
            ),
          ),
        ),
      );
  const opts = GROUPS.map((g) => [g[0], Lo(g[1])]),
    n = Object.keys(over).length;
  return h(
    'div',
    { class: 'panel', style: 'height:100%' },
    h('h2', null, L('Durations and sources', '工期和来源')),
    narrow()
      ? h(
          'div',
          null,
          pick(
            'dt',
            ui.tab,
            opts,
            (v) => {
              ui.tab = v;
            },
            { 'aria-label': L('Group', '分组') },
          ),
        )
      : h(
          'div',
          null,
          seg(
            'dt',
            ui.tab,
            opts,
            (v) => {
              ui.tab = v;
            },
            L('Group', '分组'),
          ),
        ),
    h('div', { style: 'height:6px' }),
    body,
    h(
      'div',
      { style: 'display:flex;gap:26px;flex-wrap:wrap;align-items:center;padding-top:8px;font-size:14.4px' },
      pg.bar,
      n
        ? h(
            'div',
            { class: 'acts' },
            act('ra', L(n === 1 ? 'Restore the default' : `Restore all ${n} defaults`, `恢复默认（${n} 项）`), () => {
              for (const k in over) delete over[k];
              store.set('ruan-plan-days', over);
              redraw();
            }),
          )
        : null,
      narrow()
        ? h(
            'div',
            { class: 'acts' },
            act('nh2', L('Holidays', '假期'), () => open(-2)),
          )
        : h(
            'span',
            { class: 'tiny' },
            L(
              `Sources read ${READ}. The plan with margin adds one reserve: the root of the summed squares of long minus typical, since steps rarely all run long.`,
              `来源读取于 ${READ}。留余量的计划多一笔备用时间：各步「最长减通常」的平方和再开方，因为各步很少同时拖到最长。`,
            ),
          ),
    ),
  );
}
function holidays() {
  const rows = [
      ...HOLIDAYS.map((x) => [L('China, ', '中国，') + Lo(x[2]), x[0], x[1], x[3]]),
      ...EXTRA_WORK.map((d) => [L('China, weekend working day', '中国，周末上班'), d, d, 1]),
      ...OFF[OFF_OF[st.dest]].days.map((x) => [Lo(OFF[OFF_OF[st.dest]].n) + L(', ', '，') + Lo(x[1]), x[0], x[0], 2]),
    ].sort((a, b) => (a[1] < b[1] ? -1 : 1)),
    pg = paged('hol', rows, fitRows(130, innerHeight > 760 ? 36 : 32));
  return h(
    'div',
    { class: 'panel', style: 'height:100%' },
    h('h2', null, L('Holidays counted', '计入的假期')),
    h(
      'table',
      { style: 'max-width:860px' },
      h(
        'thead',
        null,
        h(
          'tr',
          null,
          h('th', null, L('Holiday', '假期')),
          h('th', null, L('First day', '第一天')),
          h('th', null, L('Last day', '最后一天')),
          h('th', null, L('Basis', '依据')),
        ),
      ),
      h(
        'tbody',
        null,
        pg.rows.map((r) =>
          h(
            'tr',
            null,
            h('td', null, r[0]),
            h('td', { class: 'nw' }, fmt(day(r[1]))),
            h('td', { class: 'nw' }, r[1] === r[2] ? '' : fmt(day(r[2]))),
            h(
              'td',
              null,
              r[3] === 2
                ? [
                    OFF[OFF_OF[st.dest]].basis === 'official' ? null : h('span', { class: 'b' }, L('Third party. ', '第三方。')),
                    link(SRC[OFF[OFF_OF[st.dest]].src].u, Lo(SRC[OFF[OFF_OF[st.dest]].src].n)),
                  ]
                : r[3]
                  ? link(SRC.gov27.u, L('State Council', '国务院'))
                  : [
                      h('span', { class: 'b' }, L('Expected. ', '预计。')),
                      link(SRC[r[1] < '2029' ? 'hko28' : 'hko29'].u, L('Lunar calendar', '农历日历')),
                    ],
            ),
          ),
        ),
      ),
    ),
    pg.bar,
    h(
      'p',
      { class: 'small', style: 'padding-top:10px;max-width:860px' },
      L(
        'The official list for 2028 comes out in late 2027. Factory closing around New Year is longer than the holiday and is set under Durations and sources.',
        '2028 年的官方安排要到 2027 年底公布。春节工厂停工比假期长，在「工期和来源」里设置。',
      ),
      OFF[OFF_OF[st.dest]].note ? ' ' + Lo(OFF[OFF_OF[st.dest]].note) : '',
    ),
  );
}

/* ---------- frame ---------- */
onRender(() => {
  fitFor([ui.cur, ui.tab, ui.margin, ui.dir, st.stage, st.rounds].join());
  const q = ready() ? cur() : null,
    nv = (i, k, t) => h('button', { type: 'button', class: ui.cur === i ? 'on t' : 't', 'data-k': k, onclick: () => open(i) }, t);
  const steps = [
    { name: L('Product and dates', '产品和日期'), info: okDates() ? fmt(day(st.need)) : '' },
    { name: L('Plan', '计划'), info: q ? L(`arrives ${fmt(q.finish)}`, `${fmt(q.finish)} 到货`) : '' },
    { name: L('Changes', '改动'), info: q ? headline(q) : '' },
    { name: L('Message and copies', '消息和导出'), info: '' },
  ];
  frame({
    title: L('Delivery date planner', '上市日期倒推'),
    note: L(
      'Latest order dates for a small batch made in China, with the Chinese working calendar. Planned from published durations.',
      '按中国工作日历，倒推小批量产品每一步最晚哪天要开始。工期来自公开资料。',
    ),
    steps,
    cur: ui.cur,
    go: (i) => {
      $('.toast')?.remove();
      ui.cur = ui.cur < 0 && i === 0 && back ? back : i;
      redraw();
    },
    body: ui.cur === -1 ? durations() : ui.cur === -2 ? holidays() : [step1, step2, step3, step4][ui.cur](),
    nav: [
      nv(-1, 'nd', L('Durations and sources', '工期和来源')),
      h('span', { class: narrow() ? 'wide' : null }, nv(-2, 'nh', L('Holidays', '假期'))),
      h(
        'button',
        {
          type: 'button',
          class: 't wide',
          'data-k': 'lic',
          onclick: () =>
            toast(
              L(
                'Program: MIT License, Ruan. Typeface: Geist (OFL 1.1). Texts and sources: github.com/sourcewithruan/china-part-cost-estimator',
                '程序：MIT 许可，Ruan。字体：Geist（OFL 1.1）。全文和来源：github.com/sourcewithruan/china-part-cost-estimator',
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
window.__ui = ui;
redraw();
if (ui.fresh) markExample();
