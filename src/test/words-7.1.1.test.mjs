// Version 7.1.1: three texts that did not agree with the facts. Tests the built files. Run "npm run build" and "npm run package" first, then: node test/words-7.1.1.test.mjs [folder with the built files]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { RATES, SOURCES } from '../cost-rates.mjs';
import { FUNCTIONS } from '../api.mjs';
import { browser } from './browser.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)),
  root = path.resolve(process.argv[2] || path.join(here, '..', '..')),
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'words-'));
process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
let bad = 0;
const yes = (name, v) => {
  if (v !== true) {
    bad++;
    console.log('WRONG', name, JSON.stringify(v)?.slice(0, 700));
  } else console.log('ok', name);
};
const run = (program, args, cwd = dir, input) =>
    spawnSync(process.execPath, [program, ...args], { cwd, input, encoding: 'utf8', maxBuffer: 1e8 }),
  put = (f, t) => {
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, t);
  };
const unzip = (f) => {
  const b = fs.readFileSync(f),
    o = new Map();
  let e = b.length - 22;
  while (b.readUInt32LE(e) !== 0x06054b50) e--;
  let p = b.readUInt32LE(e + 16);
  for (let i = b.readUInt16LE(e + 10); i > 0; i--) {
    const n = b.readUInt16LE(p + 28),
      at = b.readUInt32LE(p + 42),
      s = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28),
      raw = b.subarray(s, s + b.readUInt32LE(p + 20));
    o.set(b.toString('utf8', p + 46, p + 46 + n), b.readUInt16LE(p + 10) ? zlib.inflateRawSync(raw) : raw);
    p += 46 + n + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
  }
  return o;
};

/* ---------- 1 where the rates come from ---------- */
// Counted from the table itself, not with the function that the page uses. Place 6 of a rate holds its sources, place 8 the mark for a value that is partly a guess.
const all = Object.values(RATES),
  linked = (r) => r[6]?.some((k) => /^https?:/.test(SOURCES[k].u || '')),
  n = {
    all: all.length,
    public: all.filter((r) => r[6] && !r[8] && linked(r)).length,
    own: all.filter((r) => r[6] && !r[8] && !linked(r)).length,
    partly: all.filter((r) => r[6] && r[8]).length,
    guess: all.filter((r) => !r[6]).length,
  };
yes('1 every rate is in one group, and some are calculated here', (n.public + n.own + n.partly + n.guess === n.all && n.own > 0) || n);
{
  const B = await browser('--window-size=1366,768');
  if (!B) {
    console.log('No Edge or Chrome found. Set BROWSER.');
    process.exit(1);
  }
  const T = await B.open(path.join(root, 'part-cost-estimate.html')),
    read = async (l, w, h) => {
      await T.size(w, h);
      return T.run(
        `const go = async t => { [...document.querySelectorAll('button')].find(b => b.innerText === t && b.offsetParent)?.click(); await new Promise(r => setTimeout(r, 300)); }; await go('${l}'); await go('${l === '中文' ? '内容' : 'Contents'}'); const e = [...document.querySelectorAll('.panel p')].filter(x => x.offsetParent).pop(), q = e?.getBoundingClientRect(), foot = [...document.querySelectorAll('button')].filter(b => b.offsetParent && /^(Next|下一步)$/.test(b.innerText)).pop()?.getBoundingClientRect(); return { text: e?.innerText || '', over: document.documentElement.scrollHeight - innerHeight, below: q ? Math.round(q.bottom - (foot && innerWidth < 700 ? foot.top : innerHeight)) : null };`,
      );
    };
  const EN = `An estimate from ${n.all} rates: ${n.public} from public sources, ${n.own} calculated here from published prices, ${n.partly} partly guessed, ${n.guess} guessed.`,
    ZH = `用 ${n.all} 项费率估算：${n.public} 项有公开来源，${n.own} 项是这里用公开价算出来的，${n.partly} 项部分是猜测，${n.guess} 项是猜测。`;
  for (const [w, h] of [
    [1366, 768],
    [375, 812],
    [375, 667],
  ])
    for (const [l, t] of [
      ['中文', ZH],
      ['English', EN],
    ]) {
      const r = await read(l, w, h);
      yes(
        `1 the first step says it ${l === '中文' ? 'in Chinese' : 'in English'} at ${w} × ${h}, and all of it can be seen`,
        (r.text.includes(t) && r.over <= 0 && r.below <= 0) || r,
      );
    }
  await T.close();
  await B.close();
}
{
  put(path.join(dir, 'l.json'), JSON.stringify({ tool: 'cost', ids: ['xSheetOn', 'xLaserFa'] }));
  const t = run(path.join(root, 'ruan.mjs'), ['list_assumptions', 'l.json', '--format', 'md']).stdout,
    line = (id) => t.split('\n').find((x) => x.startsWith(`| ${id} |`)) || '';
  yes(
    '1 the list of rates says the same of a single rate',
    (/calculated here from published prices/.test(line('xSheetOn')) && !/public source/.test(line('xSheetOn'))) || t,
  );
}

