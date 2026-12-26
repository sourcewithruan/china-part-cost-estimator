// Version 7.1.0: thirteen faults of a step between 7.0.0 and 7.1.0 that was not published. The numbers in the names count these faults, they are not numbers of issues. Each one with its reproduction, and with neighbors that 7.0.0 had right. Run: node test/faults.test.mjs [source folder]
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
  { sameFact } = await load('same-fact.mjs'),
  PF = await load('project-fields.mjs'),
  { PLAN_REQUEST } = await load('plan-api.mjs');
const FIX = path.join(here, 'drawings', 'faults'),
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'faults-')),
  env = { ...nodeEnv(dir), today: () => '2026-12-26' };
process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
for (const f of fs.readdirSync(FIX)) fs.copyFileSync(path.join(FIX, f), path.join(dir, f));
for (const f of ['thin-box.step', 'thin-vase.step']) fs.copyFileSync(path.join(here, 'drawings', f), path.join(dir, f));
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
const cost = (parts, more = {}) =>
    runFull('estimate_cost', { parts, quantities: [50], destination: 'US', freight: 'ex_works', ...more }, env),
  price = (R) => R.answer?.factory?.factory_per_product ?? R.answer?.factory_per_product,
  near = (a, b) => Math.abs(a - b) < 0.011,
  codes = (R) => (R.warnings || []).map((w) => w.code),
  warn = (R, c) => (R.warnings || []).find((w) => w.code === c)?.detail.en,
  said = (R) => (R.errors || []).map((e) => e.detail.en).join(' '),
  json = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')),
  put = (P) => {
    const f = `p${++n}.project.json`;
    fs.writeFileSync(path.join(dir, f), JSON.stringify(P));
    return f;
  };
// Small drawings: a plate of 200 x 100 mm on the layer CUT, and further shapes on a layer of any name.
const line = (l, a, b, c, d) => `0\nLINE\n8\n${l}\n10\n${a}\n20\n${b}\n11\n${c}\n21\n${d}\n`,
  poly = (l, p, closed = 1) =>
    `0\nLWPOLYLINE\n8\n${l}\n90\n${p.length}\n70\n${closed}\n` + p.map((q) => `10\n${q[0]}\n20\n${q[1]}\n`).join(''),
  box = (l, x, y, w, h) =>
    poly(l, [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
    ]),
  plate = box('CUT', 0, 0, 200, 100);
const dxf = (s) => {
    const f = `d${++n}.dxf`;
    fs.writeFileSync(
      path.join(dir, f),
      `0\nSECTION\n2\nHEADER\n9\n$INSUNITS\n70\n4\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n${s}0\nENDSEC\n0\nEOF\n`,
    );
    return f;
  },
  AL = { material: 'AL_5052', thickness_mm: 2 },
  bends = (R) => R.parts?.[0]?.recognized?.bends ?? 0,
  part = async (s, more = AL, q) => cost([{ file: dxf(s), ...more }], q);
const flat = price(await part(plate)),
  one = price(await part(plate + line('BEND', 60, 0, 60, 100))),
  MIXED = ['BEND_OPENING', 'BEND_WINDOW', 'BEND CUTOUT', 'BEND_RELIEF', 'BEND_SLOT', '折弯和开口'];

/* ---------- 26, 27, 28, 31 layers whose names speak of bends and of openings ---------- */
for (const [f, p] of [
  ['corner-reliefs', 2.74],
  ['slits-beside-the-bends', 2.17],
])
  await yes(`26 ${f}`, async () => {
    const R = await cost([{ file: f + '.dxf', ...AL }]);
    return near(price(R), p) || [price(R), codes(R)];
  });
await yes('27 a window with open corners is no bend, and the gap is reported', async () => {
  const R = await cost([{ file: 'window-with-open-corners.dxf', ...AL }]);
  return (near(price(R), 1.96) && codes(R).includes('OPEN_CUTOUT') && bends(R) === 0) || [price(R), codes(R)];
});
await yes('28 a tray whose layer is named after the part, 4 bends stated', async () => {
  const R = await cost([{ file: 'tray.dxf', ...AL, bends: 4 }]);
  return near(price(R), 3.52) || price(R);
});
await yes('28 the same tray without the number of bends: asked', async () => {
  const R = await cost([{ file: 'tray.dxf', ...AL }]);
  return codes(R).includes('BOX_ON_CUT') || codes(R);
});
await yes('28 the tray with an opening', async () => {
  const R = await cost([{ file: 'tray-with-opening.dxf', ...AL, bends: 4 }]);
  return near(price(R), 3.71) || price(R);
});
for (const [m, p] of [
  ['MDF', 0.64],
  ['ACRYLIC', 1.13],
])
  await yes(`31 ${m} board with a hinge of slits`, async () => {
    const R = await cost([{ file: 'board-with-hinge.dxf', material: m, thickness_mm: 3 }]);
    return (near(price(R), p) && bends(R) === 0) || [price(R), codes(R)];
  });
