// Twenty repairs after the seventh version. Part 1: every request of the list, with its controls. Part 2: a neighbor of each repair that was right before. Run: node test/closing.test.mjs [source folder]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)),
  src = path.resolve(process.argv[2] || path.join(here, '..')),
  load = (f) => import('file:///' + path.join(src, f).replace(/\\/g, '/')).catch((e) => ({ missing: e.message }));
const { runFull, run, view } = await load('api.mjs'),
  { page } = await load('people.mjs'),
  { nodeEnv } = await load('env-node.mjs'),
  { decisionView, remarks, mapResult } = await load('decision-view.mjs'),
  { sameFact = () => 'no function' } = await load('same-fact.mjs'),
  PS = await load('page-state.mjs');
const FIX = path.join(here, 'drawings', 'closing'),
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'close-')),
  env = nodeEnv(dir);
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
      console.log('WRONG', name + why, JSON.stringify(v)?.slice(0, 400) ?? '');
    } else console.log('ok', name);
  };
const go = (parts, more = {}) =>
    runFull('estimate_cost', { parts, quantities: [20], destination: 'US', freight: 'ex_works', ...more }, env),
  codes = (R) => (R.warnings || []).map((w) => w.code),
  warn = (R, c) => (R.warnings || []).find((w) => w.code === c),
  price = (R) => R.answer?.factory?.factory_per_product ?? R.answer?.factory_per_product,
  near = (a, b, t = 0.011) => Math.abs(a - b) < t,
  said = (R) => (R.errors || []).map((e) => e.detail.zh).join(' '),
  json = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')),
  put = (P) => {
    const f = `p${++n}.json`;
    fs.writeFileSync(path.join(dir, f), JSON.stringify(P));
    return f;
  };

/* ---------- 1 the list ---------- */
for (const c of JSON.parse(fs.readFileSync(path.join(FIX, 'cases.json'), 'utf8'))) {
  if (c.id === 'f07-saved-by-7.0.0') continue;
  await yes(`${c.id.slice(0, 3)} ${c.control ? 'control: ' : ''}${c.id.slice(4)}`, async () => {
    const R = await runFull(c.function, c.request, env),
      { inputs_used, ...rest } = view(c.function, R),
      md = c.lang ? page(c.function, R, c.lang) : null,
      all = md ?? JSON.stringify(rest, (k, v) => (k === 'got' ? undefined : v)),
      top = md ?? JSON.stringify(R.warnings || []),
      a = R.answer || {},
      r = c.right,
      no = [],
      w = codes(R);
    if (r.status && r.status !== R.status) no.push('status ' + R.status);
    if (r.quantity && r.quantity !== a.quantity) no.push('quantity ' + a.quantity);
    if (r.factory != null && !near(price(R), r.factory)) no.push('factory ' + price(R));
    if (r.platform != null && !near(a.online_platform?.factory_per_product, r.platform))
      no.push('platform ' + a.online_platform?.factory_per_product);
    for (const k of r.must_warn || []) if (!w.includes(k)) no.push('no ' + k);
    for (const k of r.must_not_warn || []) if (w.includes(k)) no.push(k);
    for (const k of r.must_mention || []) if (!k.split('|').some((x) => all.includes(x))) no.push('not said: ' + k);
    for (const k of r.must_not_mention || []) if (top.includes(k)) no.push('said: ' + k);
    for (const k of r.must_not_mention_errors || []) if (said(R).includes(k)) no.push('error says: ' + k);
    return no.length ? no : true;
  });
}

/* ---------- 2 the rest of each repair, and what was right before ---------- */
const drawing = (f) => `../${path.basename(FIX)}/${f}`,
  IN = (f) => {
    if (!fs.existsSync(path.join(dir, f))) fs.copyFileSync(path.join(here, 'drawings', f), path.join(dir, f));
    return f;
  };
