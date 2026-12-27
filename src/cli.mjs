// Command line: node ruan.mjs <function> request.json. One JSON on standard output. Exit codes: 0 ok, 2 wrong input, 3 file not readable or not writable, 4 no price for the geometry, 5 internal fault.
import fs from 'node:fs';
import path from 'node:path';
import {
  FUNCTIONS,
  describe,
  schemaOf,
  projectSchema,
  applySteps,
  readProject,
  Checker,
  runFull,
  view,
  exitCode,
  TOOL_VERSION,
} from './api.mjs';
import { page } from './people.mjs';
import { nodeEnv, isNetworkPath, beside } from './env-node.mjs';
import { nearest } from './check.mjs';
import { readJson } from './json.mjs';
import { N } from './text.mjs';
import { SaveError, checkTarget, lock, writeRecord, sameFile, fileHash, recordIn } from './save.mjs';
import { IS_READER } from './reader.mjs';

const say = (t) => new Promise((r) => process.stdout.write(t.endsWith('\n') ? t : t + '\n', r)),
  J = (o) => JSON.stringify(o),
  has = (fn) => Object.hasOwn(FUNCTIONS, fn ?? ''),
  OPTIONS = ['format', 'lang', 'detail', 'out', 'save', 'help', 'h', 'version'];
const fail = (errors, more = {}) => J({ schema: 'error/1', status: 'error', tool_version: TOOL_VERSION, errors, ...more });
class Stop extends Error {
  constructor(entry, more) {
    super(entry.code);
    this.entry = entry;
    this.more = more;
  }
}
const stop = (code, pointer, got, en, zh, more = {}) => {
  throw new Stop({ code, pointer, got, allowed: null, did_you_mean: null, ...more, detail: { en, zh } });
};

const HELP = () => `ruan ${TOOL_VERSION}. Cost and delivery dates for small batches of custom parts made in China.

node ruan.mjs <function> request.json        read a request from a file
node ruan.mjs <function> < request.json      read it from standard input
node ruan.mjs <function> --help              fields and one full example
node ruan.mjs describe                       all functions as JSON
node ruan.mjs schema <function>              JSON Schema of the request
node ruan.mjs schema project                 JSON Schema of project.json

--format json|md      json for programs (default), md for people
--lang zh|en          language of the md page (default en)
--detail concise|detailed
--save project.json   for a request with "project": write the result into this record, or into a new file
--out result.json     write the result into this file. A project record is never replaced.

Functions:
${Object.entries(FUNCTIONS)
  .map(([k, f]) => `  ${k.padEnd(18)} ${f.title.en}`)
  .join('\n')}

No function reads a reply, compares quotations or checks a payment. The skill check-china-factory-order is a list in words for that.

Exit codes: 0 ok, 2 wrong input, 3 file not readable or not writable, 4 no price for the geometry, 5 internal fault.
File paths inside a request count from the folder of the request file, or from the current folder with standard input. --save and --out count from the current folder.`;

function fieldLines(name) {
  const S = schemaOf(name),
    out = [],
    words = (v) => (v.enum ? v.enum.filter((x) => x !== null).join(' | ') : null),
    walk = (s, d) => {
      for (const [k, v] of Object.entries(s.properties || {})) {
        const need = (s.required || []).includes(k),
          it = v.items,
          t =
            words(v) ||
            (it && words(it)
              ? 'list of ' + words(it)
              : it?.type
                ? `list of ${[]
                    .concat(it.type)
                    .filter((x) => x !== 'null')
                    .join(' or ')}`
                : []
                    .concat(v.type || [])
                    .filter((x) => x !== 'null')
                    .join(' or ')) ||
            (k === 'project' ? 'path or object' : 'any');
        out.push(`${'  '.repeat(d)}${k}${need ? ' (needed)' : ''}: ${t}. ${v.description || ''}`);
        if (v.properties) walk(v, d + 1);
        else if (it?.properties) walk(it, d + 1);
      }
    };
  walk(S, 1);
  return out.join('\n');
}
// Standard input can stay open without ever sending anything, for example in the shell of an AI. A program that writes the request may need a while to start. After the first byte the end of the pipe is awaited without a limit. first: milliseconds until the first byte; then onSilence decides: a text ends the wait, null goes on waiting.
const readStdin = (first, onSilence) =>
  new Promise((r) => {
    let t = '',
      timer = null;
    const end = (v) => {
        clearTimeout(timer);
        process.stdin.pause();
        r(v);
      },
      tick = () => {
        const v = onSilence();
        if (v != null) end(v);
        else timer = setTimeout(tick, 1000);
      };
    timer = setTimeout(tick, first);
    process.stdin
      .setEncoding('utf8')
      .on('data', (c) => {
        clearTimeout(timer);
        t += c;
      })
      .on('end', () => end(t))
      .on('error', () => end(t));
  });