for (const l of MIXED) {
  await yes(
    `26 control: ${l}, two lines from edge to edge are 2 bends, and the result says how many, where, and how to undo it`,
    async () => {
      const s = plate + line(l, 60, 0, 60, 100) + line(l, 140, 0, 140, 100),
        R = await part(s),
        w = warn(R, 'LINES_AS_BENDS') || '',
        U = await part(s, { ...AL, dxf_layers: { [l]: 'cut' } });
      return (
        (bends(R) === 2 &&
          /\b2\b/.test(w) &&
          w.includes(l) &&
          w.includes(`dxf_layers: {"${l}": "cut"}`) &&
          bends(U) === 0 &&
          near(price(U), flat)) || [price(R), bends(R), w, price(U)]
      );
    },
  );
  await yes(`26 control: ${l}, a line that ends 3 mm from both edges is asked about`, async () => {
    const R = await part(plate + line(l, 60, 3, 60, 97));
    return (bends(R) === 0 && near(price(R), flat)) || [price(R), bends(R)];
  });
  await yes(`26 control: ${l} beside a layer that only holds bends is cut, as in 7.0.0`, async () => {
    const R = await part(plate + line('BEND', 60, 0, 60, 100) + line(l, 140, 0, 140, 100));
    return (bends(R) === 1 && !codes(R).includes('LINES_AS_BENDS')) || [price(R), bends(R)];
  });
  await yes(`26 control: ${l} also holds the outline: as in 7.0.0`, async () => {
    const R = await part(box(l, 0, 0, 200, 100) + line(l, 60, 0, 60, 100));
    return (bends(R) === 0 && !codes(R).includes('LINES_AS_BENDS')) || [price(R), bends(R)];
  });
  await yes(`31 control: ${l}, lines from edge to edge do not make sheet metal of acrylic`, async () => {
    const R = await part(plate + line(l, 60, 0, 60, 100), { material: 'ACRYLIC', thickness_mm: 3 }),
      F = await part(plate, { material: 'ACRYLIC', thickness_mm: 3 });
    return (
      (R.parts[0].recognized.process === 'laser_cut_plastic_or_wood' && bends(R) === 0 && near(price(R), price(F))) || [
        price(R),
        price(F),
        codes(R),
      ]
    );
  });
}
for (const l of ['BEND', 'BEND_LINE', 'FOLD', '折弯'])
  await yes(`26 control: ${l} speaks of bends only: counted without a remark`, async () => {
    const R = await part(plate + line(l, 60, 0, 60, 100));
    return (near(price(R), one) && bends(R) === 1 && !codes(R).includes('LINES_AS_BENDS')) || [price(R), codes(R)];
  });
for (const l of ['WINDOW', 'OPENINGS', 'RELIEF'])
  await yes(`26 control: ${l} speaks of openings only: a line is no bend`, async () => {
    const R = await part(plate + line(l, 60, 0, 60, 100));
    return bends(R) === 0 || [price(R), codes(R)];
  });

/* ---------- 29, 32 the process that an error suggests ---------- */
const advice = async (q) => {
  const R = await cost([q]),
    t = said(R),
    p = t.match(/Write process: (\w+)/)?.[1],
    next = { ...q, process: p };
  for (const m of t.matchAll(/(\w+_mm): ([\d.]+)/g)) next[m[1]] = +m[2];
  for (const f of (t.match(/without ([\w, ]+)/)?.[1] || '').split(', ')) delete next[f];
  const S = p && (await cost([next]));
  return [p, S && price(S), t];
};
for (const [m, from] of [
  ['PC', 'sheet_metal'],
  ['AL_6061', 'laser_cut_plastic_or_wood'],
  ['POM', 'sheet_metal'],
  ['ABS', 'sheet_metal'],
])
  await yes(`29 a block of ${m}, 20 mm: milled, and the advice gives a price`, async () => {
    const [p, v, t] = await advice({ process: from, material: m, length_mm: 60, width_mm: 40, thickness_mm: 20 });
    return (p === 'cnc_milling' && v > 0) || [p, v, t];
  });