await yes('f01 control: one sharp bend in 6061 is not asked about', async () => {
  const R = await go([{ file: IN('l-sharp-2mm.step'), material: 'AL_6061' }]);
  return (near(price(R), 2.94, 1) && !warn(R, 'PROCESS_UNCERTAIN')) || [price(R), codes(R)];
});
await yes('f01 control: a rounded 6061 channel is not asked about', async () => {
  const R = await go([{ file: IN('u-channel-1.5mm.step'), material: 'AL_6061' }]);
  return (R.status === 'ok' && !warn(R, 'PROCESS_UNCERTAIN')) || codes(R);
});
for (const m of ['MDF', 'PC', 'ABS'])
  await yes(`f04 a flat ${m} part: the first advice, followed, gives a price`, async () => {
    const q = { process: 'sheet_metal', material: m, length_mm: 90, width_mm: 55, thickness_mm: 3 },
      R = await go([q]),
      p = said(R).match(/process: (\w+)/)?.[1];
    const S = p && (await go([{ ...q, process: p }]));
    return S?.status === 'ok' || [said(R), S?.errors];
  });
{
  const dxf = (name) => {
    const f = `t${++n}.dxf`;
    fs.writeFileSync(path.join(dir, f), fs.readFileSync(path.join(dir, 'f02-BEND.dxf'), 'utf8').replaceAll('\nBEND\n', `\n${name}\n`));
    return f;
  };
  for (const name of ['toString', 'constructor', '__proto__'])
    await yes(`f02 control: a layer named ${name}`, async () => {
      const R = await runFull('read_part_file', { file: dxf(name) }, env),
        l = R.layers || R.parts?.[0]?.layers || [];
      return (
        (R.status === 'ok' &&
          typeof page('read_part_file', R, 'zh') === 'string' &&
          /"read_as":"(cut|ignored|bend)"/.test(JSON.stringify(R))) || [R.errors, l]
      );
    });
}
await yes('f04 control: a PC part with bends is not sent to the laser', async () => {
  const t = said(await go([{ process: 'sheet_metal', material: 'PC', length_mm: 90, width_mm: 55, thickness_mm: 3, bends: 2 }]));
  return !/process: laser_cut/.test(t) || t;
});
await yes('f04 control: 6061 stated as milled keeps its price', async () => {
  const R = await go([{ process: 'cnc_milling', material: 'AL_6061', length_mm: 90, width_mm: 55, height_mm: 3 }]);
  return (R.status === 'ok' && price(R) > 5) || said(R);
});
await yes('f07 a file saved by the page: the command line says that nobody chose the three values, once at the top', async () => {
  const R = await runFull('estimate_cost', { project: 'f07-saved.project.json' }, env),
    w = warn(R, 'NOBODY_CHOSE'),
    md = page('estimate_cost', R, 'zh');
  return (
    (R.status === 'ok' &&
      /数量.*目的地.*运法/.test(w?.detail.zh) &&
      md.split('\n')[0].includes('没有人选过') &&
      md.split('没有人选过').length === 2) || [w, md.slice(0, 500)]
  );
});
await yes('f07 a value of the request itself counts as chosen', async () => {
  const R = await runFull('estimate_cost', { project: 'f07-saved.project.json', quantities: [80], freight: 'courier' }, env),
    t = warn(R, 'NOBODY_CHOSE')?.detail.zh || '';
  return (R.answer.quantity === 80 && /目的地/.test(t) && !/数量|运法/.test(t)) || t;
});
await yes('f07 control: the settled example says nothing of the kind', async () => {
  const R = await runFull('estimate_cost', { project: 'bracket.project.json', freight: 'courier' }, env);
  return (R.status === 'ok' && !warn(R, 'NOBODY_CHOSE')) || codes(R);
});
{
  const P = json('m05-country-Japan.project.json'),
    sched = (more) => ({
      ...structuredClone(P),
      schedule: { ...(P.schedule || {}), start_date: '2027-03-01', freight_mode: 'courier', quantity: 50, prototype_rounds: 2, ...more },
    }),
    at = (c) => {
      const Q = sched({ destination: 'US_WEST' }),
        L = Q.lines.find((l) => l.field === 'delivery_country');
      L.value.v = c;
      return runFull('plan_schedule', { project: put(Q) }, env);
    };
  // Since 7.1.0 a port of the schedule is kept when the record names a country without times: somebody may have chosen it. The result then names that country.
  await yes('f08 a settled country without times: dates for the port of the schedule, with a warning that names the country', async () => {
    const R = await at('Japan'),
      w = warn(R, 'TWO_VALUES')?.detail.en || '';
    return (R.status === 'ok' && /Japan/.test(w) && /US_WEST/.test(w)) || [R.status, codes(R), w];
  });
  await yes('f08 a port that nobody chose: no date', async () => {
    const Q = sched({ destination: 'US_WEST', not_chosen: ['destination'] }),
      R = await runFull('plan_schedule', { project: put(Q) }, env);
    return (R.status === 'error' && /Japan/.test(said(R))) || [R.status, codes(R)];
  });
  for (const c of ['United States', 'USA', '美国'])
    await yes(`f08 control: ${c} and US_WEST fit together`, async () => {
      const R = await at(c);
      return (R.status === 'ok' && !/US_WEST.*美国|TWO_VALUES/.test(codes(R).join())) || [said(R), codes(R)];
    });
}
if (remarks) {
  const base = json('f09-january-12.project.json'),
    about = (when, decided) => {
      const P = structuredClone(base);
      P.decisions[0].discussion[0].children[0].said_on = when;
      if (decided) P.decisions[0].decided_on = decided;
      return Object.values(remarks(decisionView(P)))
        .flat()
        .map((x) => x.zh)
        .join(' ');
    };
  for (const s of ['January 12, 2027', '2027年1月12日，电话', '2027/01/12', '2027-01-12', '12 January 2027'])
    await yes(`f09 ${s} is after the decision`, () => /定了以后有人反对/.test(about(s)) || about(s));
  for (const s of ['Jan 12', '12/01/2027', 'last Tuesday'])
    await yes(`f09 "${s}" cannot be read: please check`, () => (/日期读不出/.test(about(s)) && about(s).includes(s)) || about(s));
  for (const s of ['2027-01-10', '2027-01-09T09:00', '5 January 2027', '2027年1月5日', null])
    await yes(`f09 control: ${s} is no later objection`, () => !/定了以后有人反对|读不出/.test(about(s)) || about(s));
  await yes(
    'f09 the date of the decision cannot be read',
    () => /读不出/.test(about('2027-01-12', 'first call')) || about('2027-01-12', 'first call'),
  );
}
for (const [f, want] of [
  ['plate-countersunk-2mm.step', 4],
  ['plate-countersunk-3mm.step', 4],
  ['plate-3mm.step', 0],
  ['sheet-flanged-holes.step', 0],
  ['sheet-beads.step', 0],
  ['sheet-half-shear.step', 0],
  ['plate-rounded-edges-2mm.step', 0],
  ['plate-counterbored-5mm.step', 0],
])
  await yes(`f10 ${want ? '' : 'control: '}${f} has ${want} countersinks`, async () => {
    const R = await runFull('read_part_file', { file: IN(f) }, env);
    return R.parts[0].countersinks === (want || undefined) || (R.parts[0].countersinks || 0) === want || R.parts[0].countersinks;
  });
