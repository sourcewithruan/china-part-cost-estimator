// Turns files and typed dimensions into part records, and lists what a buyer should check.
import { parseDXF, partsFromDXF, flatPart, sameFlat, pairsWithin, guessUnit, rectanglePart, INCH, ReadError } from './geo-flat.mjs';
import { MATERIALS, finishOK } from './cost-rates.mjs';
import { partBox } from './cost-ship.mjs';
import { trim } from './text.mjs';
import { limits, hollow, maybeSheet, faceted, maybeBlock, maybeBent } from './cost-limits.mjs';

let seq = 0;
export const newId = () => 'p' + ++seq;
const base = (name, extra) => ({
  id: newId(),
  name,
  per: 1,
  material: null,
  finish: 'none',
  taps: 0,
  sinks: 0,
  pems: 0,
  weld: 0,
  tol: 'standard',
  bends: null,
  ok: true,
  asks: {},
  ...extra,
});

const defMat = { sheet: 'A5052', mill: 'A6061', turn: 'A6061', print: 'MJF', laser: 'PMMA', vcast: 'PU', mold: 'ABS' };
// The material and finish of each process are kept, so that trying another process loses nothing.
// A sheet part with formed or raised features is read as milled when they are large. Stated as sheet metal it keeps its flat size.
export function setProcess(p, proc) {
  if ((proc === 'sheet' || proc === 'laser') && p.geo && !p.geo.sheet && p.geo.notSheet?.sheet)
    p.geo = { ...p.geo, sheet: p.geo.notSheet.sheet };
  if (p.process && p.process !== proc) {
    p.keep = { ...p.keep, [p.process]: [p.material, p.finish, p.asks.material] };
    if (p.keep[proc]) [p.material, p.finish, p.asks.material] = p.keep[proc];
  }
  p.process = proc;
  if (!p.material || !MATERIALS[p.material].p.includes(proc)) {
    p.material = defMat[proc];
    p.asks.material = true;
  }
  if (!finishOK(p.finish, proc, p.material)) p.finish = 'none';
  if ((proc === 'sheet' || proc === 'laser') && !p.t) {
    p.t = p.geo?.sheet?.t || 2;
    p.asks.t = !p.geo?.sheet?.t;
  }
}

export function fromDXF(name, text, opt = {}) {
  const doc = parseDXF(text),
    guess = doc.unitScale ? null : guessUnit(doc);
  const src = {
    type: 'dxf',
    name,
    doc,
    scale: opt.scale || doc.unitScale || guess.scale,
    guessed: !doc.unitScale && !opt.scale,
    layers: opt.layers || {},
    closeGaps: opt.closeGaps || 0,
    bends: opt.bends ?? null,
    flat: !!opt.flat,
    several: false,
  };
  return buildDXF(src);
}
// One entry for both kinds of file. analyse reads the STEP file and is given by the caller.
const decode = (b) => {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(b);
  } catch {
    return new TextDecoder('gb18030').decode(b);
  }
};
export const readPartFile = async ({ kind, name, bytes, opt }, analyse) =>
  kind === 'dxf' ? fromDXF(name, decode(bytes), opt) : fromSolids(name, await analyse(bytes, opt.kf));
export function buildDXF(src, old = []) {
  const r = partsFromDXF(src.doc, src),
    stem = src.name.replace(/\.dxf$/i, ''),
    G = [];
  src.read = new Map(Object.entries(r.read || {}));
  // Equal outlines are one part with a count, as in a STEP file. A left and a right hand with bends stay two parts.
  for (const s of r.parts) {
    let of = null,
      same = null;
    for (const g of G) {
      const how = sameFlat(g.s, s);
      if (how === 'same') {
        same = g;
        break;
      }
      if (how === 'mirror') of ??= G.indexOf(g) + 1;
    }
    if (same) same.n++;
    else G.push({ s, n: 1, of });
  }
  if (G.length > 1 && !src.several) r.issues.push({ code: 'several', n: G.length });
  if (!r.parts.length) {
    const p = old[0] || base(stem, { src });
    return [Object.assign(p, { ok: false, geo: { gaps: r.open }, issues: r.issues, src })];
  }
  return G.map(({ s, n, of }, i) => {
    const p = old[i] || base(G.length > 1 ? `${stem} ${i + 1}` : stem, { src });
    if ((p.inFile || 1) !== n) {
      p.per = n;
      p.inFile = n;
    }
    Object.assign(p, {
      ok: true,
      body: G.length > 1 || n > 1 ? i + 1 : null,
      geo: { kind: 'flat', sheet: s, size: [...s.blank, 0], gaps: r.open },
      issues: [
        ...r.issues.map((x) => (G.length > 1 && /lines$/.test(x.code) ? { ...x, many: true } : x)),
        ...(n > 1 ? [{ code: 'equal', n }] : []),
        ...(of ? [{ code: 'mirror', of }] : []),
      ],
      src,
    });
    if (!p.process) setProcess(p, 'sheet');
    return p;
  });
}
export function fromSolids(name, list) {
  const stem = name.replace(/\.(step|stp)$/i, '');
  return list.map((g, i) => {
    const p = base(list.length > 1 ? `${stem} ${i + 1}` : stem, {
      geo: g,
      issues: [...(g.mirrorOf ? [{ code: 'mirror', of: g.mirrorOf }] : []), ...(g.hands ? [{ code: 'hands' }] : [])],
      body: list.length > 1 || g.count > 1 ? i + 1 : null,
      readAs: g.process,
      per: g.count || 1,
      sinks: g.sheet ? g.sinks || 0 : 0,
      src: { type: 'step', name },
    });
    if (g.sheet) p.t = g.sheet.t;
    setProcess(p, g.process);
    return p;
  });
}
// The lines from edge to edge are the bends the buyer stated, together with the bend lines of the drawing: they set the folded size, and nothing is left uncounted.
export function linesAsBends(p) {
  const s = p.geo?.sheet,
    list = p.issues || [],
    across = (x) => ((x.code === 'open-lines' && x.across) || x.code === 'ignored-lines') && !x.many;
  if (!s || p.bends == null) return false;
  let made = null,
    i = -1,
    x = null;
  const drawn = s.bends.length,
    fits = (lines, n) => {
      if (drawn + n !== p.bends && drawn + lines.length !== p.bends) return null;
      const q = flatPart({ outer: s.outer, inners: s.inners, bends: [...s.bendSegs, ...lines] });
      return !drawn || q.bends.length === p.bends ? q : null;
    };
  for (const [k, y] of list.entries())
    if (!made && across(y)) {
      made = fits(y.lines, y.code === 'ignored-lines' ? y.n : y.across);
      for (const l of y.layers || []) made ||= fits(l.lines, l.n);
      if (made) {
        i = k;
        x = y;
      }
    }
  if (!made) return false;
  p.geo = { ...p.geo, sheet: made };
  p.bends = null;
  p.issues = list.filter((_, k) => k !== i);
  if (x.rest > 0) p.issues.push({ code: 'open-lines', n: x.rest, mm: x.restMm, across: 0 });
  return true;
}
export function fromForm(f) {
  const { kind, name, w, h, t, z, d, l, fill, holes, bends, setups, share = null, cut = null } = f,
    form = { kind, name, w, h, t, z, d, l, fill, holes, bends, setups, share, cut },
    p = base(f.name, { src: { type: 'typed', form, first: form }, issues: [] });
  if (!f.name) {
    p.auto = { en: 'Typed part', zh: '手填零件' };
    p.name = p.auto.en;
  } // the caller shows p.auto in its own language
  if (f.kind === 'sheet' || f.kind === 'laser') {
    p.geo = {
      kind: 'flat',
      sheet: { ...rectanglePart({ ...f, share, cut }), holeToBend: null, flange: null },
      size: [Math.max(f.w, f.h), Math.min(f.w, f.h), f.t],
    };
    p.t = f.t;
    setProcess(p, f.kind);
  } else if (f.kind === 'turn') {
    const v = ((Math.PI / 4) * f.d ** 2 * f.l * f.fill) / 100;
    p.geo = {
      kind: 'solid',
      volume: v,
      area: Math.PI * f.d * f.l + (Math.PI / 2) * f.d ** 2,
      size: [Math.max(f.l, f.d), f.d, Math.min(f.l, f.d)],
      round: { d: f.d, l: f.l, offAxis: f.holes > 1 },
      solid: { setups: 1, holes: Array.from({ length: f.holes || 0 }, () => ({ d: 5, depth: f.l })), minCorner: null, cornerDepth: 0 },
    };
    setProcess(p, 'turn');
  } // one hole is the bore, more of them lie beside the axis
  else {
    const v = (f.w * f.h * f.z * f.fill) / 100,
      a = 2 * (f.w * f.h + f.w * f.z + f.h * f.z) * (f.fill < 60 ? 1.6 : 1.15);
    p.geo = {
      kind: 'solid',
      volume: v,
      area: a,
      size: [f.w, f.h, f.z].sort((x, y) => y - x),
      solid: {
        setups: f.kind === 'mill' ? f.setups : 2,
        holes: Array.from({ length: f.kind === 'mill' ? f.holes : 0 }, () => ({ d: 5, depth: 5 })),
        minCorner: null,
        cornerDepth: 0,
      },
    };
    setProcess(p, f.kind);
  }
  return p;
}

