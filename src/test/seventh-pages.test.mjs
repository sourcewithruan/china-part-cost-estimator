// The seventh version on the three pages, in a real browser: what the decision map says, two values for one fact, and an order that nobody filled in. Run: node test/seventh-pages.test.mjs [folder with the built pages]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser } from './browser.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)),
  root = path.resolve(process.argv[2] || path.join(here, '..', '..')),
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
// Opens a project on a page: { note, text (copy for an AI), result, steps: [what a person sees on each step] }.
async function see(page, project, { example = false } = {}) {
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
  let note = null;
  if (example) await T.run(`document.querySelector('[data-k=ex]').click(); await new Promise(r => setTimeout(r, 300));`);
  else
    note = await T.run(
      `const r = await ruanTools.open_project(${JSON.stringify(project)}); await new Promise(r => setTimeout(r, 400)); return (r?.note || '') + ' ' + (document.querySelector('.toast')?.innerText || '');`,
    );
  const o = {
    note,
    text: await T.run('return await ruanTools.text_for_ai();'),
    result: await T.run('const c = await ruanTools.current(); return c.result || c;'),
    steps: [],
  };
  for (let k = 0; k < 5; k++) {
    const t = await T.run(
      `const b = [...document.querySelectorAll('nav button, .steps button, header button')].filter(x => /^s?t?\\d|step/.test(x.dataset.k || '')); if (${k} >= b.length) return null; b[${k}].click(); await new Promise(r => setTimeout(r, 200)); return [document.body.innerText + [...document.querySelectorAll('select')].map(s => '\\n<select> ' + s.selectedOptions[0]?.text).join(''), document.documentElement.scrollHeight - innerHeight];`,
    );
    if (!t) break;
    o.steps.push(t[0]);
    if (t[1] > 0) yes(`${page} step ${k + 1} fits on one screen`, t[1]);
  }
  if (T.errors.length) yes(`${page} no error in the browser`, T.errors.slice(0, 2));
  await T.close();
  return o;
}

/* ---------- 1 the decision map ---------- */
let n = 0;
const ask = (more) => ({
    id: 'D' + ++n,
    group: 'A',
    question: 'Which wall?',
    answer: '1.5 mm steel',
    status: 'settled',
    recorded_in: 'Drawing A',
    decided_on: null,
    line_ids: [],
    discussion: [],
    history: [],
    ...more,
  }),
  idea = (text, more = {}) => ({
    id: 'i' + ++n,
    kind: 'idea',
    text,
    exact_words: '',
    said_by: 'Buyer',
    said_on: null,
    status: 'in_answer',
    note: null,
    children: [],
    ...more,
  }),
  map = (...decisions) => ({
    schema: 'project/1',
    project: { id: 'x', title_en: 'Map' },
    parties: [],
    sources: [],
    parts: [],
    lines: [],
    decisions,
  });
{
  const r = await see(MAP, map(ask({ discussion: [idea('Mask 9 mm around the stud')] }))),
    m = /9 mm around the stud/;
  yes(
    '1 an answer without the number of its idea: next step, text for an AI, step 1 and step 2',
    (m.test(r.text.split('```')[0]) && /9/.test(r.result.next_step.en) && /\bCheck\b/.test(r.steps[0]) && m.test(r.steps[1])) || [
      r.result.next_step.en,
      r.steps[0].slice(0, 300),
    ],
  );
}
{
  const r = await see(MAP, map(ask({ question: 'Which color?', answer: '' })));
  yes(
    '1 settled without an answer',
    (/Settled without an answer/.test(r.result.next_step.en) && /Which color\?/.test(r.result.next_step.en)) || r.result.next_step.en,
  );
}
{
  const r = await see(
    MAP,
    map(ask({ discussion: [idea('Steel', { children: [idea('Who bends it?', { kind: 'question', status: 'open' })] })] })),
  );
  yes('1 an open question below', /Who bends it\?/.test(r.result.next_step.en) || r.result.next_step.en);
}
{
  const r = await see(MAP, map());
  yes(
    '1 no question yet: the text for an AI does not say that all is settled',
    (/no questions yet/.test(r.text) && !/All questions|everything.*settled/i.test(r.text)) || r.text.slice(0, 500),
  );
}
{
  const r = await see(MAP, null, { example: true }),
    t = r.text.split('```')[0];
  yes(
    'b16 the example of the page: what does not match is seen in the text and on the page',
    (/does not state 12/.test(t) && /\bCheck\b/.test(r.steps[0]) && /does not state 12/.test(r.steps[1])) || t.slice(0, 600),
  );
}
{
  const r = await see(
      MAP,
      map(
        ask({
          decided_on: '2027-01-10',
          discussion: [idea('Steel', { children: [idea('It rusts outdoors', { kind: 'against', status: null, said_on: '2027-01-20' })] })],
        }),
      ),
    ),
    t = r.text.split('```')[0];
  yes('b16 an objection after the decision', (/objected after the decision/.test(t) && /It rusts outdoors/.test(t)) || t.slice(0, 600));
}

