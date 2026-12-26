// Starts Edge or Chrome without a window and runs code in a page. No package needed. BROWSER=path chooses another browser.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const PLACES = [
  process.env.BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
];
export async function browser(...more) {
  const exe = PLACES.find((p) => p && fs.existsSync(p));
  if (!exe) return null;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ruan-test-')),
    proc = spawn(
      exe,
      [
        '--headless=new',
        '--remote-debugging-port=0',
        '--user-data-dir=' + dir,
        '--no-first-run',
        '--disable-extensions',
        ...more,
        'about:blank',
      ],
      { stdio: 'ignore' },
    ),
    port = path.join(dir, 'DevToolsActivePort');
  for (let i = 0; i < 200 && !fs.existsSync(port); i++) await new Promise((r) => setTimeout(r, 50));
  await new Promise((r) => setTimeout(r, 100));
  const [n, p] = fs.readFileSync(port, 'utf8').trim().split('\n'),
    ws = new WebSocket(`ws://127.0.0.1:${n}${p}`),
    wait = new Map();
  let id = 0;
  await new Promise((ok, no) => {
    ws.onopen = ok;
    ws.onerror = no;
  });
  const seen = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && wait.has(m.id)) {
      wait.get(m.id)(m);
      wait.delete(m.id);
    } else if (m.method === 'Runtime.exceptionThrown')
      seen.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    else if (m.method === 'Network.requestWillBeSent' && !/^(file|data|blob):/.test(m.params.request.url))
      seen.push('network ' + m.params.request.url);
  };
  const send = (method, params = {}, sessionId) =>
    new Promise((ok, no) => {
      const k = ++id;
      wait.set(k, (m) => (m.error ? no(new Error(m.error.message)) : ok(m.result)));
      ws.send(JSON.stringify({ id: k, method, params, sessionId }));
    });
  return {
    async open(file) {
      const { targetId } = await send('Target.createTarget', { url: 'about:blank' }),
        { sessionId: s } = await send('Target.attachToTarget', { targetId, flatten: true });
      await send('Runtime.enable', {}, s);
      await send('Network.enable', {}, s);
      await send('Page.navigate', { url: /^http:/.test(file) ? file : pathToFileURL(file).href }, s);
      const run = async (code) => {
        const r = await send('Runtime.evaluate', { expression: `(async () => { ${code} })()`, awaitPromise: true, returnByValue: true }, s);
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
        return r.result.value;
      };
      for (let i = 0; i < 200; i++) {
        if (await run('return location.protocol !== "about:" && !!window.ruanTools').catch(() => false)) break;
        await new Promise((r) => setTimeout(r, 50));
      }
      return {
        run,
        size: (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 500 }, s),
        errors: seen,
        close: () => send('Target.closeTarget', { targetId }),
      };
    },
    async close() {
      const end = new Promise((r) => proc.on('exit', r));
      await send('Browser.close').catch(() => {});
      ws.close();
      await end;
      for (let i = 0; i < 20; i++) {
        try {
          fs.rmSync(dir, { recursive: true, force: true });
          break;
        } catch {
          await new Promise((r) => setTimeout(r, 200));
        }
      }
    },
  };
}
