// Version 7.1.0: eight more faults of a step between 7.0.0 and 7.1.0 that was not published. The numbers in the names count these faults, they are not numbers of issues. Tested are where the goods go, a quantity such as "50,100", bend rectangles on a layer named after openings, axes and crossing lines. Every item has its reproduction, and neighbors that must stay. Run: node test/settled.test.mjs [source folder]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)),
  src = path.resolve(process.argv[2] || path.join(here, '..')),
  load = (f) => import('file:///' + path.join(src, f).replace(/\\/g, '/'));
const { runFull } = await load('api.mjs'),
  { page } = await load('people.mjs'),
  { nodeEnv } = await load('env-node.mjs'),
  PS = await load('page-state.mjs'),
  PJ = await load('project.mjs');
const FIX = path.join(here, 'drawings', 'settled'),
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'settled-')),
  env = { ...nodeEnv(dir), today: () => '2026-12-26' };
process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
for (const f of fs.readdirSync(FIX)) fs.copyFileSync(path.join(FIX, f), path.join(dir, f));
let bad = 0,
  n = 0;
const failed = new Set(),
  yes = async (name, f) => {
    let v,
      why = '';
    try {
      v = await f();
    } catch (e) {
      why = ' ' + e.message.slice(0, 200);
    }
    if (v !== true) {
      bad++;
      failed.add(name.split(' ')[0]);
      console.log('WRONG', name + why, JSON.stringify(v)?.slice(0, 500) ?? '');
    } else console.log('ok', name);
  };
const codes = (R) => (R.warnings || []).map((w) => w.code),
  warn = (R, c) =>
    (R.warnings || [])
      .filter((w) => w.code === c)
      .map((w) => w.detail.en)
      .join(' '),
  said = (R) => (R.errors || []).map((e) => e.detail.en).join(' '),
  json = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')),
  put = (P) => {
    const f = `p${++n}.project.json`;
    fs.writeFileSync(path.join(dir, f), JSON.stringify(P));
    return f;
  };

/* ---------- 26, 31, 32, 35, 37 where the goods go ---------- */
const DAY = {
    US_EAST: '2027-09-16',
    US_WEST: '2027-08-19',
    DE: '2027-09-08',
    NL: '2027-09-08',
    EU_NORTH: '2027-09-08',
    GB: '2027-08-16',
    CA_WEST: '2027-07-29',
    CA_EAST: '2027-08-06',
    AU: '2027-08-06',
  },
  PORTS = Object.keys(DAY);
const record = (land, dest, more = {}) => {
    const P = json('us-west-coast.project.json');
    P.lines.find((l) => l.field === 'delivery_country').value.v = land;
    if (dest) P.schedule.destination = dest;
    else delete P.schedule.destination;
    Object.assign(P.schedule, more);
    return P;
  },
  sched = (P, more = {}) => runFull('plan_schedule', { project: put(P), ...more }, env),
  at = (R) => [R.inputs_used?.destination ?? null, R.answer?.typical?.arrival ?? null],
  twin = (R) => warn(R, 'TWO_VALUES');
const goes = async (land, dest, to) => {
  const R = await sched(record(land, dest)),
    [d, a] = at(R);
  return (R.status === 'ok' && d === to && a === DAY[to]) || [d, a, said(R)];
};
// What 7.0.0 read, it reads with the same dates.
for (const [to, list] of Object.entries({
  US_WEST: ['US West Coast', 'us west coast', 'US West', 'us_west', 'Los Angeles', 'California', '美西', '美国西岸'],
  US_EAST: ['US East Coast', 'New York', '美东', '美国东岸', 'US', 'USA', 'United States', 'America', '美国', 'US_EAST'],
  EU_NORTH: ['Europe', 'EU', 'Northern Europe', 'France', 'FR', '欧洲', '法国', '比利时'],
  DE: ['Germany', 'DE', '德国'],
  NL: ['Netherlands', 'the Netherlands', 'Holland', '荷兰'],
  GB: ['UK', 'England', 'Great Britain', '英国'],
  CA_WEST: ['Vancouver', '温哥华'],
  CA_EAST: ['Toronto', 'Montreal', '多伦多'],
  AU: ['Australia', '澳洲'],
}))
  for (const land of list) await yes(`26 ${land} alone goes to ${to}`, () => goes(land, null, to));
