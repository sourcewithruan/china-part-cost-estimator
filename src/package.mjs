// Makes everything around the programs: node package.mjs [schema|examples|skills]. Run build.mjs first. Nothing is sent anywhere.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { FUNCTIONS, schemaOf, resultSchemaOf, projectSchema } from './api.mjs';
import { PROJECTS } from './example-projects.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)),
  out = process.env.OUT || path.join(here, '..'),
  want = (k) => !process.argv[2] || process.argv[2] === k,
  J = (o) => JSON.stringify(o, null, 2) + '\n',
  put = (f, t) => {
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, t);
  };
const fresh = (d) => {
  fs.rmSync(d, { recursive: true, force: true });
  fs.mkdirSync(d, { recursive: true });
  return d;
};

// The schemas stand beside every copy of the program, because --help and the MCP server name them.
const SCHEMAS = [
  ...Object.keys(FUNCTIONS).flatMap((n) => [
    [`${n}.request.schema.json`, J(schemaOf(n))],
    [`${n}.result.schema.json`, J(resultSchemaOf(n))],
  ]),
  ['project.schema.json', J(projectSchema())],
];
if (want('schema')) {
  const d = fresh(path.join(out, 'schema'));
  for (const [f, t] of SCHEMAS) put(path.join(d, f), t);
  console.log('schema', SCHEMAS.length, 'files');
}

if (want('examples')) {
  const root = fresh(path.join(out, 'examples')),
    ruan = path.join(out, 'ruan.mjs');
  for (const p of PROJECTS) {
    const d = path.join(root, p.dir),
      run = (a, more = {}) => spawnSync(process.execPath, [ruan, ...a], { cwd: d, encoding: 'utf8', maxBuffer: 1e8, ...more });
    fs.mkdirSync(d, { recursive: true });
    for (const [from, to] of p.files) fs.copyFileSync(path.join(here, 'test', 'drawings', from), path.join(d, to));
    put(path.join(d, 'project.json'), J(p.record));
    const list = [];
    for (const [i, [fn, q, o = {}]] of p.steps.entries()) {
      const base = `${String(i + 1).padStart(2, '0')}-${fn}`;
      put(path.join(d, `${base}.request.json`), J(q));
      const pages = {};
      for (const l of ['zh', 'en']) {
        const r = run([fn, `${base}.request.json`, '--format', 'md', '--lang', l]);
        pages[l] = r.stdout;
        if (/"INTERNAL"/.test(r.stdout) || !r.stdout.startsWith('**')) throw new Error(`${p.dir} ${base} page: ${r.stdout.slice(0, 600)}`);
        put(path.join(d, `${base}.${l}.md`), r.stdout);
      }
      const r = run([fn, `${base}.request.json`]),
        R = JSON.parse(r.stdout);
      if ((R.status === 'error') !== !!o.fails) throw new Error(`${p.dir} ${base}: ${r.stdout.slice(0, 1500)}`);
      put(path.join(d, `${base}.result.json`), JSON.stringify(R, null, 1) + '\n');
      list.push({ fn, base, o, first: { zh: pages.zh.split('\n')[0], en: pages.en.split('\n')[0] } });
    }
    put(
      path.join(d, 'README.md'),
      `# ${p.zh} / ${p.record.project.title_en}\n\n${p.about.zh}虚构的例子，不是真实订单。\n${p.about.en} An invented example, not a real order.\n\n在这个文件夹里运行下面的命令，结果就是旁边的 .result.json。\nRun the calls in this folder. The results stand beside them as .result.json.\n\n${list.map((s) => `## ${s.base}\n\n\`node ../../ruan.mjs ${s.fn} ${s.base}.request.json\`\n\n${s.first.zh}\n\n${s.first.en}\n${s.o.fails ? `\n这一步故意报错。${s.o.fails.zh}\nThis call fails on purpose. ${s.o.fails.en}\n` : ''}`).join('\n')}`,
    );
    console.log('example', p.dir, list.length, 'calls');
  }
}

/* ---------- skill packs ---------- */
const rows = (s, d = 0, o = []) => {
  for (const [k, v] of Object.entries(s.properties || {})) {
    if (k === 'schema') continue;
    const t = v.enum
      ? v.enum
          .filter((x) => x !== null)
          .map((x) => '`' + x + '`')
          .join(', ')
      : []
          .concat(v.type || 'any')
          .filter((x) => x !== 'null')
          .join(' or ') + (v.items?.enum ? ' of ' + v.items.enum.map((x) => '`' + x + '`').join(', ') : '');
    o.push(`${'  '.repeat(d)}- \`${k}\`${(s.required || []).includes(k) ? ' (needed)' : ''}: ${t}. ${v.description || ''}`);
    if (v.properties) rows(v, d + 1, o);
    else if (v.items?.properties) rows(v.items, d + 1, o);
  }
  return o;
};
const inputs = (names) =>
  `# Inputs\n\nA path counts from the folder of the request file. Dates are YYYY-MM-DD. Unknown is null. A field that is not listed here is an error.\n\n${names.map((n) => `## ${n}\n\n${FUNCTIONS[n].about}\n\n${rows(schemaOf(n)).join('\n')}\n\nExample:\n\n\`\`\`json\n${JSON.stringify(FUNCTIONS[n].example, null, 2)}\n\`\`\`\n`).join('\n')}`;
