// The repairs after the seventh version on the three pages, in a real browser: defaults that nobody chose stay marked after saving, a settled country, dates of objections, the part that is not in the price, sizes in inches. Run: node test/closing-pages.test.mjs [folder with the built pages]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser } from './browser.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)),
  root = path.resolve(process.argv[2] || path.join(here, '..', '..')),
  FIX = path.join(here, 'drawings', 'closing'),
  COST = 'part-cost-estimate.html',
  PLAN = 'delivery-date-planner.html',
  MAP = 'decision-map.html';
let bad = 0;
const failed = new Set(),
  yes = (name, v) => {
    if (v !== true) {
      bad++;
      failed.add(name.split(' ')[0]);
      console.log('WRONG', name, JSON.stringify(v)?.slice(0, 500));
    } else console.log('ok', name);
  };
const B = await browser('--window-size=1366,900');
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
  here2 = /not in the project, please set it here/g,
  count = (t, re) => (t.match(re) || []).length;
// Opens a record on a page: { text (copy for an AI), saved (the record that the page would save), step(n) }.
async function open(page, project, work) {
  const T = await B.open(path.join(root, page));
  await T.run('localStorage.clear(); location.reload();').catch(() => {});
  for (let i = 0; i < 100; i++) {
    await new Promise((r) => setTimeout(r, 60));
    if (
      await T.run(
        'return document.readyState === "complete" && !!window.ruanTools && document.querySelectorAll("nav button, .steps button").length > 0',
      ).catch(() => false)
    )
      break;
  }
  await T.run(`await ruanTools.open_project(${JSON.stringify(project)}); await new Promise(r => setTimeout(r, 400));`);
  const o = {
    step: async (k) => {
      const t = await T.run(
        `const b = [...document.querySelectorAll('nav button, .steps button, header button')].filter(x => /^s?t?\\d|step/.test(x.dataset.k || '')); b[${k - 1}].click(); await new Promise(r => setTimeout(r, 200)); return [document.body.innerText, document.documentElement.scrollHeight - innerHeight];`,
      );
      if (t[1] > 0) yes(`${page} step ${k} fits on one screen`, t[1]);
      return t[0];
    },
    run: (c) => T.run(c),
    saved: () => T.run('return ruanTools.project()'),
    text: () => T.run('return await ruanTools.text_for_ai()'),
  };
  const r = await work(o);
  if (T.errors.length) yes(`${page} no error in the browser`, T.errors.slice(0, 2));
  await T.close();
  return r;
}
const set = (k, v) =>
  `{ const e = document.querySelector('[data-k=${k}]'); e.value = '${v}'; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); await new Promise(r => setTimeout(r, 250)); }`;

/* ---------- 7 saved defaults ---------- */
{
  const P = await open(COST, json('m05-no-order'), async (o) => {
    yes('f07 control: before saving, three fields are marked', count(await o.step(3), here2) === 3);
    return o.saved();
  });
  await open(COST, P, async (o) => {
    const t = await o.step(3),
      four = await o.step(4),
      c = await o.text();
    yes('f07 saved and opened again: the three fields are still marked', count(t, here2) === 3 || t.slice(0, 500));
    yes('f07 step 4 names the defaults', /Assumed, not given: quantities, destination, freight/i.test(four) || four.slice(0, 900));
    yes(
      'f07 the copied text names them before the price',
      (/Nobody chose these values/.test(c) && c.indexOf('Nobody chose') < c.indexOf('per product')) || c.slice(0, 400),
    );
    yes('f07 saved twice', /freight/.test(JSON.stringify((await o.saved()).cost_inputs.not_chosen || null)));
  });
}
{
  const P = await open(COST, json('m05-no-order'), async (o) => {
    await o.step(3);
    await o.run(set('q1', '60') + set('dest', 'DE'));
    return o.saved();
  });
  await open(COST, P, async (o) => {
    const t = await o.step(3),
      c = await o.text();
    yes(
      'f07 a value filled in on the page is chosen, the rest is not',
      (count(t, here2) === 1 && /Freight\s+not in the project/.test(t) && !/Nobody chose[^.]*(destination|quantit)/.test(c)) || [
        t.slice(0, 600),
        c.slice(0, 300),
      ],
    );
  });
}
{
  const P = await open(PLAN, json('m05-no-order'), async (o) => o.saved());
  await open(PLAN, P, async (o) => {
    const t = await o.step(1),
      c = await o.text();
    yes(
      'f07 the date page: saved and opened again, the fields are still marked',
      (count(t, here2) >= 3 && /Nobody chose these values/.test(c)) || [count(t, here2), c.slice(0, 400)],
    );
  });
  await open(COST, P, async (o) => {
    const t = await o.step(3);
    yes('f07 the cost page opens what the date page saved: still nobody chose it', count(t, here2) === 3 || count(t, here2));
  });
}
{
  const P = await open(COST, json('bracket'), async (o) => o.saved());
  await open(COST, P, async (o) =>
    yes(
      'f07 control: settled values are not marked after saving',
      count(await o.step(3), here2) === 0 && !/Nobody chose/.test(await o.text()),
    ),
  );
}