// Another process for typed dimensions: the same block or bar, measured again.
export function reform(p, kind) {
  const a = p.src.first,
    bar = a.kind === 'turn',
    form =
      kind === a.kind
        ? a
        : { ...a, kind, holes: 0, bends: 0, setups: 2, ...(bar ? { w: a.l, h: a.d, z: a.d, fill: (a.fill * Math.PI) / 4 } : {}) },
    q = fromForm(form);
  p.geo = q.geo;
  p.src = { ...p.src, form };
  setProcess(p, kind);
}
const ROLE = { cut: ['cut', '切割线'], bend: ['bend lines', '折弯线'], skip: ['ignored', '忽略'] },
  rolesText = (list, l) => {
    const odd = (list || []).filter((x) => x[1] !== 'cut').slice(0, 6);
    return !odd.length
      ? ''
      : l === 'zh'
        ? `图层是按名字认的：${odd.map((x) => `${x[0]} 当作${ROLE[x[1]][1]}`).join('，')}。认错了请用 dxf_layers 写明。`
        : ` Layers were read by their names: ${odd.map((x) => `${x[0]} as ${ROLE[x[1]][0]}`).join(', ')}. Correct this with dxf_layers.`;
  };
export function errorText(e, name) {
  const why = String(e.data?.why || '')
      .replace(/\s+/g, ' ')
      .slice(0, 160),
    full = /memory|heap/i.test(why),
    typed = [' You can price the part from its dimensions without the file.', '也可以不用文件，直接填尺寸算价。'];
  const stopped = full
    ? [
        'The file needs more memory than the reader may use. Export the part alone.' + typed[0],
        '读这个文件要用的内存超过上限。请单独导出这个零件。' + typed[1],
      ]
    : [
        `The reader stopped at this file. ${why ? `Reason: ${why}.` : 'It gave no reason.'}` + typed[0],
        `程序读这个文件时停了，${why ? `原因：${why}。` : '没有给出原因。'}` + typed[1],
      ];
  const ext = (name.match(/\.([^.]+)$/) || [])[1]?.toLowerCase();
  const T = {
    empty: ['The file is empty.', '文件是空的。'],
    'dxf-binary': ['This is a binary DXF. Save it as an ASCII DXF.', '这是二进制 DXF，请另存为 ASCII DXF。'],
    dwg: ['This is a DWG file. Save it as DXF.', '这是 DWG 文件，请另存为 DXF。'],
    'dxf-format': ['This is not a readable DXF file.', '读不出来，这不是有效的 DXF。'],
    'no-geometry': ['The DXF holds no lines or arcs.', 'DXF 里没有线条。'],
    'no-closed': [
      `No closed outline was found.${rolesText(e.data?.layers, 'en')}`,
      `没有找到闭合的轮廓。${rolesText(e.data?.layers, 'zh')}`,
    ],
    'step-format': ['This is not a readable STEP file.', '读不出来，这不是有效的 STEP。'],
    'no-solid': ['The STEP file holds surfaces only, no solid body. Export a solid.', 'STEP 里只有曲面，没有实体。请导出实体。'],
    ext: [
      `.${ext} files cannot be read here. Export STEP for solid parts or DXF for flat parts.`,
      `读不了 .${ext} 文件。立体零件请导出 STEP，平板件请导出 DXF。`,
    ],
    big: ['The file is larger than 60 MB. Export the part alone.', '文件超过 60 MB，请单独导出这个零件。'],
    'too-slow': [
      `The file was not read within ${e.data?.seconds || 45} seconds and was given up. Export the part alone, or export it again.`,
      `${e.data?.seconds || 45} 秒没读完，已停止。请单独导出这个零件，或重新导出一次。`,
    ],
    'no-time': [
      `The files before this one used up the ${e.data?.seconds || 45} seconds of this call. Read this file in a call of its own.`,
      `前面的文件已经用完这次调用的 ${e.data?.seconds || 45} 秒。请单独再读这个文件。`,
    ],
    cancelled: ['The reading was cancelled.', '读取已取消。'],
    'too-many':
      e.data?.max >= 1e6
        ? [
            `The outlines of this drawing need more than ${e.data.max.toLocaleString('en-US')} points. That happens with thousands of holes. Give the part by dimensions: length_mm, width_mm, thickness_mm and cut_length_mm, the length of all cuts with the holes.`,
            `这张图的轮廓要用 ${e.data.max.toLocaleString('en-US')} 个以上的点，孔有几千个时会这样。请不用文件，直接给尺寸：length_mm、width_mm、thickness_mm，再加 cut_length_mm，也就是连孔在内的切割总长。`,
          ]
        : [
            `The drawing holds ${e.data?.n > 1e9 ? 'more than a billion' : e.data?.n ? e.data.n.toLocaleString('en-US') : 'too many'} lines, arcs and points, with all copies of its blocks. The limit is ${(e.data?.max || 20000).toLocaleString('en-US')}. Export the part alone. For a plate with thousands of holes, give length_mm, width_mm, thickness_mm and cut_length_mm instead of the file.`,
            `图里的线条和点太多（连同图块的复制一共 ${e.data?.n > 1e9 ? '十亿以上' : e.data?.n ? e.data.n.toLocaleString('en-US') : '很多'}），上限是 ${(e.data?.max || 20000).toLocaleString('en-US')}。请单独导出这个零件。如果是有几千个孔的板，请不用文件，直接给 length_mm、width_mm、thickness_mm 和 cut_length_mm。`,
          ],
    'reader-died': stopped,
    'solid-fault': stopped,
    'no-kernel': [
      'This page holds no STEP reader. Use the page part-cost-estimate.html or the command line.',
      '这个网页里没有 STEP 读取，请用「part-cost-estimate.html」或命令行。',
    ],
    'half-page': [
      'The page did not arrive completely, so the STEP reader is missing. Open the page again.',
      '网页没有下载完整，缺了读 STEP 的部分。请重新打开网页。',
    ],
    kernel: [
      'The STEP reader did not start in this browser. Use a current version of Chrome, Edge, Firefox or Safari.',
      '这个浏览器没能启动 STEP 读取，请换新版 Chrome、Edge、Firefox 或 Safari。',
    ],
  };
  const t = T[e.code] || T[ext === 'dxf' ? 'dxf-format' : 'step-format'];
  return { en: t[0], zh: t[1] };
}