// Windows PowerShell 5.1 writes UTF-16 with a byte order mark.
const textOf = (b) =>
  b[0] === 0xff && b[1] === 0xfe
    ? new TextDecoder('utf-16le').decode(b)
    : b[0] === 0xfe && b[1] === 0xff
      ? new TextDecoder('utf-16be').decode(b)
      : b.toString('utf8');
const GONE = N(
  ' The functions that checked a project record were removed in version 6.0.0. The skill check-china-factory-order, a list in words, takes their place.',
  '检查项目记录的那些函数在 6.0.0 版拆掉了，改用文字清单 check-china-factory-order。',
);

async function main() {
  const args = process.argv.slice(2),
    opt = {},
    rest = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (/^--(format|lang|detail|out|save)$/.test(a)) opt[a.slice(2)] = args[++i];
    else if (/^--\w+=/.test(a)) {
      const [k, v] = a.slice(2).split(/=(.*)/s);
      opt[k] = v;
    } else if (a.startsWith('--') || a === '-h') opt[a.replace(/^-+/, '')] = true;
    else rest.push(a);
  }
  const [fn, file] = rest;
  for (const k of Object.keys(opt))
    if (!OPTIONS.includes(k))
      stop('UNKNOWN_FIELD', '--' + k, k, `The option --${k} is not known.`, `没有 --${k} 这个选项。`, {
        allowed: OPTIONS.filter((x) => x !== 'h').map((x) => '--' + x),
      });
  if (opt.version) {
    await say(TOOL_VERSION);
    return 0;
  }
  if (!fn) {
    await say(HELP());
    return opt.help || opt.h || !args.length ? 0 : 2;
  }
  if (fn === 'describe') {
    await say(J(describe()));
    return 0;
  }
  if (fn === 'schema' && file === 'project') {
    await say(J(projectSchema()));
    return 0;
  }
  if (fn === 'schema') {
    if (!has(file))
      stop('UNKNOWN_VALUE', '/function', file ?? null, 'Give the name of a function, or project.', '请写函数名，或者 project。', {
        allowed: [...Object.keys(FUNCTIONS), 'project'],
      });
    await say(J(schemaOf(file)));
    return 0;
  }
  if (!has(fn))
    stop('UNKNOWN_VALUE', '/function', fn, `"${fn}" is not a function here.${GONE.en}`, `没有“${fn}”这个函数。${GONE.zh}`, {
      allowed: Object.keys(FUNCTIONS),
      did_you_mean: nearest(
        fn,
        Object.keys(FUNCTIONS).map((k) => [k]),
      ),
    });
  if (opt.help || opt.h) {
    const f = FUNCTIONS[fn],
      about = beside(path.join('schema', fn + '.result.schema.json'));
    await say(
      `${fn}: ${f.about}\n\nFields:\n${fieldLines(fn)}\n\n${f.first ? `The example reads ${f.first.file}. Save this text under that name:\n${f.first.text}\n` : ''}Example request:\n${JSON.stringify(f.example, null, 2)}\n\n${about ? `The result is described in ${about}\n\n` : ''}Run it:\nnode ruan.mjs ${fn} request.json\nnode ruan.mjs ${fn} request.json --format md --lang zh`,
    );
    return 0;
  }
  if (opt.format && !['json', 'md'].includes(opt.format))
    stop('UNKNOWN_VALUE', '--format', opt.format, 'Use json or md.', '请写 json 或 md。', { allowed: ['json', 'md'] });
  if (opt.lang && !['zh', 'en'].includes(opt.lang))
    stop('UNKNOWN_VALUE', '--lang', opt.lang, 'Use zh or en.', '请写 zh 或 en。', { allowed: ['zh', 'en'] });
  if (opt.detail && !['concise', 'detailed'].includes(opt.detail))
    stop('UNKNOWN_VALUE', '--detail', opt.detail, 'Use concise or detailed.', '请写 concise 或 detailed。', {
      allowed: ['concise', 'detailed'],
    });
  for (const k of ['save', 'out'])
    if (k in opt) {
      if (typeof opt[k] !== 'string' || !opt[k]) stop('MISSING_FIELD', '--' + k, null, 'Name the file to write.', '请写要保存的文件名。');
      if (isNetworkPath(opt[k]) && process.env.RUAN_NETWORK_PATHS !== '1')
        stop(
          'NETWORK_PATH',
          '--' + k,
          opt[k],
          'Paths that start with \\\\ or // can open a network connection and are refused.',
          '以 \\\\ 或 // 开头的路径会连到网络，默认不写。',
        );
    }

  let text;
  const typed = file && file !== '-';
  if (typed) {
    try {
      text = textOf(fs.readFileSync(file));
    } catch {
      stop(
        'FILE_NOT_FOUND',
        '/',
        file,
        `The request file cannot be opened: ${path.resolve(file)}`,
        `打不开请求文件：${path.resolve(file)}`,
      );
    }
  } else {
    const need = (late) =>
      new Stop({
        code: 'MISSING_FIELD',
        pointer: '/',
        got: null,
        allowed: null,
        did_you_mean: null,
        detail: N(
          `${late ? 'No request arrived within 100 seconds.' : 'The request is empty.'} Give a request file: node ruan.mjs ${fn} request.json`,
          `${late ? '等了 100 秒没有收到请求。' : '请求是空的。'}请给一份请求文件：node ruan.mjs ${fn} request.json`,
        ),
      });
    if (process.stdin.isTTY) throw need();
    let n = 0;
    text = await readStdin(1500, () => {
      if (!n++) process.stderr.write(`Waiting for a request on standard input. With a file: node ruan.mjs ${fn} request.json\n`);
      return n > 100 ? '' : null;
    });
    if (!text.trim()) throw need(n > 100);
  }
  const r = readJson(text);
  if (r.fault)
    stop(
      'INVALID_JSON',
      '/',
      null,
      `The request is not valid JSON at line ${r.fault.line}, column ${r.fault.column}.`,
      `请求在第 ${r.fault.line} 行第 ${r.fault.column} 列不是有效的 JSON。`,
    );
  const input = r.value,
    base = typed ? path.dirname(path.resolve(file)) : process.cwd(),
    env = nodeEnv(base),
    lang = opt.lang || 'en',
    md = opt.format === 'md',
    detailOf = (R) => opt.detail || R.inputs_used?.detail || 'concise',
    asked = (R) => {
      if (opt.detail && R.inputs_used?.detail) R.inputs_used = { ...R.inputs_used, detail: opt.detail };
      return R;
    },
    zh = lang === 'zh';

  // --out: the result goes into a file. null: written.
  const toOut = (out) => {
    const to = path.resolve(opt.out),
      t = recordIn(to),
      no = (en, z) => ({ code: 'NOT_SAVED', pointer: '--out', got: to, allowed: null, did_you_mean: null, detail: N(en, z) });
    if ('save' in opt && sameFile(to, path.resolve(opt.save)))
      return no(`The result was not written: --save and --out name the same file.`, '结果没有写入：--save 和 --out 写的是同一个文件。');
    if (t.record)
      return no(
        `Nothing was written: ${to} is a project record, and --out would replace it with a result. Use --save, or another file name.`,
        `没有写入：${to} 是项目记录，--out 会把它换成结果。请用 --save，或换一个文件名。`,
      );
    if (typed && sameFile(file, to)) return no(`Nothing was written: ${to} is the request itself.`, `没有写入：${to} 就是这份请求。`);
    if (!t.free && t.other !== 'folder' && !mine(to))
      return no(
        `Nothing was written: ${to} exists and is not a result of this tool. Choose another file name.`,
        `没有写入：${to} 已经存在，而且不是这个工具写的结果。请换一个文件名。`,
      );
    try {
      fs.writeFileSync(to, out.endsWith('\n') ? out : out + '\n');
      return null;
    } catch (e) {
      return no(`Nothing was written: ${to} cannot be written (${e.code}).`, `没有写入：${to} 不能写入（${e.code}）。`);
    }
  };
  if ('save' in opt) {
    // The record is locked before it is read, so that two programs never save from the same old state.
    const to = path.resolve(opt.save),
      source = typeof input?.project === 'string' ? path.resolve(base, input.project) : null;
    let open = null,
      error = null,
      note = null,
      saved = null,
      R;
    try {
      checkTarget(to);
      open = await lock(to);
    } catch (e) {
      if (!(e instanceof SaveError)) throw e;
      error = e.entry;
    }
    try {
      const before = source && fileHash(source);
      R = asked(await runFull(fn, input, env));
      const steps = R.record_changes;
      if (!error && R.status !== 'error') {
        if (steps?.length && input.project != null) {
          const P = await readProject(input.project, new Checker(), env),
            now = P && applySteps(P, steps);
          try {
            await writeRecord(to, now, { before, source });
            saved = to;
            if (!source || !sameFile(source, to))
              note = source
                ? N(`This is a second file. ${source} was not changed.`, `这是另一份文件，${source} 没有改动。`)
                : N('The record came from the request itself and now stands in this file.', '记录原来写在请求里，现在存进了这个文件。');
          } catch (e) {
            if (!(e instanceof SaveError)) throw e;
            error = e.entry;
          }
        } else
          note =
            input.project == null
              ? N('Nothing was saved: the request names no project.', '没有保存：请求里没有 project。')
              : steps
                ? N('Nothing was saved: the record already holds all of this.', '没有保存：这些内容记录里都有了。')
                : N(`Nothing was saved: ${fn} changes nothing in the record.`, `没有保存：${fn} 不改记录。`);
      } else if (!error) note = N('Nothing was saved: the request has errors.', '没有保存：请求有错误。');
    } finally {
      open?.();
    }
    const V = view(fn, R, detailOf(R));
    let outFault = null;
    if (!error && 'out' in opt) {
      outFault = toOut(md ? page(fn, R, lang, opt.detail) : J(V));
      if (outFault)
        note = N([note?.en, outFault.detail.en].filter(Boolean).join(' '), [note?.zh, outFault.detail.zh].filter(Boolean).join(' '));
      else V.written = path.resolve(opt.out);
    }
    if (error) {
      await say(md ? `${error.detail[lang]}\n\n${page(fn, R, lang, opt.detail)}` : fail([error], { result: V }));
      return 3;
    }
    if (md)
      await say(
        `${page(fn, R, lang, opt.detail)}\n${saved ? (zh ? '已保存：' : 'Saved: ') + saved + (V.written ? (zh ? '\n结果写在：' : '\nResult written: ') + V.written : '') + (note ? '\n' + note[lang] : '') : note[lang]}\n`,
      );
    else {
      V.saved = saved;
      if (note) V.saved_note = note;
      if (saved) {
        delete V.record_changes;
        if (V.omitted) {
          delete V.omitted.record_changes;
          if (!Object.keys(V.omitted).length) {
            delete V.omitted;
            delete V.omitted_note;
          }
        }
      }
      await say(J(V));
    }
    return outFault ? 3 : exitCode(R);
  }

  const R = asked(await runFull(fn, input, env)),
    out = md ? page(fn, R, lang, opt.detail) : J(view(fn, R, detailOf(R)));
  if (!('out' in opt)) {
    await say(out);
    return exitCode(R);
  }
  const to = path.resolve(opt.out),
    error = toOut(out);
  await say(
    error ? (md ? `${error.detail[lang]}\n\n${out}` : fail([error], { result: JSON.parse(out) })) : J({ status: R.status, written: to }),
  );
  return error ? 3 : exitCode(R);
}
// An earlier JSON result may be replaced by a new one. Other files may not, a page for people included, because nothing in it shows who wrote it.
const mine = (f) => {
  try {
    if (fs.statSync(f).size === 0) return true;
    const j = readJson(fs.readFileSync(f, 'utf8')).value;
    return !!j && typeof j === 'object' && 'tool_version' in j && 'status' in j;
  } catch {
    return false;
  }
};