/* ---------- 2 what the tool was tested against ---------- */
const SAID = {
    en: 'The tool was tested with public quotations and payment records, not yet with a factory quotation for our own drawings.',
    zh: '这个工具用公开的报价和付款记录考过，还没有用工厂给我们自己图纸的报价考过。',
  },
  OLD = /not with quotations for real orders|No quotation that a factory sent for a real order|没有和工厂为真实订单/;
{
  put(
    path.join(dir, 'q.json'),
    JSON.stringify({
      parts: [{ process: 'sheet_metal', length_mm: 180, width_mm: 120, thickness_mm: 1.5, bends: 4 }],
      quantities: [50],
      destination: 'DE',
      freight: { mode: 'air_freight' },
    }),
  );
  for (const l of ['en', 'zh']) {
    const t = run(path.join(root, 'ruan.mjs'), ['estimate_cost', 'q.json', '--format', 'md', '--lang', l, '--detail', 'detailed']).stdout;
    yes(`2 the result says it (${l})`, (t.includes(SAID[l]) && !OLD.test(t)) || t.slice(-900));
  }
}
// The sentence is longer than the old one. A short result has 4,000 characters, and the text on accuracy must not be the one that falls out: this example lost it.
{
  const f = path.join(root, 'examples', 'bracket', '01-estimate_cost.result.json');
  yes(
    '2 the short result of the example bracket still says it',
    JSON.parse(fs.readFileSync(f, 'utf8')).accuracy?.includes(SAID.en) || false,
  );
}
const zips = Object.fromEntries(
  ['estimate-part-cost-china', 'plan-china-delivery-dates'].map((k) => [k, unzip(path.join(root, 'skills', k + '.zip'))]),
);
{
  const t = zips['estimate-part-cost-china'].get('estimate-part-cost-china/SKILL.md').toString('utf8');
  yes('2 the skill says it in the same words', (t.includes(SAID.en) && !OLD.test(t)) || t.match(/Always say.*/)?.[0]);
}

/* ---------- 3 the schema files that --help and the MCP server name ---------- */
// Every path that a text names must be there and hold JSON.
const named = (t) => [...t.matchAll(/(?:described in|\.json in) (.+?)(?= describe every field|$)/gm)].map((m) => m[1].trim()),
  there = (f) => {
    try {
      return !!JSON.parse(fs.readFileSync(f, 'utf8'));
    } catch {
      return false;
    }
  };
const help = (program, where) => {
  for (const fn of Object.keys(FUNCTIONS)) {
    const t = run(program, [fn, '--help']).stdout,
      f = named(t);
    yes(
      `3 ${where}: ${fn} --help names a file that is there`,
      (f.length === 1 && path.basename(f[0]) === `${fn}.result.schema.json` && there(f[0])) || [f, t.match(/.*schema.*/)?.[0]],
    );
  }
};
help(path.join(root, 'ruan.mjs'), 'the program');
for (const [k, z] of Object.entries(zips)) {
  for (const [f, b] of z) put(path.join(dir, 'zip', f), b);
  help(path.join(dir, 'zip', k, 'scripts', 'ruan.mjs'), `the package ${k}`);
}
const instructions = (program) => {
  const r = run(
    program,
    [],
    dir,
    JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } },
    }) + '\n',
  );
  return (
    r.stdout
      .split('\n')
      .filter(Boolean)
      .map((x) => JSON.parse(x))
      .find((x) => x.id === 1)?.result?.instructions || r.stderr
  );
};
{
  const t = instructions(path.join(root, 'ruan-mcp.mjs')),
    [d] = named(t);
  yes(
    '3 the MCP server names a folder that holds the request of every function',
    (!!d && Object.keys(FUNCTIONS).every((fn) => there(path.join(d, `${fn}.request.schema.json`)))) || [d, t.slice(0, 1500)],
  );
}
// Copied alone, without the folder, neither names it.
fs.mkdirSync(path.join(dir, 'alone'));
for (const f of ['ruan.mjs', 'ruan-mcp.mjs']) fs.copyFileSync(path.join(root, f), path.join(dir, 'alone', f));
{
  const t = run(path.join(dir, 'alone', 'ruan.mjs'), ['estimate_cost', '--help']).stdout,
    m = instructions(path.join(dir, 'alone', 'ruan-mcp.mjs'));
  yes(
    '3 a program that was copied alone names no schema file',
    (t.includes('Run it:') && m.includes('null means unknown') && !/schema\.json|schema\//.test(t + m)) || [
      t.match(/.*schema.*/)?.[0],
      m.match(/.*schema.*/)?.[0],
    ],
  );
}

console.log(bad ? bad + ' WRONG' : 'ALL PASS');
process.exitCode = bad ? 1 : 0;