export const LIMITS = {
  jlc: { n: 'JLCCNC', u: 'https://jlccnc.com/blog/sheet-metal-design' },
  jlcp: { n: 'JLCCNC', u: 'https://jlccnc.com/sheet-metal-fabrication' },
};
const centre = { en: 'If it is only a centre line, change nothing.', zh: '如果只是中心线，不用改。' },
  total = (i, all, own = i.n) => {
    const more = all - own,
      t = more
        ? [
            `, the total with the ${more} that ${more === 1 ? 'is' : 'are'} drawn as ${more === 1 ? 'a bend line' : 'bend lines'}`,
            `，也就是连图上已有的 ${more} 道一共 ${all} 道`,
          ]
        : ['', ''];
    return i.many
      ? { en: '', zh: '', page: { en: '', zh: '' } }
      : { en: `, or bends: ${all}${t[0]}`, zh: `，或 bends: ${all}${t[1]}`, page: { en: ` to ${all}${t[0]}`, zh: ` ${all}${t[1]}` } };
  };
const mm = (v) => trim(v, 1) + ' mm',
  pt = (p) => `(${trim(p[0], 2)}, ${trim(p[1], 2)})`,
  where = (a, z) =>
    a?.length
      ? z
        ? `位置（图纸坐标）：${a.map((g) => `${pt(g.from)} 到 ${pt(g.to)}`).join('；')}。`
        : ` In drawing coordinates: ${a.map((g) => `${pt(g.from)} to ${pt(g.to)}`).join('; ')}.`
      : '';