// The same file also starts the thread that reads part files. There it runs no command.
// A reader such as "head" closes the pipe early. That is no fault.
if (!IS_READER) process.stdout.on('error', (e) => process.exit(e?.code === 'EPIPE' ? 0 : 5));
if (!IS_READER)
  main().then(
    (c) => process.exit(c),
    async (e) => {
      if (e instanceof Stop) {
        const A = process.argv.join(' '),
          z = /--lang[ =]zh/.test(A);
        await say(
          /--format[ =]md/.test(A)
            ? `**${z ? '没有算。' : 'No result.'}** ${e.entry.detail[z ? 'zh' : 'en']}${e.entry.allowed ? `${z ? '可以写：' : ' Allowed: '}${e.entry.allowed.join(', ')}` : ''}`
            : fail([e.entry]),
        );
        process.exit(['FILE_NOT_FOUND', 'FILE_UNREADABLE', 'NETWORK_PATH'].includes(e.entry.code) ? 3 : 2);
      }
      await say(
        fail([
          {
            code: 'INTERNAL',
            pointer: '/',
            got: null,
            allowed: null,
            did_you_mean: null,
            detail: N(`Internal fault: ${e?.message || e}`, `内部错误：${e?.message || e}`),
          },
        ]),
      );
      process.exit(5);
    },
  );
