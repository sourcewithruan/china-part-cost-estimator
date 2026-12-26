// Version 7.1.0 on the pages, in a real browser. The numbers in the names are those of settled.test.mjs, not numbers of issues. Tested are where the goods go, a saved port, a quantity such as "50,100", and the layers of 28 and 29, each in the sizes of a computer and a phone. Run: node test/settled-pages.test.mjs [folder with the built pages]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser } from './browser.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)),
  root = path.resolve(process.argv[2] || path.join(here, '..', '..')),
  FIX = path.join(here, 'drawings', 'settled'),
  COST = 'part-cost-estimate.html',
  PLAN = 'delivery-date-planner.html';
let bad = 0;
const failed = new Set(),
  yes = (name, v) => {
    if (v !== true) {
      bad++;
      failed.add(name.split(' ')[0]);
      console.log('WRONG', name, JSON.stringify(v)?.slice(0, 600));
    } else console.log('ok', name);
  };
const B = await browser('--window-size=1366,768');
if (!B) {
  console.log('No Edge or Chrome found. Set BROWSER.');
  process.exit(1);
}
process.on('uncaughtException', async (e) => {
  console.log('FAIL', e.message);
  await B.close();
  process.exit(1);
});
const json = (f) => JSON.parse(fs.readFileSync(path.join(FIX, f + '.project.json'), 'utf8')),
  rest = (ms) => new Promise((r) => setTimeout(r, ms)),
  SIZES = [
    [1366, 768],
    [375, 812],
    [375, 667],
  ],
  MARK = /not in the project|please choose it here/;
async function open(page, project) {
  const T = await B.open(path.join(root, page));
  await T.run('localStorage.clear(); location.reload();').catch(() => {});
  for (let i = 0; i < 100; i++) {
    await rest(60);
    if (
      await T.run(
        'return document.readyState === "complete" && !!window.ruanTools && document.querySelectorAll("nav button, .steps button").length > 0',
      ).catch(() => false)
    )
      break;
  }
  if (project) await T.run(`await ruanTools.open_project(${JSON.stringify(project)}); await new Promise(r => setTimeout(r, 400));`);
  const step = async (k) =>
    T.run(
      `document.querySelector('.toast')?.remove(); const b = [...document.querySelectorAll('nav button, .steps button, header button')].filter(x => /^s?t?\\d|step/.test(x.dataset.k || '')); b[${k - 1}].click(); await new Promise(r => setTimeout(r, 200)); const cut = [document.documentElement.scrollHeight - innerHeight], see = () => { for (const p of document.querySelectorAll('.panel')) if (p.offsetHeight) cut.push(p.scrollHeight - p.clientHeight); }; see(); return { text: document.body.innerText, cut: Math.max(...cut) };`,
    );
  return {
    step,
    run: (c) => T.run(c),
    size: T.size,
    dest: () => T.run('return document.querySelector("[data-k=dest]").value'),
    choose: (v) =>
      T.run(
        `{ const e = document.querySelector('[data-k=dest]'); e.value = '${v}'; e.dispatchEvent(new Event('change', { bubbles: true })); await new Promise(r => setTimeout(r, 250)); }`,
      ),
    msgs: () => T.run('return [...document.querySelectorAll(".msg")].map(m => m.innerText).join(" | ")'),
    saved: () => T.run('return ruanTools.project()'),
    text: () => T.run('return await ruanTools.text_for_ai()'),
    close: async () => {
      if (T.errors.length) yes(`${page} no error in the browser`, T.errors.slice(0, 2));
      await T.close();
    },
  };
}
const record = (land, port) => {
    const P = json('us-west-coast');
    P.lines.find((l) => l.field === 'delivery_country').value.v = land;
    if (port) P.schedule.destination = port;
    else delete P.schedule.destination;
    return P;
  },
  plan = async (land, port) => {
    const o = await open(PLAN, record(land, port));
    await o.step(1);
    return o;
  },
  spot = (o) =>
    o.run(
      'const e = document.querySelector("[data-k=dest]"); let n = e.parentElement; while (n && !/Destination/.test(n.innerText)) n = n.parentElement; return n.innerText.replace(e.innerText, "").slice(0, 300)',
    );