await yes('26 the note about a missing coast stands only where the coast is missing', async () => {
  const note = async (l) => /without a coast/.test(JSON.stringify((await sched(record(l))).assumptions || []));
  return (
    (await note('USA')) && (await note('美国')) && !(await note('US West Coast')) && !(await note('US_WEST')) && !(await note('New York'))
  );
});
await yes('26 US_WEST, the name of a port, is not read as the United States without a coast', () => goes('US_WEST', null, 'US_WEST'));
for (const p of ['CA_WEST', 'CA_EAST']) await yes(`26 the same for ${p}`, () => goes(p, null, p));
// What it did not read is asked, never chosen.
for (const land of [
  'Los Angeles, USA',
  'USA, Chicago',
  'California, USA',
  'Chicago, U.S.',
  'U.S.',
  '美国芝加哥',
  'New York, USA',
  'New Mexico',
  'United States of America',
])
  await yes(`26 ${land}: which coast?`, async () => {
    const R = await sched(record(land)),
      e = R.errors?.[0];
    return (
      (R.status === 'error' &&
        e.pointer === '/destination' &&
        String(e.allowed) === 'US_EAST,US_WEST' &&
        said(R).includes(`"${land}" can mean US_EAST or US_WEST`)) || [at(R), said(R), e]
    );
  });
await yes('26 a coast that is named beside the country is offered', async () => {
  const f = async (l) => (await sched(record(l))).errors?.[0]?.did_you_mean;
  const r = [await f('Los Angeles, USA'), await f('New York, USA'), await f('Vancouver, Canada'), await f('USA, Chicago')];
  return String(r) === 'US_WEST,US_EAST,CA_WEST,' || r;
});
for (const [land, hint] of [
  ['Munich, Germany', 'DE'],
  ['Belgium, Antwerp', 'EU_NORTH'],
  ['London, UK', 'GB'],
  ['德国慕尼黑', 'DE'],
])
  await yes(`26 ${land}: no dates, and the destination is offered`, async () => {
    const R = await sched(record(land)),
      e = R.errors?.[0];
    return (R.status === 'error' && e.did_you_mean === hint && said(R).includes(land)) || [at(R), e];
  });
for (const land of ['Springfield', 'San Diego, CA', 'Mexico', 'Japan', '日本', 'to be decided'])
  await yes(`26 control: ${land} has no dates`, async () => {
    const R = await sched(record(land));
    return (R.status === 'error' && said(R).includes(land)) || [at(R), said(R)];
  });
await yes('26 the same question for a request without a project', async () => {
  const P = json('us-west-coast.project.json'),
    R = await runFull(
      'plan_schedule',
      {
        product: { cnc_parts: true },
        quantity: 50,
        start_date: '2027-03-01',
        needed_by: '2027-12-01',
        freight_mode: 'sea',
        destination: 'Los Angeles, USA',
      },
      env,
    );
  void P;
  return /can mean US_EAST or US_WEST/.test(said(R)) || said(R);
});
// 31 the port beside the country
for (const [land, dest] of [
  ['USA, Chicago', 'CA_WEST'],
  ['Toronto, Canada', 'US_EAST'],
  ['Belgium, Antwerp', 'NL'],
  ['比利时', 'NL'],
  ['Canada', 'US_EAST'],
  ['Mexico', 'US_WEST'],
  ['US West Coast', 'US_EAST'],
  ['California', 'US_EAST'],
  ['Vancouver, Canada', 'CA_EAST'],
])
  await yes(`31 ${land} through ${dest}: the dates of the port, and a note that names both`, async () => {
    const P = record(land, dest),
      R = await sched(P),
      g = await goes(land, dest, dest);
    return (g === true && twin(R).includes(land) && twin(R).includes(dest)) || [g, twin(R)];
  });
for (const [land, dest] of [
  ['USA, Chicago', 'US_WEST'],
  ['Los Angeles, USA', 'US_WEST'],
  ['Toronto, Canada', 'CA_EAST'],
  ['Belgium, Antwerp', 'EU_NORTH'],
  ['Munich, Germany', 'DE'],
  ['Munich, Germany', 'EU_NORTH'],
  ['USA', 'US_WEST'],
  ['Canada', 'CA_WEST'],
  ['Europe', 'DE'],
  ['France', 'EU_NORTH'],
  ['Belgium', 'EU_NORTH'],
  ['Northern Ireland', 'GB'],
])
  await yes(`31 control: ${land} and ${dest} fit together, without a note`, async () => {
    const R = await sched(record(land, dest)),
      g = await goes(land, dest, dest);
    return (g === true && !twin(R)) || [g, twin(R)];
  });
