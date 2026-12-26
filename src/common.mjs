// Small shared interface kit: elements, language, paging, downloads.
import { num, usd, trim, parseNum, parseLen, csv } from './text.mjs';
export { num, usd, trim, parseNum, parseLen, csv };
export const $ = (s, r = document) => r.querySelector(s);
export const LOGO = '__LOGO__';
const SVGNS = 'http://www.w3.org/2000/svg';

export function h(tag, at, ...kids) {
  const svg = tag.startsWith('svg:'),
    e = svg ? document.createElementNS(SVGNS, tag.slice(4)) : document.createElement(tag);
  if (at)
    for (const [k, v] of Object.entries(at)) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'html') e.innerHTML = v;
      else if (k === 'value' && !svg) e.value = v;
      else if (k === 'checked') e.checked = !!v;
      else e.setAttribute(k, v === true ? '' : v);
    }
  for (const c of kids.flat(9)) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
}

const store = {
  get(k) {
    try {
      return JSON.parse(localStorage.getItem(k));
    } catch {
      return null;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
      return true;
    } catch {
      return false; /* storage blocked or full: the data lasts for this visit only */
    }
  },
};
export { store };

export let lang = store.get('ruan-tools-lang') || ((navigator.language || '').toLowerCase().startsWith('zh') ? 'zh' : 'en');
export const L = (en, zh) => (lang === 'zh' ? (zh ?? en) : en);
export const Lo = (o) => (o == null ? '' : typeof o === 'string' ? o : lang === 'zh' ? (o.zh ?? o.en) : o.en);
export function setLang(l) {
  lang = l;
  store.set('ruan-tools-lang', l);
  document.documentElement.lang = l;
}

export const icon = (d) => h('svg:svg', { viewBox: '0 0 15 12', 'aria-hidden': 'true' }, h('svg:path', { d }));
export const arrowR = () => icon('M1 6h12M9 2l4 4-4 4');
export const arrowL = () => icon('M14 6H2M6 2 2 6l4 4');
export const link = (href, ...kids) => {
  const a = h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, ...kids);
  const s = h('svg:svg', { viewBox: '0 0 10 10', class: 'ext', 'aria-hidden': 'true' }, h('svg:path', { d: 'M2 8 8 2M3.2 2H8v4.8' }));
  a.append('\u2060', s);
  return a;
};

export const today = () => {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
};

/* re-render after the pointer is released, so that a click is never lost */
let renderFn = null,
  pending = false,
  down = false;
export const onRender = (f) => {
  renderFn = f;
};
export function redraw() {
  if (pending) return;
  pending = true;
  const go = () => {
    if (down) {
      setTimeout(go, 30);
      return;
    }
    pending = false;
    paint();
  };
  setTimeout(go, 0);
}
function paint() {
  const a = document.activeElement,
    k = a?.dataset?.k,
    sel = k && a.setSelectionRange && a.type === 'text' ? [a.selectionStart, a.selectionEnd] : null;
  renderFn();
  for (let i = 0; i < 14; i++) {
    // take rows out of a list until the panel fits the screen
    let more = false;
    document.querySelectorAll('#main .panel').forEach((p, n) => {
      if (!p.offsetHeight) return;
      const over = p.scrollHeight - p.clientHeight,
        sd = n ? 'r' : 'l';
      if (over > 0 && asked[sd] > (cut[sd] || 0)) {
        cut[sd] = (cut[sd] || 0) + Math.max(1, Math.floor(over / 60));
        more = true;
      }
    });
    if (!more) break;
    renderFn();
  }
  if (k) {
    const n = document.querySelector(`[data-k="${CSS.escape(k)}"]`);
    if (n) {
      n.focus({ preventScroll: true });
      if (sel)
        try {
          n.setSelectionRange(...sel);
        } catch {
          /* not a text field */
        }
    }
  }
}
addEventListener(
  'pointerdown',
  () => {
    down = true;
  },
  true,
);
addEventListener(
  'pointerup',
  () =>
    setTimeout(() => {
      down = false;
    }, 20),
  true,
);
addEventListener(
  'pointercancel',
  () => {
    down = false;
  },
  true,
);
addEventListener('blur', () => {
  down = false;
});
let rz;
addEventListener('resize', () => {
  clearTimeout(rz);
  rz = setTimeout(redraw, 80);
});