const crcT = Array.from({ length: 256 }, (_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
    return n >>> 0;
  }),
  crc = (b) => {
    let c = 0xffffffff;
    for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
// A plain ZIP with forward slashes and a fixed date, so that the same content gives the same file.
function zip(files) {
  const parts = [],
    dir = [];
  let at = 0;
  for (const [name, data] of files) {
    const n = Buffer.from(name),
      z = zlib.deflateRawSync(data, { level: 9 }),
      small = z.length < data.length,
      body = small ? z : data,
      h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0);
    h.writeUInt16LE(20, 4);
    h.writeUInt16LE(0x800, 6);
    h.writeUInt16LE(small ? 8 : 0, 8);
    h.writeUInt16LE(0, 10);
    h.writeUInt16LE(0x5d98, 12);
    h.writeUInt32LE(crc(data), 14);
    h.writeUInt32LE(body.length, 18);
    h.writeUInt32LE(data.length, 22);
    h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(20, 4);
    h.copy(c, 6, 4, 30);
    c.writeUInt32LE(at, 42);
    dir.push(c, n);
    parts.push(h, n, body);
    at += 30 + n.length + body.length;
  }
  const D = Buffer.concat(dir),
    e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0);
  e.writeUInt16LE(files.length, 8);
  e.writeUInt16LE(files.length, 10);
  e.writeUInt32LE(D.length, 12);
  e.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, D, e]);
}
if (want('skills')) {
  // Two packages hold a program and are made anew. The third, check-china-factory-order, is text only: it is copied as it is.
  const root = path.join(out, 'skills'),
    prog = fs.readFileSync(path.join(out, 'ruan.mjs'), 'utf8'),
    cut = prog.lastIndexOf('\n/*KERNEL:');
  if (cut < 0) throw new Error('kernel mark');
  const small = prog.slice(0, cut + 1),
    uses = {
      'estimate-part-cost-china': ['read_part_file', 'estimate_cost', 'list_assumptions'],
      'plan-china-delivery-dates': ['plan_schedule', 'list_assumptions'],
    };
  for (const [name, fns] of Object.entries(uses)) {
    const src = path.join(here, 'skill-sources', name),
      files = [
        ['SKILL.md', fs.readFileSync(path.join(src, 'SKILL.md'))],
        ['LICENSE-opencascade.txt', fs.readFileSync(path.join(here, 'vendor', 'opencascade-LICENSE.txt'))],
        ['references/inputs.md', Buffer.from(inputs(fns))],
        ['scripts/ruan.mjs', Buffer.from(small)],
        ...SCHEMAS.map(([f, t]) => ['scripts/schema/' + f, Buffer.from(t)]),
        ['scripts/opencascade.wasm.gz', fs.readFileSync(path.join(here, 'vendor', 'opencascade.wasm.gz'))],
      ];
    if (fs.existsSync(path.join(src, 'references')))
      for (const f of fs.readdirSync(path.join(src, 'references')))
        files.push(['references/' + f, fs.readFileSync(path.join(src, 'references', f))]);
    fresh(path.join(root, name));
    for (const [f, b] of files) put(path.join(root, name, f), b);
    const z = zip(files.sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([f, b]) => [name + '/' + f, b]));
    put(path.join(root, name + '.zip'), z);
    console.log('skill', name, files.length, 'files', (z.length / 1e6).toFixed(2) + ' MB');
  }
  const name = 'check-china-factory-order',
    from = path.join(here, 'skill-sources', name),
    walk = (d, b = '') =>
      fs
        .readdirSync(d, { withFileTypes: true })
        .flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name), b + e.name + '/') : [b + e.name]));
  if (!fs.existsSync(from)) throw new Error('no source for ' + name);
  {
    const files = walk(from)
        .sort()
        .map((f) => [f, fs.readFileSync(path.join(from, f))]),
      odd = files.filter(([f]) => !f.endsWith('.md'));
    if (odd.length) throw new Error('not a text: ' + odd[0][0]);
    fresh(path.join(root, name));
    for (const [f, b] of files) put(path.join(root, name, f), b);
    const z = zip(files.map(([f, b]) => [name + '/' + f, b]));
    put(path.join(root, name + '.zip'), z);
    console.log('skill', name, files.length, 'files', (z.length / 1e3).toFixed(0) + ' kB, text only');
  }
}