// level: stop, warn, note. fix: action id.
// Whether a stated folded size can come from this flat sheet.
function foldedFault(p) {
  const s = p.geo.sheet,
    B = [...p.folded].sort((a, b) => b - a),
    diag = Math.hypot(...s.blank),
    N0 = (l) => l.map((v) => trim(v, 0)).join(' × ');
  if (B[0] > diag + 2 * p.t)
    return {
      level: 'stop',
      max: Math.floor(diag + 2 * p.t),
      en: `A folded side cannot be longer than the diagonal of the flat sheet, ${trim(diag, 0)} mm. Check the unit.`,
      zh: `折弯后的任何一边都不会超过展开板的对角线 ${trim(diag, 0)} mm，请核对单位。`,
    };
  if (B[0] * B[1] * B[2] < s.area * p.t * 0.9)
    return {
      level: 'stop',
      en: `A box of ${N0(B)} mm after bending is smaller than the metal of the part. Check the unit.`,
      zh: `折弯后 ${N0(B)} mm 的外形，比零件本身的金属体积还小，请核对单位。`,
    };
  // Folded sides come out of the sheet, and the largest side between two bends stays flat. n bends leave a side of at least 1/(n + 1) of the sheet.
  const [w, h] = [...s.blank].sort((a, b) => b - a),
    n = p.bends ?? s.bends.length,
    over = B[0] + B[1] + B[2] > (w + h) * 1.05 + 3 * p.t,
    low = B[2] > 4 * p.t && Math.max(w - B[0], h - B[1]) < 0.5 * (B[2] - 2 * p.t);
  let least = Infinity;
  for (let a = 0; a <= n; a++) least = Math.min(least, Math.hypot(w / (a + 1), h / (n - a + 1)));
  const small = Math.hypot(...B) < 0.9 * least;
  if (over || low || small)
    return {
      level: 'warn',
      en: `A folded size of ${N0(B)} mm is hardly possible with a flat sheet of ${N0(s.blank)} mm${small ? ` and ${n} bend${n === 1 ? '' : 's'}: it is too small` : low ? ': the sides have to come out of the sheet' : ''}. The flat size sets the factory price, the folded size sets the freight. Check both.`,
      zh: `展开 ${N0(s.blank)} mm 的板${small ? `、${n} 道折弯` : ''}，很难折成 ${N0(B)} mm${small ? '，这个尺寸太小了' : low ? '：侧边的料要从板上来' : ''}。展开尺寸决定出厂价，折弯后的尺寸决定运费，两个都请核对。`,
    };
  return null;
}
// A stated number of bends settles the lines that run across the part. For the texts below: how many bends the drawing holds with them.
const bendsTold = (p) => p.bends != null || !!p.bendsSaid;
export function checks(p) {
  const out = [],
    add = (level, code, en, zh, x) => out.push({ level, code, text: { en, zh }, ...x }),
    g = p.geo || {},
    s = g.sheet;
  const unsure = (en, zh) =>
    add('warn', 'process-uncertain', `${en} Choose the process in step 2.`, `${zh}，请在第 2 步选工艺。`, {
      api: { en: `${en} State process for the estimate.`, zh: `${zh}，算价时请写明 process。` },
    });
  if (
    p.readAs &&
    p.process === p.readAs &&
    ['mill', 'turn'].includes(p.process) &&
    !p.geo.tube &&
    (hollow(p.geo) || faceted(p.geo) || maybeSheet(p) || maybeBent(p))
  )
    unsure(
      `Priced as machined from a block, because the file does not say how the part is made. ${hollow(p.geo) ? 'The shape looks rather printed or molded.' : faceted(p.geo) ? 'The surface is free and made of small planes, as in a file for 3D printing.' : maybeBent(p) ? `With even walls of ${mm(s.t)} and sharp corners it may also be bent sheet.` : 'It may also be sheet metal with pressed or welded features.'}`,
      `文件里没写工艺，这里按整块料机加工算。${hollow(p.geo) ? '但形状更像打印或注塑的' : faceted(p.geo) ? '但曲面是用很多小平面拼成的，像 3D 打印的文件' : maybeBent(p) ? `壁厚都是 ${mm(s.t)}、折角没有圆弧，它也可能是钣金折弯的` : '它也可能是钣金，再冲压或焊上凸起'}`,
    );
  if (p.readAs === 'sheet' && maybeBlock(p) && (p.asks.material || MATERIALS[p.material]?.p.includes('mill')))
    unsure(
      `Priced as bent sheet. ${mm(s.t)} thick with sharp corners, it may also be milled from a block.`,
      `这里按钣金折弯算。${mm(s.t)} 厚、折角没有圆弧，也可能是整块料铣的`,
    );
  if (p.src?.type === 'dxf' && s && p.process === 'sheet' && p.bends != null && p.bends < s.bends.length)
    add(
      'warn',
      'bends-below-drawing',
      `The drawing holds ${s.bends.length} bend lines, and ${p.bends} ${p.bends === 1 ? 'is' : 'are'} stated. The price holds ${p.bends}.`,
      `图上有 ${s.bends.length} 道折弯线，填的是 ${p.bends} 道，这里按 ${p.bends} 道算。`,
    );
  for (let i of p.issues || []) {
    if (i.code === 'open-outline') {
      if (i.mm == null)
        add(
          'stop',
          'open-outline',
          `The outline is not closed, and no gap below 5 mm explains it. Correct the file. There is no price until then.${where(i.at)}`,
          `外轮廓没闭合，也没找到 5 mm 以内的缺口。请改好文件，改好之前不报价。${where(i.at, 1)}`,
        );
      else
        add(
          'stop',
          'open-outline',
          `The outline is open by ${mm(i.mm)}. There is no price until it is closed.${where(i.at)}`,
          `外轮廓有 ${mm(i.mm)} 的缺口，闭合之前不报价。${where(i.at, 1)}`,
          { fix: 'close', mm: Math.ceil(i.mm * 100) / 100 },
        );
    }
    if (i.code === 'open-cutout')
      add(
        'warn',
        'open-cutout',
        `${i.n === 1 ? 'A cutout is' : i.n + ' cutouts are'} open by ${mm(i.mm)} and not counted yet.${where(i.at)}`,
        `有 ${i.n} 个开口没闭合（缺口 ${mm(i.mm)}），还没有计入。${where(i.at, 1)}`,
        i.mm <= 5 ? { fix: 'close', mm: Math.ceil(i.mm * 100) / 100 } : {},
      );
    if (i.code === 'open-cutout' && !i.edge) {
      const c = out.at(-1);
      c.api = {
        en: `${c.text.en} To close ${i.n === 1 ? 'it' : 'them'} here, state close_gaps_mm: ${c.mm}.`,
        zh: `${c.text.zh}要在这里合上，请填 close_gaps_mm: ${c.mm}。`,
      };
    }
    if (i.code === 'open-cutout' && i.edge) {
      const t = out.at(-1).text;
      t.en += ` ${i.edge === i.n ? (i.n === 1 ? 'It is a notch' : 'They are notches') : `${i.edge} of them ${i.edge === 1 ? 'is a notch' : 'are notches'}`} at the edge of the plate. Drawn into the outline, ${i.edge === 1 ? 'it counts' : 'they count'}.`;
      t.zh += `${i.edge === i.n ? '它们' : `其中 ${i.edge} 个`}是板边上的缺口，画进外轮廓就算进去。`;
    }
    if (i.code === 'marks')
      add(
        'warn',
        'marks',
        `${i.n === 1 ? 'A hole is' : i.n + ' holes are'} drawn as circles on one centre. Only the smallest circle is cut. Set tapped holes or countersinks in step 2.`,
        `有 ${i.n} 个孔画成了同心圆，只按最小的圆切割。攻丝或沉孔请在第 2 步填。`,
        {
          api: {
            en: `${i.n === 1 ? 'A hole is' : i.n + ' holes are'} drawn as circles on one centre. Only the smallest circle is cut. State tapped_holes or countersinks.`,
            zh: `有 ${i.n} 个孔画成了同心圆，只按最小的圆切割。攻丝或沉孔请填 tapped_holes 或 countersinks。`,
          },
        },
      );
    if (i.code === 'several')
      add(
        'warn',
        'several',
        `The file holds ${i.n} outlines, and each is priced as a part. Remove the ones that are only views.`,
        `文件里有 ${i.n} 个轮廓，每个都按一个零件计价。只是视图的请删除。`,
        { fix: 'several' },
      );
    if (i.code === 'closed-gaps')
      add(
        'note',
        'closed-gaps',
        `A gap of up to ${mm(i.mm)} was closed here. Correct the file before ordering.`,
        `缺口（最大 ${mm(i.mm)}）在这里补上了。下单前请改好原文件。`,
      );
    if (i.code === 'ignored-shapes' && i.layers.some((x) => !x.gap)) {
      const shut = i.layers.filter((x) => !x.gap),
        names = shut.map((x) => x.layer).join(', '),
        first = shut.find((x) => x.larger) || shut[0];
      i = { ...i, layers: shut, n: shut.reduce((s, x) => s + x.n, 0), larger: shut.some((x) => x.larger) };
      add(
        'warn',
        'ignored-shapes',
        `${i.n === 1 ? 'A closed shape' : i.n + ' closed shapes'} on ${i.layers.length === 1 ? 'the layer' : 'the layers'} ${names} ${i.n === 1 ? 'is' : 'are'} not counted, because of the layer name.${i.larger ? ` The largest is bigger than the part that is priced.` : ''} If ${i.n === 1 ? 'it belongs' : 'they belong'} to the part, change the layer.`,
        `图层 ${names} 按名字忽略了，里面有 ${i.n} 个闭合图形没有计入${i.larger ? '，最大的一个比现在计价的零件还大' : ''}。如果属于零件，请改图层。`,
        {
          api: {
            en: `${i.n === 1 ? 'A closed shape' : i.n + ' closed shapes'} on ${i.layers.length === 1 ? 'the layer' : 'the layers'} ${names} ${i.n === 1 ? 'is' : 'are'} not counted, because of the layer name.${i.larger ? ' The largest is bigger than the part that is priced.' : ''} If ${i.n === 1 ? 'it belongs' : 'they belong'} to the part, state dxf_layers: ${JSON.stringify({ [first.layer]: 'cut' })}.`,
            zh: `图层 ${names} 按名字忽略了，里面有 ${i.n} 个闭合图形没有计入${i.larger ? '，最大的一个比现在计价的零件还大' : ''}。如果属于零件，请填 dxf_layers: ${JSON.stringify({ [first.layer]: 'cut' })}。`,
          },
        },
      );
    }
    if (i.code === 'lines-as-bends') {
      const one = i.n === 1,
        t = [
          `The name of the layer ${i.layer} speaks of bends and of openings. ${one ? '1 line runs' : i.n + ' lines run'} from edge to edge on it and ${one ? 'is' : 'are'} counted as ${i.bends === 1 ? '1 bend' : i.bends + ' bends'}. If ${one ? 'it is' : 'they are'} cut, `,
          `图层 ${i.layer} 的名字里既有折弯又有开口的字。上面有 ${i.n} 条线从一边直通另一边，这里算了 ${i.bends} 道折弯。如果是切割线，`,
        ];
      add('warn', 'lines-as-bends', `${t[0]}read the layer as cut lines.`, `${t[1]}请把这个图层改成切割线。`, {
        api: { en: `${t[0]}state dxf_layers: {"${i.layer}": "cut"}.`, zh: `${t[1]}请填 dxf_layers: {"${i.layer}": "cut"}。` },
      });
    }
    if (i.code === 'bend-layer-shapes' && i.outline)
      add(
        'warn',
        'bend-layer-shapes',
        `The lines on the layer ${i.layer} close to an outline, and no outline on a cut layer surrounds them. They are read as cut lines, although the layer name reads like bend lines.`,
        `图层 ${i.layer} 上的线围成了外轮廓，外面没有别的切割轮廓。虽然图层名像折弯线，这里按切割线算。`,
      );
    else if (i.code === 'bend-layer-shapes')
      add(
        'warn',
        'bend-layer-shapes',
        `${i.n === 1 ? 'A closed shape' : i.n + ' closed shapes'} on the bend layer ${i.layer} ${i.n === 1 ? 'is' : 'are'} counted as ${i.n === 1 ? 'a cutout' : 'cutouts'}. A closed shape is no bend line.`,
        `折弯图层 ${i.layer} 上有 ${i.n} 个闭合图形，按开口计入了。闭合图形不是折弯线。`,
      );
    if (i.code === 'ignored-lines') {
      const names = i.layers.map((x) => x.layer).join(', ');
      const all = (s?.bends.length || 0) + i.n,
        sum = total(i, all);
      if (!bendsTold(p))
        add(
          'warn',
          'lines-across',
          `${i.n === 1 ? '1 line runs' : i.n + ' lines run'} from edge to edge on the layer ${names} and ${i.n === 1 ? 'is' : 'are'} not counted, because of the layer name. If ${i.n === 1 ? 'it is a bend line' : 'they are bend lines'}, read the layer as bend lines, or set the number of bends in step 2${sum.page.en}: the price goes up. ${centre.en}`,
          `图层 ${names} 按名字忽略了，里面有 ${i.n} 条线从一边直通另一边，没有计入。如果是折弯线，请把这个图层改成折弯线，或在第 2 步填折弯数${sum.page.zh}，价格会更高。${centre.zh}`,
          {
            n: i.n,
            api: {
              en: `${i.n === 1 ? '1 line runs' : i.n + ' lines run'} from edge to edge on the ignored layer ${names} and ${i.n === 1 ? 'is' : 'are'} not counted. If ${i.n === 1 ? 'it is a bend line' : 'they are bend lines'}, state dxf_layers: {"${i.layers[0].layer}": "bend"}${sum.en}. ${centre.en}`,
              zh: `图层 ${names} 按名字忽略了，里面有 ${i.n} 条线从一边直通另一边，没有计入。如果是折弯线，请填 dxf_layers: {"${i.layers[0].layer}": "bend"}${sum.zh}。${centre.zh}`,
            },
          },
        );
    }
    if (i.code === 'corner-lines')
      add(
        'warn',
        'corner-lines',
        `${i.n} lines on the cut layer run from corner to corner of the outline. They are read as bend lines: as a cutout they would cut the part apart.`,
        `切割图层上有 ${i.n} 条线从外轮廓的一个角连到另一个角。这里按折弯线算：如果是开口，零件会断开。`,
      );
    // Settled when one outline was chosen with body, or when the number of pieces was set to 1.
    if (i.code === 'equal' && !p.picked && p.per > 1) {
      const times = p.per !== i.n && p.per % i.n === 0 ? p.per / i.n : 0,
        x = times ? [` (${i.n} outlines × ${times})`, `（${i.n} 个轮廓 × ${times}）`] : ['', ''];
      add(
        'warn',
        'equal-outlines',
        `The file holds ${i.n} equal outlines. They are counted as ${p.per} pieces of one part per product${x[0]}. If the drawing only repeats the part, set 1 piece.`,
        `文件里有 ${i.n} 个一样的轮廓，按每套 ${p.per} 件同一种零件算${x[1]}。如果图上只是重复画，请把数量改成 1。`,
        {
          api: {
            en: `The file holds ${i.n} equal outlines. They are counted as ${p.per} pieces of one part per product${x[0]}. If the drawing only repeats the part, state body: ${p.body || 1}.`,
            zh: `文件里有 ${i.n} 个一样的轮廓，按每套 ${p.per} 件同一种零件算${x[1]}。如果图上只是重复画，请填 body: ${p.body || 1}。`,
          },
        },
      );
    }
    const box =
      i.code === 'box-on-cut'
        ? {
            how:
              i.as === 'part'
                ? ['It is priced as a second plate', '这里把它当成另一块板，也算了钱']
                : ['It is read as an opening', '这里按开口算'],
            n: i.total ? [`, or state bends: ${i.total}`, `，或者填 bends: ${i.total}`] : ['', ''],
          }
        : null;
    if (i.code === 'box-on-cut')
      add(
        'warn',
        'box-on-cut',
        `A rectangle of ${mm(i.w)} × ${mm(i.h)} on the layer ${i.layer} runs along the outline. ${box.how[0]}. If its sides are bend lines, read the layer as bend lines${i.alone ? '' : ', after moving the rectangle to a layer of its own'}.`,
        `图层 ${i.layer} 上有一个 ${mm(i.w)} × ${mm(i.h)} 的方框和外轮廓平行，${box.how[1]}。如果它的边是折弯线，请${i.alone ? '' : '先把方框放到单独的图层，再'}把这个图层改成折弯线。`,
        {
          api: {
            en: `A rectangle of ${mm(i.w)} × ${mm(i.h)} on the layer ${i.layer} runs along the outline. ${box.how[0]}. If its sides are bend lines, ${i.alone ? `state dxf_layers: {"${i.layer}": "bend"}` : 'move it to a layer of its own and state that layer as bend'}${box.n[0]}.`,
            zh: `图层 ${i.layer} 上有一个 ${mm(i.w)} × ${mm(i.h)} 的方框和外轮廓平行，${box.how[1]}。如果它的边是折弯线，请${i.alone ? `填 dxf_layers: {"${i.layer}": "bend"}` : '把它放到单独的图层并写明是 bend'}${box.n[1]}。`,
          },
        },
      );
    if (i.code === 'box-as-bends') {
      const s1 = i.n === 1 ? '' : 's',
        t = [
          `The rectangle of ${mm(i.w)} × ${mm(i.h)} on the layer ${i.layer} is read as ${i.n} bend line${s1}, because it fits the stated number of bends. It is not cut. If it is an opening, `,
          `图层 ${i.layer} 上 ${mm(i.w)} × ${mm(i.h)} 的方框和填的折弯数对得上，这里当成 ${i.n} 道折弯线，没有切。如果是窗口，`,
        ];
      add('warn', 'box-as-bends', `${t[0]}move it to a layer named WINDOW.`, `${t[1]}请把它放到名为 WINDOW 的图层。`, {
        api: { en: `${t[0]}state dxf_layers: {"${i.layer}": "cut"}.`, zh: `${t[1]}请填 dxf_layers: {"${i.layer}": "cut"}。` },
      });
    }
    if (i.code === 'bend-frame')
      add(
        'warn',
        'bend-frame',
        `A closed box on the bend layer ${i.layer} runs along the outline. ${i.n === 1 ? 'One side is read as a bend line' : `Its ${i.n} ${i.n > 3 ? 'sides' : 'sides within the part'} are read as bend lines`}. If it is an opening, read the layer as cut lines.`,
        `折弯图层 ${i.layer} 上有一个和外轮廓平行的方框，这里把它的 ${i.n} 条边按折弯线算。如果它是开口，请把这个图层改成切割线。`,
        {
          api: {
            en: `A closed box on the bend layer ${i.layer} runs along the outline. ${i.n === 1 ? 'One side is read as a bend line' : `Its ${i.n} ${i.n > 3 ? 'sides' : 'sides within the part'} are read as bend lines`}. If it is an opening, state dxf_layers: {"${i.layer}": "cut"}.`,
            zh: `折弯图层 ${i.layer} 上有一个和外轮廓平行的方框，这里把它的 ${i.n} 条边按折弯线算。如果它是开口，请填 dxf_layers: {"${i.layer}": "cut"}。`,
          },
        },
      );
    if (i.code === 'ignored-shapes')
      for (const o of i.layers.filter((x) => x.slit)) {
        const k = Math.ceil(o.gap * 100) / 100,
          many = o.n > 1,
          t = [
            `${many ? `${o.n} shapes` : 'A shape'} inside the part on the layer ${o.layer} ${many ? 'are' : 'is'} open by ${mm(o.gap)} and not counted, because of the layer name. If ${many ? 'they are openings' : 'it is an opening'}, `,
            `图层 ${o.layer} 按名字忽略了，零件里面有 ${o.n} 个缺口 ${mm(o.gap)} 的图形，没有计入。如果是开口，请`,
          ];
        add(
          'warn',
          'open-outline-ignored',
          `${t[0]}read the layer as cut lines and close the gap${o.closes ? '' : ' in the file'}.`,
          `${t[1]}把这个图层改成切割线，并${o.closes ? '' : '在文件里'}补上缺口。`,
          {
            api: {
              en: `${t[0]}state dxf_layers: {"${o.layer}": "cut"}${o.closes ? ` and close_gaps_mm: ${k}` : ', and close the gap in the file'}.`,
              zh: `${t[1]}填 dxf_layers: {"${o.layer}": "cut"}${o.closes ? `，close_gaps_mm: ${k}` : '，并在文件里补上缺口'}。`,
            },
          },
        );
      }
    if (i.code === 'ignored-shapes')
      for (const o of i.layers.filter((x) => x.gap && !x.slit))
        add(
          'warn',
          'open-outline-ignored',
          `An outline on the layer ${o.layer} is open by ${mm(o.gap)} and not counted, because of the layer name. It is bigger than the part that is priced. If it is the outline, read the layer as cut lines${o.closes ? ' and close the gap' : ', and close the gap in the file'}.`,
          `图层 ${o.layer} 按名字忽略了，里面有一个外轮廓，缺口 ${mm(o.gap)}，没有计入。它比现在计价的零件还大。如果它才是外轮廓，请把这个图层改成切割线${o.closes ? '，并补上缺口' : '，并在文件里补上缺口'}。`,
          {
            api: {
              en: `An outline on the layer ${o.layer} is open by ${mm(o.gap)} and not counted, because of the layer name. It is bigger than the part that is priced, which may only be a hole in it. If it is the outline, state dxf_layers: {"${o.layer}": "cut"}${o.closes ? ` and close_gaps_mm: ${Math.ceil(o.gap * 100) / 100}` : ', and close the gap in the file'}.`,
              zh: `图层 ${o.layer} 按名字忽略了，里面有一个外轮廓，缺口 ${mm(o.gap)}，没有计入。它比现在计价的零件还大，现在计价的可能只是它里面的孔。如果它才是外轮廓，请填 dxf_layers: {"${o.layer}": "cut"}${o.closes ? `，close_gaps_mm: ${Math.ceil(o.gap * 100) / 100}` : '，并在文件里补上缺口'}。`,
            },
          },
        );
    if (i.code === 'mirror')
      add(
        'warn',
        'mirrored-part',
        `This is the mirror image of body ${i.of}: a left and a right hand. They are two parts, each with its own setup.`,
        `它和第 ${i.of} 个零件互为镜像，一左一右。这是两种零件，各算各的开机费。`,
      );
    if (i.code === 'hands')
      add(
        'warn',
        'left-or-right',
        `The file holds ${p.per} of this part with equal numbers. They are counted as one part. If one is the mirror image of the other, they are two parts and cost more.`,
        `文件里有 ${p.per} 个尺寸和体积都一样的零件，这里当成同一种。如果是一左一右的镜像，就是两种零件，会更贵。`,
      );
    if (i.code === 'duplicates')
      add(
        'note',
        'duplicates',
        `${i.n === 1 ? '1 line is drawn twice. It is' : i.n + ' lines are drawn twice. They are'} counted once.`,
        `有 ${i.n} 条线画了两遍，只算一次。`,
      );
    const sum = i.across ? total(i, (s?.bends.length || 0) + i.across, i.across) : null;
    if (i.code === 'open-lines' && i.across) {
      if (!bendsTold(p))
        add(
          'warn',
          'lines-across',
          `${i.across === 1 ? '1 line runs' : i.across + ' lines run'} from edge to edge and ${i.across === 1 ? 'is' : 'are'} not counted. If ${i.across === 1 ? 'it is a bend line' : 'they are bend lines'}, set the number of bends in step 2${sum.page.en}: the price goes up. ${centre.en}`,
          `有 ${i.across} 条线从一边直通另一边，没有计入。如果是折弯线，请在第 2 步填折弯数${sum.page.zh}，价格会更高。${centre.zh}`,
          {
            n: i.across,
            api: {
              en: `${i.across === 1 ? '1 line runs' : i.across + ' lines run'} from edge to edge on a cut layer and ${i.across === 1 ? 'is' : 'are'} not counted. If ${i.across === 1 ? 'it is a bend line' : 'they are bend lines'}, place ${i.across === 1 ? 'it' : 'them'} on a layer named BEND${sum.en.replace(', or bends', ', or state bends')}. ${centre.en}`,
              zh: `切割图层上有 ${i.across} 条线从一边直通另一边，没有计入。如果是折弯线，请把它们放到名为 BEND 的图层${sum.zh.replace('，或 bends', '，或者填 bends')}。${centre.zh}`,
            },
          },
        );
    } else if (i.code === 'open-lines')
      add(
        'warn',
        'open-lines',
        `${i.n === 1 ? '1 open line' : i.n + ' open lines'}, ${mm(i.mm)} in total, not counted.`,
        `有 ${i.n} 条不闭合的线（共 ${mm(i.mm)}）没有计入。`,
      );
  }
  if (p.src?.guessed) {
    const inch = p.src.scale === INCH;
    add(
      'warn',
      'unit-guessed',
      `The file states no unit. ${inch ? 'Inches' : 'Millimeters'} are assumed from the size.`,
      `文件没有写单位，按大小猜是${inch ? '英寸' : '毫米'}。`,
      { fix: 'unit', to: inch ? 'mm' : 'in' },
    );
  }
  if (!p.ok) return out;
  for (const x of limits(p, p.seller || 'factory')) out.push(x);
  const fold = p.folded && p.process === 'sheet' && s && g.kind === 'flat' && (p.bends ?? s.bends.length) ? foldedFault(p) : null;
  if (fold) add(fold.level, fold.level === 'stop' ? 'folded-size' : 'folded-size-unlikely', fold.en, fold.zh, { max: fold.max });
  const big = Math.max(...(g.size || [0]));
  if (big && big < 3)
    add(
      'warn',
      'very-small',
      `The longest side is ${trim(big, 2)} mm. Check the export unit.`,
      `最长边只有 ${trim(big, 2)} mm，请检查导出单位。`,
    );
  if (big > 2400)
    add(
      'warn',
      'very-large',
      `The longest side is ${trim(big / 1000, 2)} m. Check the export unit.`,
      `最长边有 ${trim(big / 1000, 2)} m，请检查导出单位。`,
    );
  if (g.failed)
    add(
      'warn',
      'bodies-unread',
      `${g.failed.n} of the bodies in the file could not be read and ${g.failed.n === 1 ? 'is' : 'are'} missing here. Reason: ${g.failed.why}.`,
      `文件里有 ${g.failed.n} 个零件读不出来，这里没有算。原因：${g.failed.why}。`,
    );
  if (g.unread)
    add(
      'warn',
      'faces-unread',
      `${g.unread} of ${g.faces} faces could not be read and count as free surfaces. Volume and size are right, the machining time is less certain.`,
      `${g.faces} 个面里有 ${g.unread} 个认不出，按自由曲面算。体积和外形不受影响，加工时间会不准。`,
    );
  if (g.tube)
    add(
      'warn',
      'tube',
      'This is a closed tube. Factories cut it from stock tube, which is not priced here. Ask for a manual quote.',
      '这是封闭管材，工厂会用现成管料切，这里算不准，请让工厂人工报价。',
    );
  if (p.process === 'sheet' && s && g.kind === 'flat' && partBox(p).how === 'assumed')
    add(
      'warn',
      'folded-assumed',
      `The size after bending is assumed: ${partBox(p)
        .size.map((v) => trim(v, 0))
        .join(' × ')} mm. It sets the freight. Correct it in step 2.`,
      `折弯后的外形是默认值：${partBox(p)
        .size.map((v) => trim(v, 0))
        .join(' × ')} mm，它决定运费。请在第 2 步改。`,
      {
        api: {
          en: `${p.src?.type === 'dxf' ? '' : `${s.blank.map((v) => trim(v, 1)).join(' × ')} mm is taken as the flat size before bending. `}The size after bending is assumed: ${partBox(
            p,
          )
            .size.map((v) => trim(v, 0))
            .join(' × ')} mm. It sets the freight. State folded_size_mm.`,
          zh: `${p.src?.type === 'dxf' ? '' : `${s.blank.map((v) => trim(v, 1)).join(' × ')} mm 当作折弯前的展开尺寸。`}折弯后的外形没有给，按 ${partBox(
            p,
          )
            .size.map((v) => trim(v, 0))
            .join(' × ')} mm 估，它决定运费。请量一下，再算一次。`,
        },
      },
    );
  if (p.process === 'sheet' || p.process === 'laser') {
    if (!s)
      add(
        'stop',
        'no-unfold',
        'This solid does not unfold into one sheet of even thickness. Choose another process.',
        '这个实体展不开成一张等厚的板，请换一种工艺。',
      );
    else {
      const near = Math.max(6, 4.5 * (p.t || 0)),
        twins = p.src?.type === 'typed' ? 0 : g.kind === 'flat' ? pairsWithin(s.bends, near) : s.bendPairs;
      if (twins && p.bends == null)
        add(
          'warn',
          'bend-pairs',
          `${twins === 1 ? 'Two bend lines lie' : twins + ' pairs of bend lines lie'} less than ${mm(near)} apart. They may be the two edges of one bend. Check the number of bends: ${s.bends.length}.`,
          `有 ${twins} 对折弯线相距不到 ${mm(near)}，可能是同一道折弯的两条边线。请核对折弯数：现在算 ${s.bends.length} 道。`,
        );
      if (s.sharp)
        add(
          'note',
          'sharp-bends',
          'The bends are drawn without a radius. An inside radius equal to the thickness is assumed.',
          '折弯处没画圆角，按内圆角等于板厚计算。',
        );
      const R = p.src?.type === 'step' && s.relief,
        cut = R ? R.steps + R.edges : 0,
        milled = {
          en: ' If the part is cut from a block, state process cnc_milling.',
          zh: '如果是整块料铣出来的，请写 process: cnc_milling。',
        };
      // The page names its own fields, the function names those of the request.
      const tell = (code, en, zh) =>
        add(
          'warn',
          code,
          en
            .replace('state process cnc_milling', 'choose CNC milling in step 2')
            .replace('For pressed studs state pressed_hardware', 'Enter pressed studs as pressed hardware in step 2'),
          zh.replace('请写 process: cnc_milling', '请在第 2 步把工艺改成 CNC 铣').replace('请填 pressed_hardware', '请在第 2 步填压铆件'),
          { api: { en, zh } },
        );
      if (R?.raised)
        tell(
          'raised-features',
          `${R.raised === 1 ? 'One feature stands' : R.raised + ' features stand'} out of the sheet by up to ${mm(R.high)}: flanged holes, embosses, pins, studs or ribs. The price holds only the flat sheet, its cut and its bends, not these. Ask the factory for the forming tool.${R.studs ? ' For pressed studs state pressed_hardware.' : ''}${milled.en}`,
          `板上有 ${R.raised} 处高出板面，最高 ${mm(R.high)}：翻边孔、压花、凸点、螺柱或筋。价格只算了平板的切割和折弯，没有算它们。请问工厂冲压要加多少。${R.studs ? '压铆的螺柱请填 pressed_hardware。' : ''}${milled.zh}`,
        );
      if (R?.extra)
        tell(
          'raised-features',
          `The solid holds ${trim(R.extra * 100, 0)}% more metal than the flat sheet: gussets, ribs or welded pieces. The price holds only the flat sheet, its cut and its bends, not these.${milled.en}`,
          `实体的金属比平板多 ${trim(R.extra * 100, 0)}%：加强筋、角撑或焊上去的件。价格只算了平板的切割和折弯，没有算它们。${milled.zh}`,
        );
      if (cut)
        tell(
          'steps-not-priced',
          `${cut === 1 ? 'One counterbore, shallow pocket or chamfer is' : cut + ' counterbores, shallow pockets or chamfers are'} cut into the sheet. ${cut === 1 ? 'It is' : 'They are'} not in the price: a sheet part is only cut and bent. ${cut === 1 ? 'It needs' : 'They need'} milling as a second step.${p.geo.notSheet || R.steps > 3 ? milled.en : ''}`,
          `板面上有 ${cut} 处台阶：沉孔、浅槽或倒角。它们没有算进去，因为钣金只算切割和折弯，这些要另外铣一道。${p.geo.notSheet || R.steps > 3 ? milled.zh : ''}`,
        );
      if (p.process === 'laser') {
        return out;
      }
      if (s.minHole && s.minHole < Math.max(1, p.t * 0.5))
        add(
          'warn',
          'hole-too-small',
          `The smallest hole is ${mm(s.minHole)}. The published minimum is half the thickness and at least 1 mm.`,
          `最小孔 ${mm(s.minHole)}，公开的下限是板厚一半且不小于 1 mm。`,
          { ref: 'jlcp' },
        );
      else if (s.minHole && s.minHole < p.t)
        add(
          'note',
          'hole-small',
          `The smallest hole, ${mm(s.minHole)}, is smaller than the thickness. Some factories drill it at extra cost.`,
          `最小孔 ${mm(s.minHole)} 小于板厚，有的工厂要另外钻孔加钱。`,
          { ref: 'jlc' },
        );
      if (s.bends.length && s.holeToBend != null && s.holeToBend < 2 * p.t + (s.minRi ?? p.t))
        add(
          'warn',
          'hole-near-bend',
          `A hole is ${mm(Math.max(0, s.holeToBend))} from a bend line. It can deform. Keep twice the thickness plus the bend radius.`,
          `有孔离折弯线只有 ${mm(Math.max(0, s.holeToBend))}，可能变形。建议留两倍板厚加折弯半径。`,
          { ref: 'jlc' },
        );
      if (s.bends.length && s.flange != null && s.flange < 3 * p.t)
        add(
          'warn',
          'short-flange',
          `A flange is ${mm(s.flange)} wide, below three times the thickness. It may not reach the die.`,
          `有一边只有 ${mm(s.flange)}，不到板厚三倍，可能压不到模具。`,
          { ref: 'jlc', making: true },
        );
      if (p.t > 6)
        add(
          'warn',
          'thick-sheet',
          `The thickest sheet with a published price is 3.17 mm. The price for ${mm(p.t)} is extended from thinner sheet and less certain than the range shows.`,
          `有公开价的板最厚只有 3.17 mm。${mm(p.t)} 的价是从薄板推算的，比区间显示的更没把握。`,
        );
    }
  } else if (g.solid) {
    if (g.freeform)
      add(
        'note',
        'freeform',
        `${g.freeform} freeform surfaces. Machining time is less certain.`,
        `有 ${g.freeform} 个自由曲面，加工时间更难估。`,
      );
    if (p.process === 'mill' && g.solid.minCorner && g.solid.minCorner < 1.5)
      add(
        'warn',
        'tight-corner',
        `An inside corner has a radius of ${mm(g.solid.minCorner)}. It needs a small, slow tool.`,
        `有内角半径只有 ${mm(g.solid.minCorner)}，要用小刀慢走。`,
      );
    if (p.process === 'mill' && g.solid.cornerDepth > 8)
      add(
        'warn',
        'deep-pocket',
        'A pocket is more than 4 times deeper than its corner tool is wide. Larger radii cost less.',
        '有凹槽深度超过刀径 4 倍，圆角放大会便宜。',
      );
  }
  return out;
}
export { ReadError };
