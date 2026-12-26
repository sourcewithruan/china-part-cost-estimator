// Strict input checking from one description of each field. The same description makes the JSON Schema files.
// Nothing is guessed: a word that is not known, or that has two meanings, is an error. Every default and every changed word is reported.
import { N } from './text.mjs';

export const str = (d, o = {}) => ({ k: 'str', d, max: 300, ...o });
export const numb = (d, o = {}) => ({ k: 'num', d, ...o });
export const int = (d, o = {}) => ({ k: 'num', int: true, d, ...o });
export const bool = (d, o = {}) => ({ k: 'bool', d, ...o });
export const date = (d, o = {}) => ({ k: 'date', d, ...o });
export const list = (item, d, o = {}) => ({ k: 'arr', item, d, ...o });
export const obj = (fields, d, o = {}) => ({ k: 'obj', fields, d, ...o });
export const dict = (item, d, o = {}) => ({ k: 'dict', item, d, ...o });
export const any = (d, o = {}) => ({ k: 'any', d, ...o });
// values: [id, ...other names]. two: { word: [possible ids] }. hint: { word: id } gives did_you_mean, never a silent change.
export const one = (values, d, o = {}) => ({ k: 'enum', values: values.map((v) => [].concat(v)), d, ...o });

const CURRENCIES = {
  RMB: 'CNY',
  CNH: 'CNY',
  YUAN: 'CNY',
  元: 'CNY',
  块: 'CNY',
  块钱: 'CNY',
  人民币: 'CNY',
  US$: 'USD',
  美元: 'USD',
  美金: 'USD',
  HK$: 'HKD',
  港元: 'HKD',
  港币: 'HKD',
  NT$: 'TWD',
  台币: 'TWD',
  新台币: 'TWD',
  A$: 'AUD',
  AU$: 'AUD',
  澳元: 'AUD',
  澳币: 'AUD',
  S$: 'SGD',
  新加坡元: 'SGD',
  新币: 'SGD',
  C$: 'CAD',
  CA$: 'CAD',
  加元: 'CAD',
  加币: 'CAD',
  日元: 'JPY',
  '€': 'EUR',
  EURO: 'EUR',
  EUROS: 'EUR',
  欧元: 'EUR',
  '£': 'GBP',
  英镑: 'GBP',
};
// Codes of real currencies, as this computer knows them. CYN is none.
const REAL = (() => {
    try {
      return new Set(Intl.supportedValuesOf('currency'));
    } catch {
      return null;
    }
  })(),
  real = (c) => /^[A-Z]{3}$/.test(c) && (!REAL || REAL.has(c));
export const same = (s) =>
  String(s)
    .toLowerCase()
    .replace(/[\s_\-./()（）]+/g, '');
export function distance(a, b) {
  const m = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let p = m[0];
    m[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const t = m[j];
      m[j] = Math.min(m[j] + 1, m[j - 1] + 1, p + (a[i - 1] === b[j - 1] ? 0 : 1));
      p = t;
    }
  }
  return m[b.length];
}
const swapped = (s) =>
  String(s)
    .toLowerCase()
    .split(/[\s_\-./()（）]+/)
    .filter(Boolean)
    .sort()
    .join(''); // the same words in another order