for (const [land, dest, to] of [
  ['USA', 'CA_WEST', 'US_EAST'],
  ['Germany', 'US_WEST', 'DE'],
  ['Germany', 'NL', 'DE'],
  ['EU', 'DE', 'EU_NORTH'],
  ['Belgium', 'US_WEST', 'EU_NORTH'],
])
  await yes(`31 ${land} by itself counts before ${dest}, and the note names the port`, async () => {
    const R = await sched(record(land, dest)),
      g = await goes(land, dest, to);
    return (g === true && twin(R).includes(dest) && twin(R).includes(to)) || [g, twin(R)];
  });
await yes('31 a destination in the request settles it', async () => {
  const R = await sched(record('USA', 'CA_WEST'), { destination: 'CA_WEST' });
  return (at(R)[0] === 'CA_WEST' && !twin(R)) || [at(R), twin(R)];
});
await yes('31 a port that nobody chose does not stand against the country', async () => {
  const a = await sched(record('Canada', 'US_WEST', { not_chosen: ['destination'] })),
    b = await sched(record('Germany', 'US_WEST', { not_chosen: ['destination'] }));
  return (a.status === 'error' && at(b)[0] === 'DE' && !twin(b)) || [at(a), at(b), twin(b)];
});
// 32 two countries
for (const land of [
  'USA / Germany',
  'Germany / USA',
  'Japan / Germany',
  'US and Canada',
  'US, EU',
  'EU, UK',
  'Mexico (via USA)',
  '美国、德国',
  '美国和加拿大',
])
  await yes(`32 ${land}: which country?`, async () => {
    const R = await sched(record(land)),
      S = await sched(record(land, 'US_EAST'));
    return (
      (R.status === 'error' &&
        said(R).includes(`"${land}" names more than one country`) &&
        at(S)[0] === 'US_EAST' &&
        twin(S).includes(land) &&
        /more than one country/.test(twin(S))) || [at(R), said(R), twin(S)]
    );
  });
for (const land of ['Rotterdam, Netherlands (EU)', 'Germany (EU)', 'New Mexico, USA', 'Jersey City, USA', '美国马里兰州', '新墨西哥州'])
  await yes(`32 control: ${land} is one country`, async () => !/more than one/.test(said(await sched(record(land)))));
// 35 Belgium
for (const land of ['Belgium', 'belgium', 'BE', '比利时']) await yes(`35 ${land}: September 8, 2027`, () => goes(land, null, 'EU_NORTH'));
// Every spelling with every port: the page and the command line say the same, and a saved port is never lost without a word.
const base = (P) => Object.assign(PS.newProject('x', false, '2026-12-26'), P),
  BACK = { USE: 'US_EAST', USW: 'US_WEST', DE: 'DE', NL: 'NL', EU: 'EU_NORTH', GB: 'GB', CAW: 'CA_WEST', CAE: 'CA_EAST', AU: 'AU' },
  TEXTS = [
    'US',
    'USA',
    'US West Coast',
    'Los Angeles, USA',
    'USA, Chicago',
    'California',
    'Canada',
    'Toronto, Canada',
    'Vancouver',
    'Belgium',
    '比利时',
    'Belgium, Antwerp',
    'Germany',
    'Munich, Germany',
    'EU',
    'France',
    'UK',
    'Mexico',
    'Italy',
    'Japan',
    'USA / Germany',
    'Mexico (via USA)',
    'Springfield',
  ];