await yes('f11 the result says that it is priced as milled, and why', async () => {
  const R = await go([{ file: 'm10-U.step', material: 'POM' }]),
    a = R.assumptions.find((x) => /process/.test(x.pointer)),
    t = page('estimate_cost', R, 'zh');
  return (a?.value === 'cnc_milling' && /没有钣金价/.test(a.why.zh) && /m10-U：CNC 铣/.test(t)) || [a, t.slice(0, 600)];
});
await yes('f11 control: PP has neither price: still an error', async () => {
  const R = await go([{ file: 'm10-U.step', material: 'MDF' }]);
  return R.status === 'error' || price(R);
});
{
  const two = [
      { name: 'plate', process: 'sheet_metal', material: 'AL_5052', length_mm: 150, width_mm: 90, thickness_mm: 2, holes: 4 },
      { name: 'post', process: 'cnc_turning', material: 'AL_6061', diameter_mm: 20, length_mm: 60 },
    ],
    rows = async (p, qs) =>
      (await run('estimate_cost', { parts: p, quantities: qs, destination: 'US', freight: 'ex_works', seller: 'online_platform' }, env))
        .other_quantities;
  await yes('f12 the row of one product holds both parts, and says so', async () => {
    const [r] = await rows(two, [50, 1]);
    return (near(r.factory_per_product, 22.06) && JSON.stringify(r.also_counts).includes('post')) || r;
  });
  await yes('f12 control: 50 and 100 hold the same parts, nothing is added', async () => {
    const [r] = await rows(two, [50, 100]);
    return r.also_counts === undefined || r;
  });
  await yes('f12 control: parts that all have a price at every quantity', async () => {
    const [r] = await rows(two.slice(0, 1), [50, 1]),
      one = price(await go(two.slice(0, 1), { quantities: [1], seller: 'online_platform' }));
    return (near(r.factory_per_product, one) && r.also_counts === undefined) || [r, one];
  });
}
const SAME = [
  ['material', '6061-T6', 'AL6061'],
  ['material', '6061 T6', 'AL 6061-T6'],
  ['material', '6061', 'aluminum 6061'],
  ['finish', 'Clear anodize', '本色阳极氧化'],
  ['finish', 'Anodized, clear', 'clear anodize'],
  ['finish', 'powder coat black', '喷粉 黑色'],
  ['quantity_batch', 50, '50 sets'],
  ['quantity_batch', 50, '50 pcs'],
  ['quantity_batch', '1,000', 1000],
  ['freight_mode', 'courier', 'Courier (DHL)'],
  ['delivery_country', 'United States', 'United States of America'],
  ['delivery_country', 'US', '美国'],
  ['overall_size', [4, 2, 1, 'in'], [101.6, 50.8, 25.4, 'mm']],
  ['thickness', [2, 'mm'], [2000, 'um']],
  ['material', 'POM', 'delrin'],
  ['material', 'SS_304', 'SUS304'],
  ['needed_by', '2027-01-12', 'January 12, 2027'],
  ['finish', 'none', '不处理'],
];
const OTHER = [
  ['material', '6061-T6', '7075-T6'],
  ['material', '6061-T6', '6061-T4'],
  ['material', '7075-T6', '7075-T73'],
  ['material', 'H62', 'C360'],
  ['material', 'Q235', 'SPCC'],
  ['material', '316', '316L'],
  ['material', '304', '316L'],
  ['material', 'ABS', 'ABS FDM'],
  ['finish', 'clear anodize', 'black anodize'],
  ['finish', 'black anodize', 'red anodize'],
  ['finish', 'hard anodize clear', 'clear anodize'],
  ['finish', 'anodize', 'clear anodize'],
  ['finish', 'bead blast, then clear anodize', 'clear anodize'],
  ['finish', 'powder coat RAL 9005', 'powder coat RAL 9016'],
  ['finish', 'clear anodize 10 um', 'clear anodize 25 um'],
  ['quantity_batch', 50, 500],
  ['quantity_batch', 50, '50 to 100'],
  ['freight_mode', 'Courier (DHL)', 'Courier (UPS)'],
  ['freight_mode', 'courier', 'air freight'],
  ['freight_mode', 'sea_lcl', 'rail'],
  ['delivery_country', 'US', 'Canada'],
  ['overall_size', [4, 2, 1, 'in'], [4, 2, 1, 'mm']],
  ['thickness', [2, 'mm'], [2.5, 'mm']],
  ['trade_term', 'DAP Seattle', 'DDP Seattle'],
];
const line = (id, field, x) => ({
  id,
  field,
  value: Array.isArray(x) ? { v: x.length === 2 ? x[0] : x.slice(0, -1), unit: x.at(-1) } : { v: x },
});
for (const [word, list, want] of [
  ['one fact', SAME, true],
  ['two facts', OTHER, false],
])
  for (const [f, a, b] of list)
    await yes(`f13 ${want ? '' : 'control: '}${f} ${JSON.stringify(a)} and ${JSON.stringify(b)} are ${word}`, () => {
      const r = [sameFact(line('a', f, a), line('b', f, b)), sameFact(line('b', f, b), line('a', f, a))];
      return r.every((x) => x === want) || r;
    });