/* fields. A refused entry goes back to the old value with a message; with keep, it stays in the field and is held in keep[key]. */
export function numField(
  key,
  value,
  set,
  { min = 0, max = 1e9, d = 4, int = false, w, label, empty = false, keep, parse = parseNum, show } = {},
) {
  const held = keep && key in keep;
  const i = h('input', {
    type: 'text',
    inputmode: 'decimal',
    class: held ? 'n bad' : 'n',
    'data-k': key,
    value: held ? keep[key] : value == null ? '' : show ? show(value) : trim(value, d),
    'aria-label': label,
    style: w ? `width:${w}px` : null,
    autocomplete: 'off',
  });
  const check = (commit) => {
    if (empty && i.value.trim() === '') {
      i.classList.remove('bad');
      if (commit) {
        set(null);
        redraw();
      }
      return;
    }
    let v = parse(i.value);
    const ok = Number.isFinite(v) && v >= min && v <= max;
    i.classList.toggle('bad', !ok);
    if (commit) {
      if (ok) {
        if (keep) delete keep[key];
        if (int) v = Math.round(v);
        set(v);
      } else if (keep) keep[key] = i.value;
      else
        toast(
          L(
            `${label ? label + ': e' : 'E'}nter a number from ${trim(min)} to ${num(max)}. The old value is kept.`,
            `${label ? label + '：' : ''}请填 ${trim(min)} 到 ${num(max)} 之间的数字，已保留原来的值。`,
          ),
          7000,
        );
      redraw();
    }
  };
  i.addEventListener('input', () => check(false));
  i.addEventListener('change', () => check(true));
  i.addEventListener('focus', () => i.select());
  // The same value typed again is a choice too. The browser reports no change for it.
  const first = i.value;
  let typed = false;
  i.addEventListener('input', () => {
    typed = true;
  });
  i.addEventListener('blur', () => {
    if (typed && !held && i.value === first && first !== '') i.dispatchEvent(new Event('kept', { bubbles: true }));
  });
  return i;
}
// A text that is too long is refused and stays in the field. It is never cut.
export const tooMany = (n, max) =>
  toast(
    L(
      `This text has ${n.toLocaleString('en-US')} characters, ${max.toLocaleString('en-US')} are possible. It is not saved. Please shorten it.`,
      `这段文字有 ${n.toLocaleString('en-US')} 个字符，最多 ${max.toLocaleString('en-US')} 个，没有保存，请改短。`,
    ),
    9000,
  );
export const textField = (key, value, set, { maxlength = 120, ...at } = {}) => {
  const i = h('input', { type: 'text', 'data-k': key, value: value || '', autocomplete: 'off', ...at }),
    long = () => i.value.trim().length > maxlength;
  i.addEventListener('input', () => i.classList.toggle('bad', long()));
  i.addEventListener('change', () => {
    if (long()) {
      tooMany(i.value.trim().length, maxlength);
      return;
    }
    set(i.value.trim());
    redraw();
  });
  return i;
};
export const pick = (key, value, opts, set, at = {}) => {
  const s = h(
    'select',
    { 'data-k': key, ...at },
    opts.map((o) => h('option', { value: o[0], selected: String(o[0]) === String(value) }, o[1])),
  );
  s.addEventListener('change', () => {
    set(s.value);
    redraw();
  });
  return s;
};
export const check = (key, value, set, label) => {
  const i = h('input', { type: 'checkbox', 'data-k': key, checked: value, 'aria-label': label });
  i.addEventListener('change', () => {
    set(i.checked);
    redraw();
  });
  return i;
};
export const seg = (key, value, opts, set, label) =>
  h(
    'div',
    { class: 'seg', role: 'group', 'aria-label': label },
    opts.map((o) =>
      h(
        'button',
        {
          type: 'button',
          'data-k': key + o[0],
          'aria-pressed': String(o[0] === value),
          onclick: () => {
            set(o[0]);
            redraw();
          },
        },
        o[1],
      ),
    ),
  );
