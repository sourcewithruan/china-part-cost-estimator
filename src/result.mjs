// The frame that every result shares, and the two sizes it comes in.
import { N } from './text.mjs';

export const TOOL_VERSION = '7.1.0';
export const LIMITS = { concise: 4000, detailed: 20000 };
const size = (o) => JSON.stringify(o).length;
const EMPTY = { inputs_used: {}, assumptions: [], warnings: [], not_included: [], questions: [], next_step: null };

export const ok = (schema, data_date, body) => ({ schema, status: 'ok', tool_version: TOOL_VERSION, data_date, ...EMPTY, ...body });
// The same fault in many places is one entry with all its places.
export function together(errors) {
  const o = [];
  for (const e of errors) {
    const k = o.find(
      (x) => x.code === e.code && x.detail?.en === e.detail?.en && JSON.stringify(x.got ?? null) === JSON.stringify(e.got ?? null),
    );
    if (!k) o.push({ ...e });
    else (k.also_at ||= []).push(e.pointer);
  }
  return o;
}
export const failed = (schema, data_date, errors, more = {}) => ({
  schema,
  status: 'error',
  tool_version: TOOL_VERSION,
  data_date,
  errors: together(errors),
  ...more,
  next_step:
    errors.length && errors.every((e) => e.code === 'GEOMETRY_NOT_PRICED')
      ? N(
          'Nothing in the request is wrong: this part cannot be priced here. Read the reason in errors. Change the file or the process if it names one, or ask a supplier for a quotation.',
          '请求没有写错，是这个零件在这里算不出价。请看 errors 里的原因：能换文件或换工艺的就换，不能的请直接问供应商要报价。',
        )
      : N(
          'Correct every field listed in errors and call again. No number was calculated.',
          '把 errors 里列出的每个字段改好再调用一次。这次没有算出任何数字。',
        ),
});
// Faults are cut at the same length as results. The number of those left out is stated.
export const errorView = (R, detail) => {
  const V = structuredClone(R),
    max = LIMITS[detail] || LIMITS.concise;
  let n = 0;
  while (size(V) > max && V.errors.length > 3) {
    V.errors.pop();
    n++;
  }
  for (const e of V.errors) if (e.also_at?.length > 12) e.also_at = [...e.also_at.slice(0, 12), `and ${e.also_at.length - 12} more`];
  if (n) V.errors_left_out = n;
  return V;
};
export const ask = (to, en, zh, wen, wzh, more = {}) => ({ to, en, zh, why: N(wen, wzh), ...more });

// 0 fine, 2 wrong input, 3 file not readable, 4 geometry has no price, 5 internal fault
export function exitCode(R) {
  if (R.status !== 'error') return 0;
  const c = R.errors.map((e) => e.code);
  return c.includes('INTERNAL')
    ? 5
    : c.every((x) => x === 'GEOMETRY_NOT_PRICED')
      ? 4
      : c.some((x) => ['FILE_NOT_FOUND', 'FILE_UNREADABLE', 'NETWORK_PATH'].includes(x)) &&
          c.every((x) => /^FILE_|^GEOMETRY|^NETWORK_PATH/.test(x))
        ? 3
        : 2;
}

const round = (v) => (typeof v === 'number' && !Number.isInteger(v) ? +v.toFixed(4) : v);
export const tidyNumbers = (o) =>
  Array.isArray(o)
    ? o.map(tidyNumbers)
    : o && typeof o === 'object'
      ? Object.fromEntries(
          Object.entries(o)
            .filter(([, v]) => v !== undefined)
            .map(([k, v]) => [k, tidyNumbers(v)]),
        )
      : round(o);

// Remarks on the form of the input. They come last and are the only warnings that may be cut.
export const NOISE = ['UNKNOWN_FIELD_KEPT', 'OWN_FIELD_NAME'],
  URGENT = [
    'TWO_VALUES',
    'QUANTITY_NOT_CLEAR',
    'NOBODY_CHOSE',
    'TEXT_AIMED_AT_AI',
    'NETWORK_PATH',
    'SIZE_UNIT_DOUBT',
    'SIZE_NOT_USED',
    'BENDS_BELOW_DRAWING',
    'MATERIAL_ASSUMED',
    'THICKNESS_ASSUMED',
    'IGNORED_SHAPES',
    'OPEN_OUTLINE_IGNORED',
    'PROCESS_UNCERTAIN',
    'RAISED_FEATURES',
    'STEPS_NOT_PRICED',
    'BEND_FRAME',
    'DUTY_RATE_SMALL',
    'MIRRORED_PART',
    'LEFT_OR_RIGHT',
    'EQUAL_OUTLINES',
    'BATTERY_NOT_PRICED',
    'FREIGHT_QUOTE_SCOPE',
    'BEND_TOO_THICK',
    'THICK_BEND',
    'BENDS_DO_NOT_FIT',
    'ALLOY_CRACKS',
    'LITTLE_MATERIAL',
    'THIN_TO_MILL',
    'SLENDER',
    'SHORT_FLANGE',
    'LINES_ACROSS',
    'LINES_AS_BENDS',
    'BEND_PAIRS',
    'OPEN_CUTOUT',
    'ITEM_WITHOUT_PRICE',
    'ITEM_WITHOUT_WEIGHT',
  ];
const rank = (w) => (URGENT.includes(w.code) ? URGENT.indexOf(w.code) : NOISE.includes(w.code) ? 100 + NOISE.indexOf(w.code) : 50);
export const inOrder = (list) =>
  (list || [])
    .map((w, i) => [w, i])
    .sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1])
    .map((x) => x[0]);
// Shortens lists until the result fits. What was left out is counted in `omitted`, so nothing disappears in silence.
// order: [path, smallest length], first ones are cut first. A function in place of the length shortens the result itself and returns what it left out.
// The entries for the record stay whole or go as a whole: half of them would leave the record wrong.
export function fit(R, limit, order, note = 'Call again with "detail": "detailed" for the rest.') {
  R = structuredClone(R);
  if (R.warnings) R.warnings = inOrder(R.warnings);
  const omitted = { ...(R.omitted || {}) },
    at = (p) => p.split('.').reduce((o, k) => o?.[k], R),
    left = {};
  const put = (p, v) => {
    const k = p.split('.'),
      last = k.pop(),
      o = k.reduce((x, y) => x?.[y], R);
    if (o) {
      if (v === undefined) delete o[last];
      else o[last] = v;
    }
  };
  for (const [p, keep] of order) {
    if (typeof keep === 'function') {
      if (size(R) + 60 > limit) {
        const what = keep(R);
        if (what) {
          omitted[p] = what;
          R.omitted = omitted;
          R.omitted_note = note;
        }
      }
      continue;
    }
    while (size(R) + 60 > limit) {
      const v = at(p);
      if (v === undefined || v === null) break;
      if (p === 'warnings') {
        const i = v.findIndex((w) => NOISE.includes(w.code));
        if (i < 0) break;
        put(
          p,
          v.filter((_, k) => k !== i),
        );
        omitted[p] = left[p] = (left[p] || 0) + 1;
      } else if (Array.isArray(v) && p !== 'record_changes') {
        if (v.length <= keep) break;
        left[p] = (left[p] || 0) + 1;
        put(p, v.slice(0, -1));
        omitted[p] = left[p];
        if (!at(p).length) put(p, undefined);
      } else {
        put(p, undefined);
        omitted[p] = 'left out';
      }
      R.omitted = omitted;
      R.omitted_note = note;
    }
    if (size(R) + 60 <= limit) break;
  }
  return R;
}