await yes('f15 control: a POM bar still has a price', async () => {
  const R = await go([{ material: 'POM', diameter_mm: 25, length_mm: 40 }]);
  return R.status === 'ok' || said(R);
});
for (const m of ['STEEL_SPCC', 'AL_5052', 'MDF'])
  await yes(`f15 a ${m} bar: the material of the advice gives a price`, async () => {
    const t = said(await go([{ material: m, diameter_mm: 25, length_mm: 40 }])),
      a = t.match(/例如 ([A-Z]\w+)/)?.[1],
      R = a && (await go([{ material: a, diameter_mm: 25, length_mm: 40 }]));
    return R?.status === 'ok' || t;
  });
{
  const size = (v, unit) => {
    const P = json('f18-size-mm.project.json');
    for (const l of P.lines) if (l.field === 'overall_size') l.value = { ...l.value, v, unit };
    return runFull('estimate_cost', { project: put(P), freight: 'ex_works' }, env);
  };
  for (const [v, u] of [
    [[4, 2, 1], 'inch'],
    [[4, 2, 1], '"'],
    [[4000, 2000, 1000], 'mil'],
    [[0.1016, 0.0508, 0.0254], 'm'],
    [[101600, 50800, 25400], 'um'],
    [[101.6, 50.8, 25.4], 'MM'],
  ])
    await yes(`f18 a size in ${u}`, async () => {
      const R = await size(v, u);
      return near(price(R), 57.24) || [price(R), said(R)];
    });
  await yes('f18 a unit that nobody knows is named, not guessed in silence', async () => {
    const R = await size([4, 2, 1], 'cubits');
    return /cubits/.test(JSON.stringify(R.warnings || []) + said(R)) || codes(R);
  });
  await yes('f18 the page opens a size in inches in millimeters', () => {
    const q = PS.costFromRecord(json('f18-size-4x2x1-in.project.json')).request.parts[0];
    return (near(q.length_mm, 101.6) && near(q.height_mm, 25.4)) || q;
  });
}

if (failed.size) console.log('wrong items:', [...failed].join(' '));
console.log(bad ? bad + ' WRONG' : 'ALL PASS');
process.exitCode = bad ? 1 : 0;