const seen = (P) => {
  const { request, guessed } = PS.planFromRecord(P),
    { state } = PS.planState(request),
    dest = BACK[state.dest] ?? 'US_WEST',
    q = { ...request, destination: dest, product: request.product || {} };
  return {
    dest,
    marked: !state.dest || guessed.includes('destination'),
    q,
    msg: PS.pageTwins(P, q, false)
      .map((w) => w.detail.en)
      .filter((t) => /goods go to|without a coast/.test(t))
      .join(' '),
  };
};
await yes('31 on the page: the same destination and the same notes as on the command line', async () => {
  const wrong = [];
  for (const T of TEXTS)
    for (const S of [null, ...PORTS]) {
      const R = await sched(record(T, S)),
        s = seen(base(record(T, S))),
        [to] = at(R);
      if ((to && s.dest !== to) || ((twin(R) || !to) && !s.msg) || (!to && !s.marked)) wrong.push([T, S, to, s.dest, s.marked, s.msg]);
    }
  return !wrong.length || wrong.slice(0, 4);
});
await yes('31 a port that somebody chose on the page is still there after opening the file, or the page names it', () => {
  const wrong = [];
  for (const status of ['settled', 'said'])
    for (const T of TEXTS)
      for (const S of [null, 'US_WEST', 'NL'])
        for (const X of PORTS) {
          const P = base(record(T, S));
          P.lines.find((l) => l.field === 'delivery_country').value.status = status;
          const s = seen(P),
            W = PS.planToProject(P, { ...s.q, destination: X }, { day: '2026-12-26', assumed: [] }).project,
            t = seen(W);
          if (W.schedule.destination !== X || (t.dest !== X && !/port saved in it/.test(t.msg)))
            wrong.push([status, T, S, X, W.schedule.destination, t.dest, t.msg]);
        }
  return !wrong.length || wrong.slice(0, 4);
});
await yes('31 saving without a choice changes neither the country nor the port of the file', () => {
  const wrong = [];
  for (const status of ['settled', 'said'])
    for (const T of TEXTS)
      for (const S of [null, ...PORTS]) {
        const P = base(record(T, S)),
          L = (Q) => Q.lines.find((l) => l.field === 'delivery_country').value.v;
        P.lines.find((l) => l.field === 'delivery_country').value.status = status;
        const s = seen(P),
          W = PS.planToProject(P, s.q, { day: '2026-12-26', assumed: s.marked ? ['delivery_country'] : [] }).project;
        if (L(W) !== T || (s.marked && (W.schedule.destination ?? null) !== S) || seen(W).dest !== s.dest)
          wrong.push([status, T, S, L(W), W.schedule.destination, seen(W).dest]);
      }
  return !wrong.length || wrong.slice(0, 4);
});
await yes('37 Canada without a coast: said on the page as it is, marked, and not saved as chosen', () => {
  const P = base(json('canada.project.json')),
    s = seen(P),
    W = PS.planToProject(P, s.q, { day: '2026-12-26', assumed: ['delivery_country'] }).project;
  return (
    (s.dest === 'CA_EAST' &&
      s.marked &&
      /names Canada \(L\d+\) without a coast\. The dates here are for eastern Canada\./.test(s.msg) &&
      !/No times are stored/.test(s.msg) &&
      W.schedule.destination === undefined) || [s, W.schedule]
  );
});
await yes('37 once somebody has chosen the coast, the sentence is gone', () => {
  const P = base(json('canada.project.json')),
    s = seen(P);
  return (
    (!PS.pageTwins(P, s.q, true).length && !PS.pageTwins(P, { ...s.q, destination: 'CA_WEST' }, true).length) || PS.pageTwins(P, s.q, true)
  );
});

/* ---------- 27 a quantity with a comma ---------- */
const many = (v, more = {}) => {
  const P = json('50-or-100.project.json');
  P.lines.find((l) => l.field === 'quantity_batch').value.v = v;
  Object.assign(P, more);
  return runFull('estimate_cost', { project: put(P), freight: 'ex_works' }, env);
};
for (const v of ['50,100', '20,100', '50,100,200', '50,100 pcs', '1,001', '100,200 sets'])
  await yes(`27 "${v}": which quantity?`, async () => {
    const R = await many(v),
      S = await many(v, { cost_inputs: { quantities: [20, 50] } });
    return (
      (R.status === 'error' &&
        said(R).includes(`reads "${v}"`) &&
        /Which quantity is meant/.test(said(R)) &&
        S.answer?.quantity === 20 &&
        warn(S, 'QUANTITY_NOT_CLEAR').includes(v)) || [R.answer?.quantity, said(R), S.answer?.quantity]
    );
  });
for (const [v, want] of [
  ['1,000', 1000],
  ['1,000 pcs', 1000],
  ['50 pcs', 50],
  ['50', 50],
  [50, 50],
  [1000, 1000],
])
  await yes(`27 control: ${JSON.stringify(v)} is ${want}`, async () => {
    const R = await many(v);
    return R.answer?.quantity === want || said(R);
  });
await yes('27 the page does not take it either', () => {
  const P = base(json('50-or-100.project.json'));
  for (const p of P.parts) p.files ??= [];
  const { request } = PS.costFromRecord(P);
  return (!request.quantities && !/50100|50,?100/.test(JSON.stringify(request))) || request;
});

