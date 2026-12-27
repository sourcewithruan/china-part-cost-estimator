// What the pure functions need from this computer: read one file, read a STEP or DXF file in a thread with a time limit, make a checksum. No network.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { ReadError, newId } from './cost-parts.mjs';

/* global __BUNDLED__ */
const SECONDS = +process.env.RUAN_FILE_SECONDS || 45; // own limit. Many MCP clients give up after 60 seconds.
const MEMORY = 2048; // MB of heap for one file, own limit
const START = typeof __BUNDLED__ === 'undefined' ? new URL('./reader.mjs', import.meta.url) : new URL(import.meta.url);
let worker = null,
  queue = Promise.resolve();
// The full path of a file or folder that lies beside this program, or null. A text names only what is really there: a program can be copied alone.
export const beside = (name) => {
  const f = path.join(path.dirname(fileURLToPath(import.meta.url)), name);
  return fs.existsSync(f) ? f : null;
};
const drop = () => {
  const w = worker;
  worker = null;
  w?.removeAllListeners();
  w?.on('error', () => {});
  w?.terminate();
};
// One file at a time. After a time-out, a crash or a file that cannot be read the thread is ended, and the next file gets a new one.
// All files of one call share one time limit. A call that its client cancelled ends the reading at once.
export function readInThread(job, budget = { left: SECONDS }, signal = null) {
  const run = () =>
    new Promise((ok, fail) => {
      const seconds = Math.min(SECONDS, budget.left),
        from = performance.now();
      if (signal?.aborted) return fail(new ReadError('cancelled', {}));
      if (!(seconds > 0.5)) return fail(new ReadError('no-time', { seconds: SECONDS }));
      if (!worker) {
        worker = new Worker(START, {
          workerData: { ruan: 'reader' },
          resourceLimits: { maxOldGenerationSizeMb: MEMORY },
          stdout: true,
          stderr: true,
        });
        worker.unref();
      }
      const stop = () => end(fail, new ReadError('cancelled', {})),
        w = worker,
        end = (f, v, keep) => {
          clearTimeout(timer);
          signal?.removeEventListener('abort', stop);
          budget.left -= (performance.now() - from) / 1000;
          for (const e of ['message', 'error', 'exit']) w.removeAllListeners(e);
          if (!keep) drop();
          f(v);
        },
        timer = setTimeout(() => end(fail, new ReadError('too-slow', { seconds: Math.round(seconds) })), seconds * 1000);
      signal?.addEventListener('abort', stop);
      w.once('message', (m) =>
        m.list
          ? end(ok, m.list, true)
          : m.error
            ? end(fail, new ReadError(m.error.code, m.error.data))
            : end(fail, new ReadError('reader-died', { why: m.fault })),
      );
      w.once('error', (e) => end(fail, new ReadError('reader-died', { why: String(e?.message || e) })));
      w.once('exit', () => end(fail, new ReadError('reader-died', {})));
      w.postMessage({ job });
    });
  const p = queue.then(run, run);
  queue = p.catch(() => {});
  return p;
}
export const endReader = drop;

const NET = /^(?:[\\/]{2})/,
  note = (en, zh, code_out) => Object.assign(new Error(en), { pathNote: { en, zh }, ...(code_out ? { code_out } : {}) });
export const isNetworkPath = (p) => NET.test(String(p));
export function nodeEnv(base = process.cwd()) {
  const at = (p) => (path.isAbsolute(p) ? p : path.resolve(base, p)),
    read = [];
  return {
    read,
    async readFile(p, { max = 60e6, what = 'file' } = {}) {
      if (isNetworkPath(p) && process.env.RUAN_NETWORK_PATHS !== '1')
        throw note(
          `Paths that start with \\\\ or // can open a network connection and are refused: ${p}. Copy the file to this computer. To allow them, set RUAN_NETWORK_PATHS=1.`,
          `以 \\\\ 或 // 开头的路径会连到网络，默认不读：${p}。请先把文件复制到本机。确实要读，请设 RUAN_NETWORK_PATHS=1。`,
          'NETWORK_PATH',
        );
      const f = at(p);
      let s;
      try {
        s = fs.statSync(f);
      } catch {
        throw note(`The file does not exist: ${f}`, `没有这个文件：${f}`);
      }
      if (!s.isFile()) throw note(`This is not a file: ${f}`, `这不是文件：${f}`);
      if (s.size > max)
        throw note(
          `The file has ${(s.size / 1e6).toFixed(0)} MB. The limit for a ${what} is ${(max / 1e6).toFixed(0)} MB.`,
          `文件有 ${(s.size / 1e6).toFixed(0)} MB，上限是 ${(max / 1e6).toFixed(0)} MB。`,
          'FILE_UNREADABLE',
        );
      let b;
      try {
        b = new Uint8Array(fs.readFileSync(f));
      } catch {
        throw note(`The file cannot be opened: ${f}`, `打不开这个文件：${f}`);
      }
      read.push(f);
      return b;
    },
    readPart(job) {
      return readInThread(job, this.budget, this.signal).then((list) => {
        for (const p of list) p.id = newId();
        return list;
      });
    },
    forCall(signal) {
      return { ...this, budget: { left: SECONDS }, signal };
    },
    sha256: (b) => crypto.createHash('sha256').update(b).digest('hex'),
    today: () => {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    },
  };
}