export const field = (label, ...v) => h('div', { class: 'f' }, h('label', null, label), h('div', { class: 'v' }, v));
// A value that the page filled in: a mark below the name of the field, and a button that makes it a choice. Not inside the label, where a click on the name would press it.
export const guessed = (label, mark, key, keep, ...v) =>
  h(
    'div',
    { class: 'f' },
    h(
      'div',
      { class: 'gs' },
      h('label', null, label),
      h(
        'div',
        { class: 'tiny' },
        mark,
        ' ',
        h(
          'button',
          {
            type: 'button',
            class: 't',
            'data-k': 'keep-' + key,
            onclick: () => {
              keep();
              redraw();
            },
          },
          L('Keep this value', '保留这个值'),
        ),
      ),
    ),
    h('div', { class: 'v' }, v),
  );
export const act = (key, label, fn) => h('button', { type: 'button', class: 't', 'data-k': key, onclick: fn }, label);

/* paging inside one screen */
const pages = {};
export const narrow = () => innerWidth <= 900;
export function paged(key, list, per) {
  per = Math.max(1, per);
  const n = Math.max(1, Math.ceil(list.length / per));
  let i = Math.min(pages[key] || 0, n - 1);
  pages[key] = i;
  const go = (d) => {
    pages[key] = Math.min(n - 1, Math.max(0, i + d));
    redraw();
  };
  return {
    rows: list.slice(i * per, i * per + per),
    from: i * per,
    bar:
      n < 2
        ? null
        : h(
            'div',
            { class: 'pg' },
            h(
              'button',
              { type: 'button', 'data-k': key + '-', disabled: i === 0, onclick: () => go(-1), 'aria-label': L('Previous rows', '上一页') },
              arrowS('M8 2 4 6l4 4'),
            ),
            h('span', null, `${i + 1} / ${n}`),
            h(
              'button',
              { type: 'button', 'data-k': key + '+', disabled: i === n - 1, onclick: () => go(1), 'aria-label': L('Next rows', '下一页') },
              arrowS('M4 2l4 4-4 4'),
            ),
          ),
  };
}
const arrowS = (d) => {
  const s = h(
    'svg:svg',
    { viewBox: '0 0 12 12', width: 12, height: 12, 'aria-hidden': 'true' },
    h('svg:path', { d, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.3 }),
  );
  return s;
};
export const setPage = (key, i) => {
  pages[key] = i;
};
const tabs = {};
export function panels(cls, key, list) {
  list = list.filter(Boolean);
  const cur = Math.min(tabs[key] || 0, list.length - 1);
  return h(
    'div',
    { class: 'cols ' + cls },
    h(
      'div',
      { class: 'tabs', role: 'tablist' },
      list.map((p, i) =>
        h(
          'button',
          {
            type: 'button',
            role: 'tab',
            'data-k': key + i,
            'aria-selected': String(i === cur),
            onclick: () => {
              tabs[key] = i;
              redraw();
            },
          },
          p.tab,
        ),
      ),
    ),
    list.map((p, i) => h('section', { class: 'panel' + (i === cur ? '' : ' off') }, p.body)),
  );
}
export const setTab = (key, i) => {
  tabs[key] = i;
};
// Rows that fit: free height minus what the panel uses for other things.
let cut = {},
  asked = {},
  fitKey = '';
export function fitFor(key) {
  key = [key, innerWidth, innerHeight, lang].join();
  asked = { l: 0, r: 0 };
  if (key !== fitKey) {
    fitKey = key;
    cut = {};
  }
}
export const fitRows = (used, row, side = 'l', min = 1) => {
  const n = Math.floor((innerHeight - 120 - (narrow() ? 92 : innerHeight <= 760 ? 10 : 20) - used) / row);
  asked[side] = Math.max(asked[side] || 0, n - min);
  return Math.max(min, n - (cut[side] || 0));
};
export function stack(key, nodes, used, row, side = 'l') {
  nodes = nodes.flat(3).filter(Boolean);
  const n = fitRows(used, row, side),
    pg = paged(key, nodes, nodes.length <= n ? n : Math.max(1, n - 1));
  return [pg.rows, pg.bar];
}