/* ---------- 2 two settled values ---------- */
const bracket = () => JSON.parse(fs.readFileSync(path.join(root, 'examples', 'bracket', 'project.json'), 'utf8')),
  twice = () => {
    const P = bracket(),
      M = structuredClone(P.lines.find((l) => l.field === 'quantity_batch'));
    M.id = 'L900';
    M.value.v = 730;
    P.lines.push(M);
    return P;
  };
for (const [p, k] of [
  [MAP, 1],
  [COST, 3],
  [PLAN, 1],
]) {
  const r = await see(p, twice()),
    has = (t) => /730 \(L900\)/.test(t) && /50 \(L1\)/.test(t);
  yes(
    `2 ${p}: both values on the page and before the result in the text`,
    (has(r.steps[0]) && has(r.steps[k > 1 ? k : 0]) && has(r.text.slice(0, 700))) || [r.steps[0].slice(0, 300), r.text.slice(0, 500)],
  );
}

/* ---------- 5 an order that nobody filled in ---------- */
{
  const P = bracket();
  P.lines = P.lines.filter((l) => !['quantity_batch', 'delivery_country', 'freight_mode'].includes(l.field));
  const r = await see(COST, P),
    m = /not in the project, please set it here/g;
  yes(
    '5 the page says what is not in the project, at each field',
    (/Not in the project.*quantities, destination, freight/.test(r.note) && (r.steps[2].match(m) || []).length === 3) || [
      r.note,
      r.steps[2].slice(0, 700),
    ],
  );
  yes(
    '5 the copied text names the defaults before the price',
    (/Nobody chose these values/.test(r.text) &&
      r.text.indexOf('Nobody chose') < r.text.indexOf('per product') &&
      /quantities: 50; destination: US; freight: courier/.test(r.text)) ||
      r.text.slice(0, 600),
  );
  yes(
    '5 the shortened result names them first',
    (/quantities/.test(r.result.assumptions[0].pointer) && r.result.assumptions.every((a) => /Nobody chose it/.test(a.detail?.en))) ||
      r.result.assumptions,
  );
}
{
  const P = bracket(),
    L = P.lines.find((l) => l.field === 'delivery_country');
  L.value.v = 'Japan';
  const r = await see(COST, P);
  yes(
    '5 an unknown country is named, the destination stays empty, and there is no duty',
    (/Japan/.test(r.note) &&
      /<select> Please choose/.test(r.steps[2]) &&
      /Japan/.test(r.steps[2]) &&
      /factory price only/.test(r.steps[3]) &&
      !/Duty, /.test(r.steps[3]) &&
      !/United States/.test(r.text)) || [r.note, r.steps[3].slice(0, 500)],
  );
  const q = await see(PLAN, P);
  yes(
    '5 the date page names it as well, and marks the field',
    (/Japan/.test(q.note) && /Destination\s+please choose it here/.test(q.steps[0]) && /goods go to Japan/.test(q.steps[0])) || [
      q.note,
      q.steps[0].slice(0, 600),
    ],
  );
}
{
  const r = await see(COST, bracket());
  yes('5 control: a complete project gets no such note', !/Nobody chose|not in the project/i.test(r.text + r.steps[2] + r.note) || r.note);
}

await B.close();
if (failed.size) console.log('wrong items:', [...failed].join(' '));
console.log(bad ? bad + ' WRONG' : 'ALL PASS');
process.exitCode = bad ? 1 : 0;
