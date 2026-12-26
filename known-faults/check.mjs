// Runs the requests of the known faults and compares the results with what they should be. Run: node known-faults/check.mjs [path of ruan.mjs]
// A case with "fixed_in" belongs to a fault that is corrected since that version. The exit code is 1 when such a fault is back.
// Faults 7, 9, 17 and 33 and a part of faults 8, 29 and 32 have no case here, because only a web page shows them. Their issues say what to open.
import fs from 'node:fs'; import path from 'node:path'; import { spawnSync } from 'node:child_process';
const here = import.meta.dirname, program = path.resolve(process.argv[2] || path.join(here, '..', 'ruan.mjs'));
const cases = JSON.parse(fs.readFileSync(path.join(here, 'cases.json'), 'utf8')), wrong = new Set(), back = new Set();
const has = (text, words) => words.split('|').some(w => text.includes(w)), near = (a, b) => typeof a === 'number' && Math.abs(a - b) < 0.011;

for (const c of cases) {
  const run = spawnSync(process.execPath, [program, c.function, path.join(here, c.request), ...(c.page ? ['--format', 'md', '--lang', 'en'] : [])], { encoding: 'utf8', maxBuffer: 1e8 });
  const result = c.page ? {} : JSON.parse(run.stdout), answer = result.answer || {}, price = answer.factory?.factory_per_product ? answer.factory : answer;
  const codes = (result.warnings || []).map(w => w.code), errors = JSON.stringify(result.errors || []), { inputs_used, ...rest } = result, text = c.page ? run.stdout : JSON.stringify(rest), right = c.right, faults = [];
  if (right.factory !== undefined && !near(price.factory_per_product, right.factory)) faults.push(`factory price is ${price.factory_per_product ?? 'missing'}, should be ${right.factory}`);
  if (right.platform !== undefined && !near(answer.online_platform?.factory_per_product, right.platform)) faults.push(`platform price is ${answer.online_platform?.factory_per_product ?? 'missing'}, should be ${right.platform}`);
  for (const w of right.warn || []) if (!codes.includes(w)) faults.push(`no warning ${w}`);
  for (const w of right.no_warn || []) if (codes.includes(w)) faults.push(`warning ${w} should not be there`);
  for (const w of right.text || []) if (!has(text, w)) faults.push(`the result does not say "${w}"`);
  for (const w of right.no_text || []) if (has(text, w)) faults.push(`the result says "${w}"`);
  for (const w of right.no_error || []) if (has(errors, w)) faults.push(`the error says "${w}"`);
  if (right.row) { const row = (result.other_quantities || []).find(r => r.quantity === right.row.quantity); if (!near(row?.factory_per_product, right.row.factory) && !JSON.stringify(row || {}).includes(right.row.or_names)) faults.push(`the row for ${right.row.quantity} is ${row?.factory_per_product ?? 'missing'}, should be ${right.row.factory} or name ${right.row.or_names}`); }
  if (faults.length) (c.fixed_in ? back : wrong).add(c.fault);
  console.log(`${faults.length ? 'WRONG' : 'right'}  ${c.request}${faults.length ? ': ' + faults.join('; ') : ''}`);
}
const all = new Set(cases.map(c => c.fault)), gone = [...all].filter(f => !wrong.has(f) && cases.some(c => c.fault === f && !c.fixed_in));
console.log(`${wrong.size} of ${all.size} faults that a request can show are still there: ${[...wrong].join(', ') || 'none'}`);
if (gone.length) console.log(`right now, but without fixed_in in cases.json: ${gone.join(', ')}`);
if (back.size) console.log(`corrected before and back again: ${[...back].join(', ')}`);
process.exitCode = back.size ? 1 : 0;