/* output */
const WORDS = {
  quantity_batch: ['quantity', '数量'],
  delivery_country: ['destination', '目的地'],
  freight_mode: ['freight', '运输方式'],
  finish: ['finish', '表面处理'],
  needed_by: ['date needed', '需要的日期'],
  prototype_rounds: ['prototype rounds', '打样轮数'],
};
export const names = (l) => [...new Set(l)].map((k) => L(...(WORDS[k] || [k, k]))).join(L(', ', '、'));
export function download(name, text, type = 'text/plain') {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: type + ';charset=utf-8' })), download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
export async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const t = h('textarea', { style: 'position:fixed;opacity:0' });
    t.value = text;
    document.body.append(t);
    t.select();
    document.execCommand('copy');
    t.remove();
  }
  toast(L('Copied', '已复制'));
}
let tt;
export function toast(m, ms = 2600) {
  $('.toast')?.remove();
  const e = h('div', { class: 'toast', role: 'status' }, m);
  document.body.append(e);
  clearTimeout(tt);
  tt = setTimeout(() => e.remove(), ms);
}
export function pickFile(accept, multiple, fn) {
  const i = h('input', { type: 'file', accept, multiple, style: 'display:none' });
  i.addEventListener('change', () => {
    fn([...i.files]);
    i.remove();
  });
  document.body.append(i);
  i.click();
}

/* page frame: rail with title and steps, footer with previous and next */
export function frame({ title, note, steps, cur, go, extra, body, nav = [], end }) {
  document.title = title;
  document.documentElement.lang = lang;
  const app = $('#app');
  if (!app.firstChild) {
    app.append(h('header'), h('div', { id: 'mid' }, h('nav', { id: 'rail' }), h('main', { id: 'main' })), h('footer'));
    app.addEventListener('keydown', (e) => {
      if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'ArrowRight') $('#next')?.click();
      if (e.key === 'ArrowLeft') $('#prev')?.click();
    });
    app.tabIndex = -1;
  }
  $('header', app).replaceChildren(
    h('img', { class: 'logo', src: LOGO, alt: 'Ruan' }),
    ...nav,
    h('span', { class: 'sp' }),
    h(
      'button',
      {
        type: 'button',
        class: 't',
        'data-k': 'lang',
        lang: lang === 'zh' ? 'en' : 'zh',
        onclick: () => {
          setLang(lang === 'zh' ? 'en' : 'zh');
          redraw();
        },
      },
      lang === 'zh' ? 'English' : '中文',
    ),
    extra || '',
  );
  $('#rail').replaceChildren(
    h('h1', null, title),
    h('p', { class: 'note' }, note),
    h(
      'ol',
      null,
      steps.map((s, i) =>
        h(
          'li',
          { class: i === cur ? 'on' : null },
          h(
            'button',
            { type: 'button', 'data-k': 'step' + i, 'aria-current': i === cur ? 'step' : null, onclick: () => go(i) },
            h('span', null, `${i + 1}. ${s.name}`),
            h('span', null, s.info ?? ''),
          ),
        ),
      ),
    ),
  );
  $('#main').replaceChildren(body);
  const last = cur === steps.length - 1;
  $('footer').replaceChildren(
    ...[
      end || '',
      h('span', { class: 'sp' }),
      cur > 0
        ? h(
            'button',
            {
              type: 'button',
              class: 't',
              id: 'prev',
              'data-k': 'prev',
              onclick: () => go(cur - 1),
              style: 'display:inline-flex;align-items:center;gap:10px',
            },
            arrowL(),
            h('span', null, L('Previous', '上一步')),
          )
        : '',
      cur >= 0 ? h('span', { class: 'count' }, `${cur + 1} / ${steps.length}`) : '',
      last
        ? ''
        : h(
            'button',
            { type: 'button', class: 'btn blue', id: 'next', 'data-k': 'next', onclick: () => go(cur + 1) },
            cur < 0 ? L('Back to the steps', '回到步骤') : L('Next', '下一步'),
            arrowR(),
          ),
    ],
  );
}