/* ---------- 26, 31, 32, 35, 37 the destination ---------- */
for (const [land, port, key, word] of [
  ['US West Coast', null, 'USW', null],
  ['Belgium', null, 'EU', null],
  ['Toronto, Canada', 'US_EAST', 'USE', /Toronto, Canada/],
  ['USA', 'CA_WEST', 'USE', /CA_WEST|western Canada|West/i],
  ['USA, Chicago', 'US_WEST', 'USW', null],
  ['US West Coast', 'US_EAST', 'USE', /US West Coast/],
]) {
  const o = await plan(land, port),
    d = await o.dest(),
    m = await o.msgs();
  yes(
    `${port ? 31 : land === 'Belgium' ? 35 : 26} ${land}${port ? ' with ' + port : ''}: the page chooses ${key}${word ? ' and says why' : ' without a message'}`,
    (d === key && (word ? word.test(m) : !/goods go to/.test(m))) || [d, m],
  );
  await o.close();
}
for (const [n, land, word] of [
  [26, 'Los Angeles, USA', /Los Angeles, USA/],
  [32, 'USA / Germany', /more than one country/],
  [32, 'Mexico', /Mexico/],
]) {
  const o = await plan(land),
    t = (await o.step(1)).text,
    m = await o.msgs();
  yes(
    `${n} ${land}: the page asks, and does not decide without a word`,
    (word.test(m) && MARK.test(t) && MARK.test(await spot(o))) || [m, await spot(o)],
  );
  await o.choose('USW');
  yes(`${n} ${land}: after the choice the mark is gone`, !MARK.test(await spot(o)) || (await spot(o)));
  const P = await o.saved();
  await o.close();
  const p = await open(PLAN, P);
  yes(
    `${n} ${land}: the chosen port is there after opening the file`,
    (P.schedule.destination === 'US_WEST' && (await p.dest()) === 'USW') || [P.schedule, await p.dest()],
  );
  await p.close();
}
{
  let o = await open(PLAN, json('canada'));
  let t = (await o.step(1)).text,
    m = await o.msgs();
  yes(
    '37 Canada without a coast is said as it is',
    (/names Canada \(L\d+\) without a coast\. The dates here are for eastern Canada\./.test(m) &&
      !/No times are stored/.test(t) &&
      MARK.test(t) &&
      (await o.dest()) === 'CAE') || [m, await o.dest()],
  );
  await o.choose('CAW');
  m = await o.msgs();
  const P = await o.saved();
  yes('37 after the choice the sentence is gone', (!/without a coast/.test(m) && P.schedule.destination === 'CA_WEST') || [m, P.schedule]);
  await o.close();
  o = await open(PLAN, P);
  await o.step(1);
  yes(
    '37 the choice is still there, without a message',
    ((await o.dest()) === 'CAW' && !/without a coast/.test(await o.msgs())) || [await o.dest(), await o.msgs()],
  );
  await o.close();
}
{
  let P = json('us-west-coast');
  for (let i = 0; i < 2; i++) {
    const o = await open(PLAN, P);
    await o.step(1);
    if (!i) await o.choose('CAE');
    P = await o.saved();
    const t = await o.text();
    await o.close();
    yes(
      `31 a port across the border, saved ${i + 1} time(s)`,
      (P.schedule.destination === 'CA_EAST' &&
        P.lines.find((l) => l.field === 'delivery_country').value.v === 'US West Coast' &&
        /Canada/.test(t)) || [P.schedule, t.slice(0, 300)],
    );
  }
}

/* ---------- 27 a quantity with a comma ---------- */
{
  const o = await open(COST, json('50-or-100')),
    t = [];
  for (const k of [3, 4, 5]) t.push((await o.step(k)).text);
  t.push(await o.text());
  const P = await o.saved(),
    all = t.join('\n');
  yes('27 the cost page asks which quantity is meant in step 3', /"50,100"/.test(t[0]) || t[0].slice(0, 600));
  yes(
    '27 no step and no request to factories works with 50,100 products',
    (!/50100|quote the items below at 50,100|One product at 50,100/.test(all) && !JSON.stringify(P.cost_inputs || {}).includes('50100')) ||
      all.slice(0, 900),
  );
  await o.close();
}
{
  const o = await open(PLAN, json('50-or-100')),
    t = (await o.step(1)).text,
    q = await o.run('return document.querySelector("[data-k=qty]")?.value');
  yes(
    '27 the date page keeps its own quantity, marked, and names what the record reads',
    (/"50,100"/.test(t) && !/50100/.test(String(q))) || [q, t.slice(0, 600)],
  );
  await o.close();
}

/* ---------- 28, 29 layers ---------- */
const drop = async (o, f, more = '') =>
  o.run(
    `const dt = new DataTransfer(); dt.items.add(new File([${JSON.stringify(fs.readFileSync(path.join(FIX, f), 'latin1'))}], '${f}')); document.body.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer: dt })); await new Promise(r => setTimeout(r, 1500)); ${more} return document.body.innerText`,
  );
{
  const o = await open(COST),
    t = await drop(o, 'tray.dxf');
  yes('28 the page asks whether the rectangle holds bend lines', /119 mm × 59 mm on the layer WINDOW_TRAY/.test(t) || t.slice(0, 800));
  await o.close();
}
{
  const o = await open(COST),
    t = await drop(o, 'hole-with-axes.dxf');
  yes(
    '29 the axes of a hole are not counted as bends',
    (/2 lines run from edge to edge/.test(t) && !/are counted as 2 bends/.test(t)) || t.slice(0, 800),
  );
  await o.close();
}

/* ---------- nothing is cut off ---------- */
{
  const wrong = [];
  for (const [page, ks, list] of [
    [
      PLAN,
      [1],
      [
        ['us-west-coast'],
        ['canada'],
        ['50-or-100'],
        ['Los Angeles, USA'],
        ['USA', 'CA_WEST'],
        ['Toronto, Canada', 'US_EAST'],
        ['USA / Germany'],
      ],
    ],
    [COST, [3], [['50-or-100'], ['canada'], ['USA / Germany']]],
  ])
    for (const [a, port] of list) {
      const o = await open(page, /[A-Z]/.test(a) ? record(a, port) : json(a));
      for (const [w, h] of SIZES) {
        await o.size(w, h);
        for (const l of ['中文', 'English']) {
          await o.run(
            `[...document.querySelectorAll('button')].find(b => b.innerText === '${l}')?.click(); await new Promise(r => setTimeout(r, 200));`,
          );
          for (const k of ks) {
            const r = await o.step(k);
            if (r.cut > 0) wrong.push([page, a, port, w, h, l, r.cut]);
          }
        }
      }
      await o.close();
    }
  yes('fit the order step of both pages fits with every new message', !wrong.length || wrong);
}

await B.close();
if (failed.size) console.log('wrong items:', [...failed].join(' '));
console.log(bad ? bad + ' WRONG' : 'ALL PASS');
process.exitCode = bad ? 1 : 0;
