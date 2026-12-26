// Version 7.1.0 on the pages, in a real browser. The numbers in the names are those of faults.test.mjs, not numbers of issues. Tested are the button that closes gaps, a chosen port after saving, defaults that a person confirms, an unclear quantity, and step 4 with many parts, each in the sizes of a computer and a phone. Run: node test/faults-pages.test.mjs [folder with the built pages]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser } from './browser.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)),
  root = path.resolve(process.argv[2] || path.join(here, '..', '..')),
  FIX = path.join(here, 'drawings', 'faults'),
  COST = 'part-cost-estimate.html',
  PLAN = 'delivery-date-planner.html';
let bad = 0;
const failed = new Set(),
  yes = (name, v) => {
    if (v !== true) {
      bad++;
      failed.add(name.split(' ')[0]);
      console.log('WRONG', name, JSON.stringify(v)?.slice(0, 500));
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
  count = (t, re) => (t.match(re) || []).length,
  SIZES = [
    [1366, 768],
    [375, 812],
    [375, 667],
  ];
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
  // The text of a step, and how much of it does not fit: the page, then every panel.
  const step = async (k) =>
    T.run(
      `document.querySelector('.toast')?.remove(); const b = [...document.querySelectorAll('nav button, .steps button, header button')].filter(x => /^s?t?\\d|step/.test(x.dataset.k || '')); b[${k - 1}].click(); await new Promise(r => setTimeout(r, 200)); const cut = [document.documentElement.scrollHeight - innerHeight], see = () => { for (const p of document.querySelectorAll('.panel')) if (p.offsetHeight) cut.push(p.scrollHeight - p.clientHeight); }; see(); const tabs = [...document.querySelectorAll('[role=tab]')]; for (const t of tabs) { t.click(); await new Promise(r => setTimeout(r, 60)); see(); } tabs[0]?.click(); await new Promise(r => setTimeout(r, 60)); return { text: document.body.innerText, cut: Math.max(...cut) };`,
    );
  return {
    step,
    run: (c) => T.run(c),
    size: T.size,
    saved: () => T.run('return ruanTools.project()'),
    text: () => T.run('return await ruanTools.text_for_ai()'),
    close: async () => {
      if (T.errors.length) yes(`${page} no error in the browser`, T.errors.slice(0, 2));
      await T.close();
    },
  };
}
// Like a person: the browser itself decides whether the field reports a change.
const type = (k, v) =>
    `{ const e = document.querySelector('[data-k=${k}]'); e.focus(); e.select(); document.execCommand('insertText', false, '${v}'); e.blur(); await new Promise(r => setTimeout(r, 250)); }`,
  press = (k) => `document.querySelector('[data-k=${k}]')?.click(); await new Promise(r => setTimeout(r, 250));`;

/* ---------- 30 the button that closes gaps ---------- */
{
  const o = await open(COST),
    dxf = fs.readFileSync(path.join(FIX, 'window-and-wide-notch.dxf'), 'latin1'),
    buttons = await o.run(
      `const dt = new DataTransfer(); dt.items.add(new File([${JSON.stringify(dxf)}], 'window-and-wide-notch.dxf')); document.body.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer: dt })); await new Promise(r => setTimeout(r, 1500)); return [...document.querySelectorAll('button')].map(b => b.innerText).filter(x => /gap/i.test(x))`,
    );
  yes('30 one button, for the gap of 2 mm; none for the notch of 40 mm', (buttons.length === 1 && /\b2 mm/.test(buttons[0])) || buttons);
  const t = (await o.step(1)).text;
  yes('30 the notch is still explained', (/open by 40 mm/.test(t) && /notch at the edge/.test(t)) || t.slice(0, 600));
  await o.close();
}

/* ---------- 35 a chosen port survives saving ---------- */
{
  let o = await open(PLAN, json('mexico'));
  await o.run(
    `{ const e = document.querySelector('[data-k=dest]'); e.value = 'USE'; e.dispatchEvent(new Event('change', { bubbles: true })); await new Promise(r => setTimeout(r, 250)); }`,
  );
  const one = await o.saved(),
    a = await o.text();
  await o.close();
  o = await open(PLAN, one);
  const two = await o.saved(),
    b = await o.text(),
    t = (await o.step(1)).text;
  await o.close();
  yes(
    '35 the port is in the file, twice saved',
    (one.schedule.destination === 'US_EAST' && two.schedule.destination === 'US_EAST') || [one.schedule, two.schedule],
  );
  yes(
    '35 the same dates after opening the file',
    (String(a.match(/20\d\d-\d\d-\d\d|[A-Z][a-z]+ \d{1,2}, 20\d\d/g)) ===
      String(b.match(/20\d\d-\d\d-\d\d|[A-Z][a-z]+ \d{1,2}, 20\d\d/g)) &&
      /20\d\d/.test(a)) || [a.slice(0, 300), b.slice(0, 300)],
  );
  yes('35 the page names Mexico and says which times it uses', (/Mexico/.test(t) && /US East Coast/.test(t)) || t.slice(0, 500));
}

/* ---------- 37 a default that a person agrees with ---------- */
const not = (P) => P.not_chosen || P.cost_inputs?.not_chosen || P.schedule?.not_chosen || [],
  MARK = /not in the project/g;
{
  let o = await open(COST, json('no-order'));
  yes('37 control: three fields are marked before anybody chose', count((await o.step(3)).text, MARK) === 3);
  await o.run(type('q1', '50'));
  if ((await o.run("return document.querySelector('[data-k=q1]').value")) !== '50') yes('37 the field takes the typed value', 'no');
  let t = (await o.step(3)).text;
  yes(
    '37 the same value typed again counts as chosen',
    (count(t, MARK) === 2 && !JSON.stringify(not(await o.saved())).includes('quantities')) || [count(t, MARK), not(await o.saved())],
  );
  await o.run(press('keep-dest'));
  await o.run(press('keep-mode'));
  t = (await o.step(3)).text;
  const P = await o.saved();
  yes('37 the button keeps the shown value', (count(t, MARK) === 0 && !not(P).length) || [count(t, MARK), not(P)]);
  await o.close();
  o = await open(COST, P);
  t = (await o.step(3)).text;
  yes(
    '37 the choice is still there after opening the file, and no result says that nobody chose',
    (count(t, MARK) === 0 && !/Nobody chose/.test(await o.text())) || t.slice(0, 500),
  );
  await o.close();
}
{
  const o = await open(PLAN, json('no-order')),
    before = count((await o.step(1)).text, MARK),
    keys = await o.run(`return [...document.querySelectorAll('[data-k^=keep-]')].map(b => b.dataset.k)`);
  for (const k of keys) await o.run(press(k));
  const t = (await o.step(1)).text,
    P = await o.saved();
  yes(
    '37 the date page has the same button',
    (before >= 3 && keys.length === before && count(t, MARK) === 0 && !not(P).length) || [before, keys, count(t, MARK), not(P)],
  );
  await o.close();
}

/* ---------- 40 an unclear quantity ---------- */
for (const page of [COST, PLAN]) {
  const o = await open(page, json('5-or-10')),
    t = (await o.step(page === COST ? 3 : 1)).text,
    c = await o.text();
  yes(
    `40 ${page === COST ? 'the cost page' : 'the date page'} never works with 510, and names what the record reads`,
    (!/\b510\b/.test(t + c) && /5,10/.test(t)) || t.slice(0, 500),
  );
  await o.close();
}

/* ---------- 42 nothing is cut off ---------- */
{
  const P0 = json('three-parts-without-process'),
    one = P0.parts.find((p) => /knob/i.test(p.name_en || '')),
    o = await open(COST, P0),
    names = [];
  for (const [w, h] of SIZES) {
    await o.size(w, h);
    for (const n of [0, 1, 3, 6, 14])
      for (const zh of [0, 1]) {
        const P = structuredClone(P0);
        P.parts = P.parts.filter((p) => !/knob/i.test(p.name_en || ''));
        for (let i = 0; i < n; i++)
          P.parts.push({ ...structuredClone(one), id: 'K' + i, name_en: `Control knob for the left hand panel ${i + 2}` });
        await o.run(
          `await ruanTools.open_project(${JSON.stringify(P)}); [...document.querySelectorAll('button')].find(b => b.innerText === '${zh ? '中文' : 'English'}')?.click(); await new Promise(r => setTimeout(r, 200));`,
        );
        const r = await o.step(4);
        if (r.cut > 0) names.push([w, h, n, zh, r.cut]);
        if (n === 3 && w === 1366)
          yes(
            `42 step 4 ${zh ? 'in Chinese' : 'in English'} names the three parts that have no price`,
            [2, 3, 4].every((i) => r.text.includes(`panel ${i}`)) || r.text.slice(0, 900),
          );
      }
  }
  yes('42 step 4 with 0 to 14 parts without a price fits in three window sizes', !names.length || names);
  await o.close();
}
{
  const wrong = [];
  for (const [page, k] of [
    [COST, 3],
    [PLAN, 1],
  ])
    for (const f of ['no-order', '5-or-10', 'mexico']) {
      const o = await open(page, json(f));
      for (const [w, h] of SIZES) {
        await o.size(w, h);
        for (const l of ['中文', 'English']) {
          await o.run(
            `[...document.querySelectorAll('button')].find(b => b.innerText === '${l}')?.click(); await new Promise(r => setTimeout(r, 200));`,
          );
          const r = await o.step(k);
          if (r.cut > 0) wrong.push([page, f, w, h, l, r.cut]);
        }
      }
      await o.close();
    }
  yes('42 the order step of both pages fits with the new marks, buttons and messages', !wrong.length || wrong);
}

await B.close();
if (failed.size) console.log('wrong items:', [...failed].join(' '));
console.log(bad ? bad + ' WRONG' : 'ALL PASS');
process.exitCode = bad ? 1 : 0;