for (const [m, from, want] of [
  ['PC', 'sheet_metal', 'laser_cut_plastic_or_wood'],
  ['ABS', 'sheet_metal', 'laser_cut_plastic_or_wood'],
  ['AL_6061', 'laser_cut_plastic_or_wood', 'sheet_metal'],
  ['MDF', 'sheet_metal', 'laser_cut_plastic_or_wood'],
])
  await yes(`29 control: 3 mm of ${m} is a plate`, async () => {
    const [p, v, t] = await advice({ process: from, material: m, length_mm: 90, width_mm: 55, thickness_mm: 3 });
    return (p === want && v > 0) || [p, v, t];
  });
for (const [m, want, v] of [
  ['ACRYLIC', 'laser_cut_plastic_or_wood', 0.64],
  ['STEEL_SPCC', 'sheet_metal', 1.34],
]) {
  await yes(`32 a flat disc of ${m} from a STEP file`, async () => {
    const [p, got, t] = await advice({ file: 'disc-100x3.step', material: m, process: 'cnc_turning' });
    return (p === want && near(got, v)) || [p, got, t];
  });
  await yes(`32 a flat disc of ${m} by its dimensions`, async () => {
    const [p, got, t] = await advice({ diameter_mm: 100, length_mm: 3, material: m, process: 'cnc_turning' });
    return (p === want && got > 0) || [p, got, t];
  });
  await yes(`32 control: a long bar of ${m}: another material`, async () => {
    const [p, , t] = await advice({ diameter_mm: 25, length_mm: 40, material: m, process: 'cnc_turning' });
    return (p === undefined && /makes no round bar/.test(t)) || t;
  });
}

/* ---------- 30 gaps ---------- */
await yes('30 a gap of 2 mm can be closed, a notch of 40 mm is only explained', async () => {
  const R = await cost([{ file: 'window-and-wide-notch.dxf', ...AL }]),
    w = R.warnings.filter((x) => x.code === 'OPEN_CUTOUT').map((x) => x.detail.en);
  return (
    (w.some((x) => /close_gaps_mm/.test(x)) && w.some((x) => /notch at the edge/.test(x) && !/close_gaps_mm: (?:[6-9]|\d\d)/.test(x))) || w
  );
});

/* ---------- 35, 41 the country of the record and the port of the schedule ---------- */
const sched = (f, lang = 'en') => runFull('plan_schedule', { project: f }, env),
  port = (land, dest, more = {}) => {
    const P = json('us-east-chosen.project.json');
    P.lines.find((l) => l.field === 'delivery_country').value.v = land;
    if (dest) P.schedule.destination = dest;
    else delete P.schedule.destination;
    Object.assign(P.schedule, more);
    return sched(put(P));
  },
  arrives = (R) =>
    R.plans?.typical?.arrival ??
    JSON.stringify(R)
      .match(/2027-\d\d-\d\d/g)
      ?.at(-1);
await yes('35 the chosen port stays, with a note that names Mexico: September 16, 2027', async () => {
  const R = await sched('us-east-chosen.project.json'),
    t = page('plan_schedule', R, 'en');
  return (
    (R.status === 'ok' &&
      t.includes('September 16, 2027') &&
      /Mexico/.test(warn(R, 'TWO_VALUES')) &&
      /US_EAST/.test(warn(R, 'TWO_VALUES'))) || [said(R), t.slice(0, 300)]
  );
});
for (const land of ['Italy', 'Japan', '墨西哥', 'Mexico City, Mexico'])
  await yes(`35 the same for ${land}`, async () => {
    const R = await port(land, 'US_WEST');
    return (R.status === 'ok' && (warn(R, 'TWO_VALUES') || '').includes(land)) || [said(R), codes(R)];
  });