/* ---------- 28, 29 layers ---------- */
const lt = (t) => (t ? `6\n${t}\n` : ''),
  line = (l, a, b, c, d, t) => `0\nLINE\n8\n${l}\n${lt(t)}10\n${a}\n20\n${b}\n11\n${c}\n21\n${d}\n`,
  poly = (l, p, t) => `0\nLWPOLYLINE\n8\n${l}\n${lt(t)}90\n${p.length}\n70\n1\n` + p.map((q) => `10\n${q[0]}\n20\n${q[1]}\n`).join(''),
  box = (l, x, y, w, h, t) =>
    poly(
      l,
      [
        [x, y],
        [x + w, y],
        [x + w, y + h],
        [x, y + h],
      ],
      t,
    ),
  circle = (l, x, y, r) => `0\nCIRCLE\n8\n${l}\n10\n${x}\n20\n${y}\n40\n${r}\n`;
const cross = poly('0', [
    [15, 0],
    [135, 0],
    [135, 15],
    [150, 15],
    [150, 75],
    [135, 75],
    [135, 90],
    [15, 90],
    [15, 75],
    [0, 75],
    [0, 15],
    [15, 15],
  ]),
  plate = box('0', 0, 0, 150, 90),
  inset = (l, g, t) => box(l, 15 + g, 15 + g, 120 - 2 * g, 60 - 2 * g, t);
const part = async (s, more = {}) => {
    const f = `d${++n}.dxf`;
    fs.writeFileSync(
      path.join(dir, f),
      `0\nSECTION\n2\nHEADER\n9\n$INSUNITS\n70\n4\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n${s}0\nENDSEC\n0\nEOF\n`,
    );
    return file(f, more);
  },
  file = (f, more = {}) =>
    runFull(
      'estimate_cost',
      { parts: [{ file: f, material: 'AL_5052', thickness_mm: 2, ...more }], quantities: [50], destination: 'US', freight: 'ex_works' },
      env,
    ),
  price = (R) => R.answer?.factory?.factory_per_product ?? R.answer?.factory_per_product,
  near = (a, b) => Math.abs(a - b) < 0.011,
  bends = (R) => R.parts?.[0]?.recognized?.bends ?? 0,
  is = async (R, p, k, c = []) => {
    R = await R;
    return (
      (near(price(R), p) && bends(R) === k && c.every((x) => (x[0] === '!' ? !codes(R).includes(x.slice(1)) : codes(R).includes(x)))) || [
        price(R),
        bends(R),
        codes(R),
        said(R),
      ]
    );
  };