/* ---------- 8 a settled country without stored times ---------- */
{
  const P = await open(PLAN, json('m05-country-Japan'), async (o) => {
    const t = await o.step(1);
    yes('f08 the page says for which place the dates are', (/goods go to Japan/.test(t) && /US West/i.test(t)) || t.slice(0, 500));
    yes('f08 and so does the copied text', /goods go to Japan/.test(await o.text()));
    return o.saved();
  });
  yes('f08 the default place is not saved as chosen', P.schedule.destination === undefined || P.schedule);
  await open(PLAN, P, async (o) => yes('f08 opened again: still said', /goods go to Japan/.test(await o.step(1))));
}
{
  const P = await open(PLAN, json('m05-country-Japan'), async (o) => {
    await o.step(1);
    await o.run(set('dest', 'USE'));
    return o.saved();
  });
  yes('f08 control: a place that somebody chose is saved', P.schedule.destination === 'US_EAST' || P.schedule);
}

/* ---------- 9 dates of objections ---------- */
for (const f of ['january-12', 'zh-date', 'slash', 'iso'])
  await open(MAP, json('f09-' + f), async (o) =>
    yes(
      `f09 ${f === 'iso' ? 'control: ' : ''}${f}: step 1, step 2 and the text`,
      (/\bCheck\b/.test(await o.step(1)) &&
        /objected after the decision/i.test(await o.step(2)) &&
        /objected after the decision/i.test(await o.text())) ||
        (await o.text()).slice(0, 500),
    ),
  );
await open(MAP, json('f09-before-decision'), async (o) =>
  yes('f09 control: an objection before the decision', !/objected after the decision/i.test((await o.step(2)) + (await o.text()))),
);
{
  const P = json('f09-january-12');
  P.decisions[0].discussion[0].children[0].said_on = 'Jan 12';
  await open(MAP, P, async (o) =>
    yes(
      'f09 a date that cannot be read',
      (/cannot be read/i.test(await o.step(2)) && /cannot be read/i.test(await o.text())) || (await o.step(2)).slice(0, 600),
    ),
  );
}

/* ---------- 17 what the price does not hold ---------- */
for (const [f, re] of [
  ['s07-process-missing', /knob is not counted: process not stated/],
  ['f17-two-plates-one-too-thick', /rib is not counted: 25 mm is too thick/],
])
  await open(COST, json(f), async (o) => {
    const t = await o.step(4);
    yes(`f17 ${f}: beside the price`, re.test(t) || t.slice(0, 900));
  });
await open(COST, json('bracket'), async (o) =>
  yes('f17 control: a complete price has no such line', !/is not counted/.test(await o.step(4))),
);
{
  const P = json('f17-two-plates-one-too-thick');
  await open(COST, P, async (o) => {
    await o.step(3);
    await o.run(set('q1', '40'));
    yes('f17 the reason stays after a change', /rib is not counted/.test(await o.step(4)));
  });
}

/* ---------- 18 sizes in inches ---------- */
for (const f of ['f18-size-4x2x1-in', 'f18-size-mm'])
  await open(COST, json(f), async (o) => {
    const one = await o.step(1),
      four = await o.step(4);
    yes(
      `f18 ${f}: 101.6 × 50.8 × 25.4 mm, $155`,
      (/101\.6 × 50\.8 × 25\.4 mm/.test(one) && /\$155\b/.test(four)) || [one.slice(200, 500), four.slice(200, 700)],
    );
  });

await B.close();
if (failed.size) console.log('wrong items:', [...failed].join(' '));
console.log(bad ? bad + ' WRONG' : 'ALL PASS');
process.exitCode = bad ? 1 : 0;