await yes('35 control: Mexico without a port has no dates', async () => {
  const R = await port('Mexico');
  return (R.status === 'error' && /Mexico/.test(said(R))) || codes(R);
});
await yes('35 control: a port that nobody chose does not replace Mexico', async () => {
  const R = await port('Mexico', 'US_WEST', { not_chosen: ['destination'] });
  return (R.status === 'error' && /Mexico/.test(said(R))) || codes(R);
});
await yes('35 control: Germany has times of its own, a US port does not replace it', async () => {
  const a = await port('Germany', 'US_WEST'),
    b = await port('Germany');
  return (
    (arrives(a) === arrives(b) && /for DE, because the country/.test(warn(a, 'TWO_VALUES')) && !warn(b, 'TWO_VALUES')) || [
      arrives(a),
      arrives(b),
      warn(a, 'TWO_VALUES'),
      warn(b, 'TWO_VALUES'),
    ]
  );
});
for (const [land, dest] of [
  ['USA, Chicago', 'US_WEST'],
  ['U.S.', 'US_WEST'],
  ['U.S.A.', 'US_EAST'],
  ['Chicago, United States', 'US_EAST'],
  ['美国芝加哥', 'US_WEST'],
  ['California', 'US_WEST'],
  ['New York', 'US_EAST'],
  ['Europe', 'EU_NORTH'],
  ['Europe', 'DE'],
  ['Munich, Germany', 'DE'],
  ['Paris, France', 'EU_NORTH'],
  ['United States', 'US_WEST'],
])
  await yes(`41 ${land} and ${dest} fit together`, async () => {
    const R = await port(land, dest);
    return (R.status === 'ok' && !codes(R).includes('TWO_VALUES')) || [said(R), warn(R, 'TWO_VALUES')];
  });
for (const [land, dest] of [
  ['Springfield', 'US_WEST'],
  ['California', 'US_EAST'],
  ['San Diego, CA', 'US_WEST'],
  ['Europe', 'US_EAST'],
])
  await yes(`41 control: ${land} and ${dest}: asked, with dates`, async () => {
    const R = await port(land, dest);
    return (R.status === 'ok' && (warn(R, 'TWO_VALUES') || '').includes(land)) || [said(R), codes(R)];
  });
await yes('41 the countries with times are those that plan_schedule reads', () => {
  const names = JSON.stringify(PLAN_REQUEST.fields.destination.values),
    far = (c) => PF.against(c, 'US_EAST') === 'far',
    miss = ['Germany', 'Netherlands', 'France', 'Belgium', 'United Kingdom', 'Australia'].filter((c) => far(c) || !names.includes(c));
  return (!miss.length && !['US', 'CA', 'EU'].some(far) && ['Mexico', 'Japan', 'Italy'].every(far)) || miss;
});

/* ---------- 36 finishes ---------- */
const fin = (a, b) => {
  const l = (id, v) => ({ id, field: 'finish', value: { v } }),
    r = [sameFact(l('a', a), l('b', b)), sameFact(l('b', b), l('a', a))];
  return r[0] === r[1] ? r[0] : r;
};
for (const f of ['colors-swapped', 'no-paint'])
  await yes(`36 ${f}: the warning names both lines`, async () => {
    const R = await runFull('estimate_cost', { project: f + '.project.json' }, env),
      t = warn(R, 'TWO_VALUES') || '',
      P = json(f + '.project.json'),
      v = P.lines.filter((l) => l.field === 'finish').map((l) => l.value.v);
    return (v.length === 2 && v.every((x) => t.includes(x))) || t;
  });
for (const [a, b] of [
  ['Powder coat black outside, white inside', 'Powder coat white outside, black inside'],
  ['喷粉，外面黑色，里面白色', '喷粉，外面白色，里面黑色'],
  ['喷粉，不喷漆', '喷漆，不喷粉'],
  ['Powder coat, not anodized', 'Anodized, not powder coated'],
  ['Black powder coat without paint', 'Black paint without powder coat'],
  ['anodize the lid, powder coat the base', 'powder coat the lid, anodize the base'],
  ['bead blast, then clear anodize', 'clear anodize, then bead blast'],
  ['Powder coat outside only', 'Powder coat inside only'],
  ['black powder coat', 'white powder coat'],
])
  await yes(`36 "${a}" is not "${b}"`, () => fin(a, b) === false || fin(a, b));
for (const [a, b] of [
  ['Powder coat, outside black, inside white', 'Powder coat, black outside, white inside'],
  ['Powder coat, outside black, inside white', 'Inside white, outside black, powder coat'],
  ['外面喷粉黑色，里面白色', '里面白色，外面喷粉黑色'],
  ['Powder coat, no paint', 'No paint, powder coated'],
  ['bead blast, then clear anodize', '喷砂后本色氧化'],
  ['喷砂 本色氧化', 'sandblast, clear anodize'],
  ['hard anodize, black', 'black hard anodized'],
  ['Powder coat RAL 9005 black', 'black powder coat, RAL 9005'],
  ['Clear anodize', '本色阳极氧化'],
])
  await yes(`36 control: "${a}" is "${b}"`, () => fin(a, b) === true || fin(a, b));