await yes('28 the bend rectangle on WINDOW_TRAY: $3.52', () =>
  is(file('tray.dxf', { bends: 4 }), 3.52, 4, ['BOX_AS_BENDS', '!BOX_ON_CUT']),
);
await yes('28 with a hole on CUTOUTS: $3.62, one part', () => is(file('tray-with-hole.dxf', { bends: 4 }), 3.62, 4, ['!SEVERAL_BODIES']));
await yes('28 without a stated number the answer asks again whether the sides are bend lines', () =>
  is(file('tray.dxf'), 2.48, 0, ['BOX_ON_CUT']),
);
for (const l of ['WINDOW', 'OPENING', 'Ausschnitt', '开口', '开孔', '窗', 'CUTOUTS']) {
  for (const [g, t] of [[0.5], [1.4], [0], [-1], [6, 'CENTER'], [6, 'DASHED'], [0.5, 'CENTER']])
    await yes(`28 ${l}: a rectangle ${g} mm inside the cut corners${t ? ', ' + t : ''}, is 4 bends`, async () => {
      const R = await part(cross + inset(l, g, t), { bends: 4 });
      return (
        (bends(R) === 4 &&
          (codes(R).includes('BOX_AS_BENDS') || (g === 0 && codes(R).includes('CORNER_LINES'))) &&
          R.parts.length === 1) || [bends(R), codes(R)]
      );
    });
  await yes(`28 control: a window 6 mm inside on ${l} is cut, and the answer names it`, async () => {
    const R = await part(cross + inset(l, 6), { bends: 4 }),
      S = await part(cross + inset('BEND', 0) + inset(l, 6));
    return (
      (codes(R).includes('BOX_ON_CUT') &&
        warn(R, 'BOX_ON_CUT').includes(`"${l}": "bend"`) &&
        !/state bends/.test(warn(R, 'BOX_ON_CUT')) &&
        !codes(R).includes('BOX_AS_BENDS') &&
        near(price(R), price(S)) &&
        !codes(S).includes('BOX_ON_CUT')) || [price(R), codes(R), warn(R, 'BOX_ON_CUT'), price(S), codes(S)]
    );
  });
}
await yes(
  '28 control: a window 6 mm inside without a stated number has no question',
  async () => !codes(await part(cross + inset('WINDOW', 6))).includes('BOX_ON_CUT'),
);
await yes('29 a hole with two axes: $2.07', () => is(file('hole-with-axes.dxf'), 2.07, 0, ['LINES_ACROSS', '!LINES_AS_BENDS']));
await yes('29 a window of four lines: $1.96', () => is(file('window-lines.dxf'), 1.96, 0, ['LINES_ACROSS', '!LINES_AS_BENDS']));
await yes('29 the first drawing in steel, 12 mm: $3.80', () =>
  is(file('hole-with-axes.dxf', { material: 'STEEL_SPCC', thickness_mm: 12 }), 3.8, 0, ['LINES_ACROSS']),
);
for (const l of ['BEND_HOLES', 'BEND_WINDOW', 'BEND_SLOT', '折弯和开口', '折弯线(窗口件)']) {
  await yes(`29 ${l}: one axis of a hole is no bend, too long or drawn as a centre line`, async () => {
    const r = [
      await part(plate + circle(l, 75, 45, 10) + line(l, 75, -5, 75, 95)),
      await part(plate + circle(l, 75, 45, 10) + line(l, 75, 0, 75, 90, 'CENTER')),
      await part(plate + circle('0', 75, 45, 10) + line(l, 75, -5, 75, 95, 'CENTER')),
    ];
    return r.every((R) => !bends(R) && codes(R).includes('LINES_ACROSS')) || r.map((R) => [bends(R), codes(R)]);
  });
  await yes(`29 ${l}: beside the axis the two bend lines still count`, async () => {
    const R = await part(
      plate + circle(l, 75, 45, 10) + line(l, 40, 0, 40, 90) + line(l, 110, 0, 110, 90) + line(l, -5, 45, 155, 45, 'CENTER'),
    );
    return (bends(R) === 2 && codes(R).includes('LINES_AS_BENDS')) || [bends(R), codes(R)];
  });
  await yes(`29 control ${l}: two lines beside holes, and a bend line between relief holes`, async () => {
    const a = await part(plate + circle(l, 20, 45, 4) + line(l, 40, 0, 40, 90, 'CENTER') + line(l, 110, 0, 110, 90, 'CENTER')),
      b = await part(plate + circle(l, 40, 4, 1.5) + circle(l, 40, 86, 1.5) + line(l, 40, 0, 40, 90));
    return (bends(a) === 2 && bends(b) === 1) || [bends(a), bends(b), codes(b)];
  });
  await yes(`29 control ${l}: the bend lines of a tray meet in its cut corners`, async () => {
    const R = await part(
      cross + line(l, 0, 15.5, 150, 15.5) + line(l, 0, 74.5, 150, 74.5) + line(l, 15.5, 0, 15.5, 90) + line(l, 134.5, 0, 134.5, 90),
    );
    return bends(R) === 4 || [bends(R), codes(R)];
  });
  await yes(`29 ${l}: too thick to bend, and the reason names the layer and the way back`, async () => {
    const R = await part(plate + line(l, 40, 0, 40, 90), { material: 'STEEL_SPCC', thickness_mm: 12 }),
      t = said(R) + page('estimate_cost', R, 'en');
    return (
      (R.status === 'error' &&
        /too thick to bend/.test(t) &&
        said(R).includes(`dxf_layers: {"${l}": "cut"}`) &&
        near(
          price(await part(plate + line(l, 40, 0, 40, 90), { material: 'STEEL_SPCC', thickness_mm: 12, dxf_layers: { [l]: 'cut' } })),
          price(await part(plate, { material: 'STEEL_SPCC', thickness_mm: 12 })),
        )) ||
      said(R)
    );
  });
}
await yes('29 control: on a layer named BEND nothing changes, and its error names no other layer', async () => {
  const R = await part(plate + circle('0', 75, 45, 10) + line('BEND', 75, -5, 75, 95, 'CENTER')),
    T = await part(plate + line('BEND', 40, 0, 40, 90), { material: 'STEEL_SPCC', thickness_mm: 12 });
  return (bends(R) === 1 && T.status === 'error' && !/dxf_layers/.test(said(T))) || [bends(R), said(T)];
});

if (failed.size) console.log('wrong items:', [...failed].join(' '));
console.log(bad ? bad + ' WRONG' : 'ALL PASS');
process.exitCode = bad ? 1 : 0;