// A suggestion only for a slip of the pen: other word order, one or two wrong letters, or a part of exactly one known id. A word with another meaning gets none.
export function nearest(word, options) {
  // options: [id, ...names]
  const w = same(word);
  if (!w) return null;
  const x = swapped(word);
  for (const o of options) if (o.some((n) => swapped(n) === x)) return o[0];
  if (w.length < 3) return null;
  const part = [
    ...new Set(
      options
        .filter((o) =>
          o.some((n) => {
            const s = same(n);
            return s !== w && s.length > 3 && (s.startsWith(w) || s.endsWith(w));
          }),
        )
        .map((o) => o[0]),
    ),
  ];
  if (part.length === 1) return part[0];
  if (w.length < 4) return null;
  let best = null,
    bd = Infinity;
  for (const o of options)
    for (const n of o) {
      const d = distance(w, same(n));
      if (d < bd) {
        bd = d;
        best = o[0];
      }
    }
  return bd <= Math.floor(w.length / 4) ? best : null;
}
// Sizes are in mm. A field in another unit is answered with the converted number: with the name alone the old number would be filled in.
const PER = { in: 25.4, ft: 304.8, cm: 10, m: 1000, mm: 1 },
  UNITS = {
    in: /^(in|inch|inches|"|″|英寸)$/i,
    ft: /^(ft|foot|feet|'|英尺)$/i,
    cm: /^(cm|centimet(er|re)s?|厘米|公分)$/i,
    m: /^(m|met(er|re)s?|米)$/i,
    mm: /^(mm|millimet(er|re)s?|毫米)$/i,
  };
const unitOf = (s) => Object.keys(UNITS).find((u) => UNITS[u].test(String(s).trim())) || null;
// A length of the project record in mm. Without a unit it is in mm already. null: the unit is no known length.
const SMALL = [
  [0.001, /^(um|μm|µm|microns?|micromet(er|re)s?|微米)$/i],
  [0.0254, /^(mil|mils|thou)$/i],
];
export const toMM = (v, unit) => {
  const u = String(unit ?? '')
      .trim()
      .replace(/\.$/, ''),
    k = !u ? 1 : (PER[unitOf(u)] ?? SMALL.find((x) => x[1].test(u))?.[0]);
  return k == null ? null : typeof v === 'number' ? +(v * k).toFixed(6) : v;
};
export const TO_MM = N(
  'Sizes are in mm: inches × 25.4, cm × 10, m × 1000, ft × 304.8.',
  '尺寸用毫米：英寸乘 25.4，厘米乘 10，米乘 1000，英尺乘 304.8。',
);
const inMm = (v, f) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^\s*\d*\.?\d+\s*$/.test(v) ? +v : null;
  return Array.isArray(v)
    ? v.every((x) => typeof x === 'number')
      ? JSON.stringify(v.map((x) => +(x * f).toFixed(3)))
      : null
    : n == null
      ? null
      : +(n * f).toFixed(3);
};
const sizeField = (k, F) => {
  const m =
    /^(.+?)[_\s-]*(inches|inch|in|feet|foot|ft|centimet(?:er|re)s?|cm|millimet(?:er|re)s?|met(?:er|re)s?|m|英寸|英尺|厘米|公分|毫米|米)$/i.exec(
      k,
    );
  if (!m) return null;
  const f = Object.keys(F).find((f) => /_mm$/.test(f) && [f, ...(F[f].aka || [])].some((n) => same(n) === same(m[1]) + 'mm'));
  return f ? [f, PER[unitOf(m[2])]] : null;
};
const show = (v) => {
  if (v === undefined) return null;
  const s = JSON.stringify(v);
  return s && s.length > 160 ? s.slice(0, 157) + '…' : v;
};

export class Checker {
  constructor() {
    this.errors = [];
    this.assumptions = [];
    this.corrections = [];
    this.warnings = [];
  }
  err(code, pointer, got, en, zh, more = {}) {
    this.errors.push({ code, pointer: pointer || '/', got: show(got), allowed: null, did_you_mean: null, ...more, detail: N(en, zh) });
  }
  assume(pointer, value, en, zh) {
    this.assumptions.push({ pointer, value, ...(en ? { why: N(en, zh) } : {}) });
  }
  warn(code, en, zh, pointer) {
    this.warnings.push({ code, ...(pointer ? { pointer } : {}), detail: N(en, zh) });
  }
  // All unknown fields of one record make one entry.
  kept(pointer, name) {
    let w = this.warnings.find((x) => x.code === 'UNKNOWN_FIELD_KEPT');
    if (!w) {
      w = { code: 'UNKNOWN_FIELD_KEPT', pointer, fields: [] };
      this.warnings.push(w);
    }
    w.fields.push(pointer);
    const l = w.fields.slice(0, 6).join(', '),
      more = w.fields.length - 6;
    void name;
    w.detail = N(
      `Not known, kept and not used: ${l}${more > 0 ? ` and ${more} more` : ''}.`,
      `不认识这些字段，保留但不使用：${l}${more > 0 ? `，另外 ${more} 个` : ''}。`,
    );
  }

  run(spec, v, p = '') {
    if (v === null && spec.nul) return null;
    switch (spec.k) {
      case 'any':
        return v;
      case 'bool':
        if (typeof v === 'boolean') return v;
        this.err('WRONG_TYPE', p, v, 'Use true or false.', '请填 true 或 false。', { allowed: [true, false] });
        return undefined;
      case 'str': {
        if (typeof v !== 'string') {
          this.err('WRONG_TYPE', p, v, 'Text is expected.', '这里要填文字。');
          return undefined;
        }
        if (spec.currency) {
          const c = v.trim().toUpperCase(),
            k = CURRENCIES[c] || (real(c) ? c : null);
          if (!k) {
            this.err(
              'UNKNOWN_VALUE',
              p,
              v,
              'Write a three-letter code, for example USD, EUR or CNY.',
              '请写三个字母的币种代码，例如 USD、EUR、CNY。',
              { did_you_mean: { $: 'USD', DOLLAR: 'USD', DOLLARS: 'USD', '¥': 'CNY', '￥': 'CNY' }[c] || null },
            );
            return undefined;
          }
          if (k !== v) this.corrections.push({ pointer: p, from: v, to: k });
          return k;
        }
        if (spec.min && v.trim().length < spec.min) {
          this.err('MISSING_FIELD', p, v, 'The text is empty.', '文字是空的。');
          return undefined;
        }
        if (v.length > spec.max) {
          this.err(
            'OUT_OF_RANGE',
            p,
            v,
            `The text has ${v.length} characters. The limit is ${spec.max}. It is not cut.`,
            `文字有 ${v.length} 个字符，上限是 ${spec.max}，不会替您截断。`,
          );
          return undefined;
        }
        if (spec.re && !spec.re.test(v)) {
          this.err('UNKNOWN_VALUE', p, v, spec.reText?.en || 'The text does not have the expected form.', spec.reText?.zh || '格式不对。');
          return undefined;
        }
        return v;
      }
      case 'num': {
        const typed = spec.unit === 'mm' && typeof v === 'string' && /^\s*(\d*\.?\d+)\s*(\D+?)\s*$/.exec(v),
          u = typed && unitOf(typed[2]);
        if (u) {
          const w = inMm(+typed[1], PER[u]);
          this.err(
            'WRONG_TYPE',
            p,
            v,
            `${u === 'mm' ? '' : TO_MM.en + ' '}Write the number alone: ${w}.`,
            `${u === 'mm' ? '' : TO_MM.zh}这里只写数字：${w}。`,
          );
          return undefined;
        }
        if (typeof v !== 'number' || !Number.isFinite(v)) {
          this.err(
            'WRONG_TYPE',
            p,
            v,
            `A number is expected${spec.unit ? ' in ' + spec.unit : ''}, without quotes or unit.`,
            `这里要填数字${spec.unit ? '，单位 ' + spec.unit : ''}，不加引号和单位。`,
          );
          return undefined;
        }
        if (spec.int && !Number.isInteger(v)) {
          this.err('OUT_OF_RANGE', p, v, 'A whole number is expected.', '这里要填整数。');
          return undefined;
        }
        const lo = spec.min ?? -Infinity,
          hi = spec.max ?? Infinity;
        if (v < lo || v > hi || (spec.over != null && v <= spec.over)) {
          const a = spec.over != null ? `more than ${spec.over}` : `from ${lo}`,
            b = spec.over != null ? `大于 ${spec.over}` : `${lo} 起`;
          this.err(
            'OUT_OF_RANGE',
            p,
            v,
            `Allowed: ${a}${hi < Infinity ? ` to ${hi}` : ' upward'}${spec.unit ? ' ' + spec.unit : ''}.`,
            `允许：${b}${hi < Infinity ? `，到 ${hi}` : ''}${spec.unit ? ' ' + spec.unit : ''}。`,
            { allowed: { min: spec.over ?? (lo === -Infinity ? null : lo), max: hi === Infinity ? null : hi } },
          );
          return undefined;
        }
        return v;
      }
      case 'date': {
        const m = typeof v === 'string' && /^(\d{4})-(\d\d)-(\d\d)$/.exec(v),
          t = m && new Date(Date.UTC(+m[1], m[2] - 1, +m[3]));
        if (!m || t.getUTCMonth() !== m[2] - 1 || t.getUTCDate() !== +m[3]) {
          this.err(
            'INVALID_DATE',
            p,
            v,
            'Write the date as YYYY-MM-DD, for example 2027-03-01. The day must exist.',
            '日期写成 YYYY-MM-DD，例如 2027-03-01，而且这一天要存在。',
          );
          return undefined;
        }
        return v;
      }
      case 'enum': {
        if (typeof v !== 'string' && typeof v !== 'number') {
          this.err('WRONG_TYPE', p, v, 'One of the listed words is expected.', '请从列出的词里选一个。', {
            allowed: spec.values.map((x) => x[0]),
          });
          return undefined;
        }
        const ids = spec.values.map((x) => x[0]);
        if (ids.includes(String(v))) return String(v);
        const w = same(v),
          two = spec.two && Object.keys(spec.two).find((x) => same(x) === w);
        if (two) {
          const c = spec.two[two];
          this.err(
            'AMBIGUOUS_VALUE',
            p,
            v,
            c.length === 1 ? `"${v}" is not exact enough. Only ${c[0]} is known here.` : `"${v}" can mean ${c.join(' or ')}. Choose one.`,
            c.length === 1 ? `“${v}”不够具体，这里只有 ${c[0]}。` : `“${v}”可以指 ${c.join(' 或 ')}，请选一个。`,
            { allowed: c },
          );
          return undefined;
        }
        const hit = spec.values.find((x) => x.some((n) => same(n) === w));
        if (hit) {
          this.corrections.push({ pointer: p, from: v, to: hit[0] });
          return hit[0];
        }
        // means: what a longer text can stand for. It is asked, never chosen here.
        const m = spec.means?.(v);
        if (m?.several) {
          this.err(
            'AMBIGUOUS_VALUE',
            p,
            v,
            `"${v}" names more than one country. Which one is meant? Choose one destination.`,
            `“${v}”里有不止一个国家，是哪一个？请选一个目的地。`,
            { allowed: m.ids.length ? m.ids : ids },
          );
          return undefined;
        }
        if (m?.ids.length > 1) {
          this.err(
            'AMBIGUOUS_VALUE',
            p,
            v,
            `"${v}" can mean ${m.ids.join(' or ')}. Choose one.`,
            `“${v}”可以指 ${m.ids.join(' 或 ')}，请选一个。`,
            { allowed: m.ids, did_you_mean: m.named },
          );
          return undefined;
        }
        const hint = spec.hint && Object.keys(spec.hint).find((x) => same(x) === w),
          say = spec.say && Object.keys(spec.say).find((x) => same(x) === w),
          means = spec.sense ? ids.map((k) => `${k}: ${spec.sense[k]}`).join('; ') : '';
        this.err(
          'UNKNOWN_VALUE',
          p,
          v,
          `"${v}" is not known here.${say ? ' ' + spec.say[say].en : ''}${means ? ` ${means}.` : ''}`,
          `不认识“${v}”。${say ? spec.say[say].zh : ''}`,
          {
            allowed: ids,
            did_you_mean: hint ? spec.hint[hint] : m?.ids.length ? m.ids[0] : say || spec.sense ? null : nearest(v, spec.values),
          },
        );
        return undefined;
      }
      case 'arr': {
        if (spec.wrap && !Array.isArray(v) && (typeof v === 'number' || typeof v === 'string')) {
          this.corrections.push({ pointer: p, from: v, to: [v] });
          v = [v];
        }
        if (!Array.isArray(v)) {
          this.err('WRONG_TYPE', p, v, 'A list is expected.', '这里要填列表 [ ]。');
          return undefined;
        }
        if (spec.max && v.length > spec.max)
          this.err('OUT_OF_RANGE', p, v.length, `At most ${spec.max} entries.`, `最多 ${spec.max} 项。`, { allowed: { max: spec.max } });
        if (spec.min && v.length < spec.min)
          this.err(
            spec.emptyCode || 'MISSING_FIELD',
            p,
            v,
            spec.emptyText?.en || `At least ${spec.min} entry is needed.`,
            spec.emptyText?.zh || `至少要有 ${spec.min} 项。`,
          );
        return v.slice(0, spec.max || 2000).map((x, i) => this.run(spec.item, x, `${p}/${i}`));
      }
      case 'dict': {
        if (!v || typeof v !== 'object' || Array.isArray(v)) {
          this.err('WRONG_TYPE', p, v, 'An object { } is expected.', '这里要填对象 { }。');
          return undefined;
        }
        const o = {};
        for (const [k, x] of Object.entries(v)) {
          if (k === '__proto__' || (spec.keys && !spec.keys.includes(k))) {
            this.err('UNKNOWN_FIELD', `${p}/${k}`, k, `"${k}" is not known here.`, `不认识“${k}”。`, {
              allowed: !spec.keys || spec.keys.length > 40 ? null : spec.keys,
              did_you_mean: nearest(
                k,
                (spec.keys || []).map((x) => [x]),
              ),
            });
            continue;
          }
          o[k] = this.run(typeof spec.item === 'function' ? spec.item(k) : spec.item, x, `${p}/${k}`);
        }
        return o;
      }
      case 'obj': {
        if (spec.short && typeof v === 'string') {
          this.corrections.push({ pointer: p, from: v, to: { [spec.short]: v } });
          v = { [spec.short]: v };
        }
        if (!v || typeof v !== 'object' || Array.isArray(v)) {
          this.err('WRONG_TYPE', p, v, 'An object { } is expected.', '这里要填对象 { }。');
          return undefined;
        }
        const F = spec.fields,
          o = {},
          src = {};
        for (const [k, x] of Object.entries(v)) {
          if (x === undefined) continue;
          if (Object.hasOwn(F, k)) {
            src[k] = x;
            continue;
          }
          const alias = Object.keys(F).find((f) => (F[f].aka || []).some((n) => same(n) === same(k)));
          if (alias && v[alias] === undefined) {
            this.corrections.push({ pointer: `${p}/${k}`, from: k, to: alias });
            src[alias] = x;
            continue;
          }
          if (spec.open && k !== '__proto__') {
            o[k] = x;
            this.kept(`${p}/${k}`, k);
            continue;
          }
          const size = sizeField(k, F),
            P = F.parts?.item?.fields,
            mm = size && inMm(x, size[1]);
          if (size) {
            this.err(
              'UNKNOWN_FIELD',
              `${p}/${k}`,
              k,
              `${TO_MM.en}${mm == null ? ' Convert the number first.' : ` Here: ${size[0]}: ${mm}.`}`,
              `${TO_MM.zh}${mm == null ? '请先换算再填。' : `这里写 ${size[0]}: ${mm}。`}`,
              { did_you_mean: size[0] },
            );
            continue;
          }
          // There is no field for the unit. Only a DXF that states none can be told its unit.
          if (
            /^((length|size|dimension|measurement|drawing)?units?|unitsystem|(尺寸|长度)?单位)$/.test(same(k)) &&
            (P || Object.keys(F).some((f) => /_mm$/.test(f)))
          ) {
            const dxf = F.drawing_unit && /\.dxf$/i.test(v.file || ''),
              u = unitOf(x);
            this.err(
              'UNKNOWN_FIELD',
              `${p}/${k}`,
              k,
              `${u === 'mm' ? 'Sizes are always in mm. Leave this field out.' : `There is no field for the unit. ${TO_MM.en} Convert the numbers, then leave this field out.`}${dxf ? ' The unit of a DXF that states none is drawing_unit.' : ''}`,
              `${u === 'mm' ? '尺寸本来就是毫米，请去掉这一项。' : `没有写单位的字段。${TO_MM.zh}请先换算，再去掉这一项。`}${dxf ? 'DXF 自己没写单位时，用 drawing_unit 说明。' : ''}`,
              { did_you_mean: dxf ? 'drawing_unit' : null },
            );
            continue;
          }
          if (P && (sizeField(k, P) || Object.keys(P).some((f) => [f, ...(P[f].aka || [])].some((n) => same(n) === same(k))))) {
            const s = sizeField(k, P),
              f = s?.[0] || Object.keys(P).find((f) => [f, ...(P[f].aka || [])].some((n) => same(n) === same(k))),
              w = s ? inMm(x, s[1]) : show(x);
            this.err(
              'UNKNOWN_FIELD',
              `${p}/${k}`,
              k,
              `This belongs to a part. Place it in parts: "parts": [{"${f}": ${typeof w === 'string' && !s ? JSON.stringify(w) : w}}].${s ? ' ' + TO_MM.en : ''}`,
              `这一项属于零件，请放进 parts："parts": [{"${f}": ${typeof w === 'string' && !s ? JSON.stringify(w) : w}}]。${s ? TO_MM.zh : ''}`,
            );
            continue;
          }
          const near = nearest(
              k,
              Object.keys(F).map((f) => [f, ...(F[f].aka || [])]),
            ),
            sized = /_mm$/.test(near || '');
          this.err(
            'UNKNOWN_FIELD',
            `${p}/${k}`,
            k,
            `The field "${k}" is not known here.${sized ? ' ' + TO_MM.en : ''}`,
            `这里没有“${k}”这个字段。${sized ? TO_MM.zh : ''}`,
            { allowed: Object.keys(F), did_you_mean: near },
          );
        }
        for (const [k, f] of Object.entries(F)) {
          if (Object.hasOwn(src, k)) {
            const r = this.run(f, src[k], `${p}/${k}`);
            if (r !== undefined) o[k] = r;
            continue;
          }
          if (f.req)
            this.err(
              'MISSING_FIELD',
              `${p}/${k}`,
              undefined,
              `"${k}" is needed. ${f.d}`,
              `缺“${k}”。${f.zh || ''}`,
              f.k === 'enum'
                ? { allowed: f.values.map((x) => x[0]) }
                : f.short && f.fields[f.short]?.k === 'enum'
                  ? { allowed: f.fields[f.short].values.map((x) => x[0]) }
                  : {},
            );
          else if (f.def !== undefined) {
            o[k] = typeof f.def === 'object' && f.def !== null ? structuredClone(f.def) : f.def;
            if (!f.quiet) this.assume(`${p}/${k}`, f.def);
          } else if (f.k === 'obj' && f.fill) o[k] = this.run(f, {}, `${p}/${k}`);
        }
        return o;
      }
      default:
        throw new Error('unknown kind ' + spec.k);
    }
  }
}

/* JSON Schema 2020-12 from the same description */
export function toSchema(s) {
  const o = {};
  if (s.d) o.description = s.d + (s.def !== undefined && !s.quiet && s.def !== null ? ` Default: ${JSON.stringify(s.def)}.` : '');
  const t = (x) => (s.nul ? [x, 'null'] : x);
  switch (s.k) {
    case 'str':
      o.type = t('string');
      o.maxLength = s.max;
      if (s.re) o.pattern = s.re.source;
      break;
    case 'num':
      o.type = t(s.int ? 'integer' : 'number');
      if (s.min != null) o.minimum = s.min;
      if (s.over != null) o.exclusiveMinimum = s.over;
      if (s.max != null) o.maximum = s.max;
      break;
    case 'bool':
      o.type = t('boolean');
      break;
    case 'date':
      o.type = t('string');
      o.format = 'date';
      o.pattern = '^\\d{4}-\\d{2}-\\d{2}$';
      break;
    case 'enum':
      o.type = t('string');
      o.enum = s.values.map((x) => x[0]).concat(s.nul ? [null] : []);
      break;
    case 'arr':
      o.type = t('array');
      o.items = toSchema(s.item);
      if (s.min) o.minItems = s.min;
      if (s.max) o.maxItems = s.max;
      break;
    case 'dict':
      o.type = t('object');
      o.additionalProperties = typeof s.item === 'function' ? true : toSchema(s.item);
      break;
    case 'obj': {
      o.type = s.short ? ['object', 'string', ...(s.nul ? ['null'] : [])] : t('object');
      if (s.short) o.description += ` A text alone is read as ${s.short}.`;
      o.properties = Object.fromEntries(Object.entries(s.fields).map(([k, f]) => [k, toSchema(f)]));
      const q = Object.keys(s.fields).filter((k) => s.fields[k].req);
      if (q.length) o.required = q;
      o.additionalProperties = !!s.open;
      break;
    }
    default:
      if (s.types) o.type = t(s.types.length === 1 ? s.types[0] : s.types);
      if (Array.isArray(o.type)) o.type = o.type.flat();
      break;
  }
  if (s.def !== undefined && s.def !== null && s.k !== 'obj') o.default = s.def;
  return o;
}