/* ---------- 40 a comma in a quantity ---------- */
const many = async (v, more = {}) => {
  const P = json('5-or-10.project.json');
  P.lines.find((l) => l.field === 'quantity_batch').value.v = v;
  Object.assign(P, more);
  return runFull('estimate_cost', { project: put(P), freight: 'ex_works' }, env);
};
for (const v of ['5,10', '1,5', '10,00', '5 or 10', '5、10', '1,000,5'])
  await yes(`40 "${v}" is no number: the result asks which quantity is meant`, async () => {
    const R = await many(v);
    return (
      (R.status === 'error' && said(R).includes(`reads "${v}"`) && /Which quantity is meant/.test(said(R))) || [R.answer?.quantity, said(R)]
    );
  });
for (const [v, want] of [
  ['1,000', 1000],
  ['50 sets', 50],
  ['50', 50],
  [50, 50],
  ['1,000 pcs', 1000],
])
  await yes(`40 control: ${JSON.stringify(v)} is ${want}`, async () => {
    const R = await many(v);
    return R.answer?.quantity === want || said(R);
  });
await yes('40 with other quantities in the record the price stands, and the unclear one is named', async () => {
  const R = await many('5,10', { cost_inputs: { quantities: [20, 50] } });
  return (
    (R.answer?.quantity === 20 &&
      /"5,10"/.test(warn(R, 'QUANTITY_NOT_CLEAR')) &&
      page('estimate_cost', R, 'en').split('\n')[0].includes('"5,10"')) || [R.answer?.quantity, codes(R)]
  );
});
await yes('40 control: a quantity in the request settles it', async () => {
  const P = json('5-or-10.project.json'),
    R = await runFull('estimate_cost', { project: put(P), quantities: [5, 10], freight: 'ex_works' }, env);
  return (R.answer?.quantity === 5 && !codes(R).includes('QUANTITY_NOT_CLEAR')) || [said(R), codes(R)];
});

/* ---------- small texts ---------- */
const size = async (v, unit) => {
  const P = json('no-order.project.json');
  Object.assign(P.lines.find((l) => l.field === 'overall_size').value, { v, unit });
  return runFull('estimate_cost', { project: put(P), quantities: [50], destination: 'US', freight: 'ex_works' }, env);
};
await yes('s1 a size with a missing side does not say that mm is unknown', async () => {
  const R = await size([80, 50, null], 'mm');
  return (
    (R.status === 'error' && /height_mm/.test(JSON.stringify(R.errors)) && !codes(R).includes('UNIT_NOT_KNOWN')) || [said(R), codes(R)]
  );
});
await yes('s1 control: a unit that is no length is named', async () =>
  codes(await size([80, 50, 20], 'furlong')).includes('UNIT_NOT_KNOWN'),
);
await yes('s2 an aluminum part and a POM part: only the POM part is said to be printed in nylon', async () => {
  const R = await cost([
      { name: 'housing', file: 'thin-box.step', material: 'AL_6061' },
      { name: 'knob', file: 'thin-vase.step', material: 'POM' },
    ]),
    l =
      page('estimate_cost', R, 'en')
        .split('\n')
        .find((x) => /^- 3D printing \(/.test(x)) || '';
  return (/only knob, while housing stays/.test(l) && /Acetal/.test(l) && !/Aluminum/.test(l)) || l;
});
await yes('s2 control: two parts that can both be printed', async () => {
  const R = await cost([
      { name: 'housing', file: 'thin-box.step', material: 'ABS' },
      { name: 'knob', file: 'thin-vase.step', material: 'POM' },
    ]),
    l =
      page('estimate_cost', R, 'en')
        .split('\n')
        .find((x) => /^- 3D printing \(/.test(x)) || '';
  return (/printed in/.test(l) && !/only|stays/.test(l)) || l;
});

if (failed.size) console.log('wrong items:', [...failed].join(' '));
console.log(bad ? bad + ' WRONG' : 'ALL PASS');
process.exitCode = bad ? 1 : 0;
