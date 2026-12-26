// Do two entries of the project record say the same thing? Only another way of writing it is the same. Of two entries, one may say more than the other.
import { same, toMM } from './check.mjs';
import { F_MATERIAL, F_MODE, COUNTRY_WORDS } from './cost-fields.mjs';
import { countryCode, fieldOf } from './project-fields.mjs';
import { readDate } from './words.mjs';

const find = (list, s) => list.find((l) => l.some((n) => same(n) === same(s)))?.[0],
  hits = (s, re) => [...new Set((s.match(re) || []).map((x) => x.toLowerCase()))].sort().join();
// Names behind one price that are different metals all the same.
const GRADE = /H62|H59|C360|SPCC|DC01|Q235|316L|316(?!L)/gi;
function material(s) {
  const temper = /(?<=\d{3,4}[A-Z]?[\s-]*)(?:T\d+|H\d+|O|F)$/i.exec(s.trim()),
    id = find(F_MATERIAL, s) || (temper && find(F_MATERIAL, s.trim().slice(0, temper.index)));
  return id ? [id, temper?.[0].toLowerCase() || '', hits(s, GRADE)] : null;
}
const WAY = [
  ['hardcoat', /hard[\s-]?(?:coat\w*[\s-]*)?anodi[sz]\w*|硬质?(?:阳极)?氧化/g],
  ['anodize', /anodi[sz]\w*|阳极氧化|阳极|氧化/g],
  ['powder', /powder[\s-]*coat\w*|powder|粉末喷涂|喷粉|喷塑/g],
  ['paint', /spray[\s-]*paint\w*|paint\w*|喷漆/g],
  ['zinc', /zinc[\s-]*plat\w*|galvani[sz]\w*|电?镀锌/g],
  ['brush', /brush\w*|拉丝/g],
  ['blast', /(?:bead|sand)[\s-]*blast\w*|喷砂/g],
  ['passivate', /passivat\w*|钝化/g],
  ['none', /^(?:none|raw|no finish|as[\s-]machined|mill finish|无|不处理)$/g],
];
const COLOR = [
  ['clear', /\b(?:clear|natural)\b|本色|自然色/g],
  ['black', /\bblack\b|黑色?/g],
  ['white', /\bwhite\b|白色?/g],
  ['red', /\bred\b|红色?/g],
  ['blue', /\bblue\b|蓝色?/g],
  ['green', /\bgreen\b|绿色?/g],
  ['gray', /\bgr[ae]y\b|灰色?/g],
  ['silver', /\bsilver\b|银色?/g],
  ['gold', /\bgold\b|金色/g],
];
// A finish as its processes, colors and further words. With two colors or two processes it matters which words stand beside which: "outside black, inside white" is not "outside white, inside black".
// A process after "no" or "without" is a further word. flat and parts are two ways of writing the further words: one of them has to agree.
function finish(v) {
  let s = v.toLowerCase().replace(/_/g, ' ').trim();
  for (const [l, mark] of [
    [WAY, '§'],
    [COLOR, '#'],
  ])
    for (const [id, re] of l) s = s.replace(re, ` ${mark}${id} `);
  s = s
    .replace(/\b(?:finish(?:ed)?|surface|color)\b|表面处理|表面|颜色/g, ' ')
    .replace(/((?<![a-z])(?:no|not|without|never)|不要?|无|别)\s+§/g, ' no-')
    .replace(/然后|(?<=§[a-z-]+\s+)后|[先再](?=\s*[§#])|\b(?:then|and)\b|[+&:：]/g, ' , ');
  const cut = s
      .split(/[,;，；、。]|\.\s/)
      .map((p) =>
        p
          .replace(/[^a-z0-9.§#\u4e00-\u9fff-]+/g, ' ')
          .trim()
          .split(' ')
          .filter((x) => /[a-z0-9\u4e00-\u9fff]/.test(x)),
      )
      .filter((p) => p.length),
    all = (m) => [...new Set(cut.flat().filter((x) => x[0] === m))].sort(),
    ways = all('§'),
    colors = all('#');
  if (!ways.length) return null;
  const has = (p, m) => p.filter((x) => x[0] === m),
    rest = (p, m) => p.filter((x) => !m.includes(x[0]));
  if (ways.length === 1 && colors.length < 2) {
    const l = cut.map((p) => rest(p, '§#').join(' ')).filter(Boolean);
    return { head: ways + '|' + colors, flat: l.join(' '), parts: [...l].sort().join() };
  }
  const front = (p, m) => (has(p, m).length === 1 ? [...has(p, m), ...rest(p, m)] : p);
  if (ways.length === 1)
    return {
      head: ways[0],
      parts: cut
        .map((p) => front(rest(p, '§'), '#').join(' '))
        .filter(Boolean)
        .sort()
        .join(),
    };
  // A color on its own belongs to the process before it.
  const l = [],
    cut2 = cut.flatMap((p) => {
      const at = has(p, '#').length < 2 && !rest(p, '§#').length ? p.findLastIndex((x) => x[0] === '§') : 0;
      return at > 0 && has(p, '§').length === 2
        ? [p.slice(0, at - (p[at - 1][0] === '#')), p.slice(at - (p[at - 1][0] === '#'))].filter((q) => q.length)
        : [p];
    });
  for (const p of cut2) {
    const q = l.at(-1);
    if (q && p.every((x) => x[0] === '#') && has(q, '§').length === 1 && !has(q, '#').length) q.push(...p);
    else l.push([...p]);
  }
  return { head: ways.join(), parts: l.map((p) => front(front(p, '#'), '§').join(' ')).join() };
}
// A comma belongs to a number only when three digits follow: "5,10" is two numbers.
const COUNT = /^\s*(\d{1,3}(?:,\d{3})+|\d+)\s*(?:pcs?|pieces?|sets?|units?|products?|件|套|个|台)?\.?\s*$/i,
  PC = ['pcs', 'products', 'sets', 'units'];
const pieces = (v) => (typeof v === 'number' ? v : typeof v === 'string' && COUNT.test(v) ? +COUNT.exec(v)[1].replace(/,/g, '') : null);
// The quantity of an order. More than 1,000 is outside the range, so "50,100" is not one number: it can mean 50 or 100, and that is asked.
export const countOf = (v) => {
  const n = pieces(v);
  return typeof v === 'string' && v.includes(',') && n > 1000 ? null : n;
};

// The meaning as a list. An empty entry says nothing. null: only the same words are the same.
function meaning(l) {
  const v = l.value.v,
    s = typeof v === 'string' ? v : null,
    f = fieldOf(l.field),
    units = f?.units || [];
  if (l.field === 'delivery_country') {
    const c = countryCode(v) || (s && find(COUNTRY_WORDS, s));
    return c ? [c] : null;
  }
  if (l.field === 'freight_mode' && s) {
    const id = find(F_MODE, s) || find(F_MODE, s.replace(/[(（][^)）]*[)）]/g, ''));
    return id ? [id, hits(s, /dhl|fedex|ups|ems|tnt/gi)] : null;
  }
  if (l.field === 'material' && s) return material(s);
  if (/^(?:start_date|needed_by)$/.test(l.field) && s) {
    const d = readDate(s);
    return d ? [d] : null;
  }
  if (units.includes('pcs')) {
    const n = pieces(v);
    return n == null ? null : [n];
  }
  if (units.includes('mm') && l.value.unit) {
    const mm = (x) => (x == null ? null : toMM(x, l.value.unit)),
      all = [].concat(v).map(mm);
    return all.every(Number.isFinite) ? [JSON.stringify([all, mm(l.value.low), mm(l.value.high)])] : null;
  }
  return null;
}
const plain = (l) => {
  const v = l.value.v,
    w = typeof v === 'string' && v.trim() && !Number.isNaN(+v) ? +v : v;
  return JSON.stringify([typeof w === 'string' ? w.trim().toLowerCase() : w, l.value.low ?? null, l.value.high ?? null]);
};
export function sameFact(x, y) {
  const a = x.value.unit,
    b = y.value.unit;
  if (plain(x) === plain(y) && (a == null || b == null || a === b || (PC.includes(a) && PC.includes(b)))) return true;
  const limits = (l) => !fieldOf(l.field)?.units.includes('mm') && JSON.stringify([l.value.low ?? null, l.value.high ?? null]),
    m = meaning(x),
    n = meaning(y);
  if (x.field === 'finish') {
    const [p, q] = [x, y].map((l) => (typeof l.value.v === 'string' ? finish(l.value.v) : null));
    return (
      !!p && !!q && limits(x) === limits(y) && p.head === q.head && (p.parts === q.parts || (p.flat !== undefined && p.flat === q.flat))
    );
  }
  // One entry may be the shorter one.
  return !!m && !!n && limits(x) === limits(y) && m.every((p, i) => p === n[i] || (i > 0 && (p === '' || n[i] === '')));
}
