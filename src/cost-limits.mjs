// What can be made at all, and what is hard. Every limit names the page it comes from. A limit without a page says that it is a guess.
import { trim } from './text.mjs';
const P = {
  pcb: ['PCBWay', 'https://www.pcbway.com/rapid-prototyping/Sheet-metal/bending.html'],
  scs: ['SendCutSend', 'https://sendcutsend.com/guidelines/bending/'],
  jlc: ['JLCCNC', 'https://jlccnc.com/help/article/materials-supported-in-sheet-metal-fabrication'],
  proto: ['Protolabs', 'https://www.protolabs.com/resources/design-tips/improving-part-design-with-uniform-wall-thickness/'],
  hubs: ['Hubs', 'https://www.hubs.com/knowledge-base/how-design-parts-cnc-machining/'],
  jlc3: ['JLC3DP', 'https://jlc3dp.com/help/article/3D-Printing-Design-Guideline'],
  mat: ['Materialise', 'https://www.materialise.com/en/industrial/3d-printing-technologies/vacuum-casting'],
};
// Largest part and thinnest wall of each printing material at JLC3DP, in mm. The page gives a wall that grows with the part: this is its smallest value.
export const PRINTERS = {
  MJF: [370, 276, 360, 1],
  SLS: [350, 350, 400, 1],
  SLA: [780, 780, 530, 0.5],
  ABSP: [580, 480, 480, 1.6],
  ASA: [580, 480, 480, 1.6],
  PLA: [250, 250, 300, 1.6],
  TPU: [250, 250, 300, 1.6],
  SLM: [390, 290, 390, 1.5],
  TC4P: [390, 290, 390, 1.5],
};
// Thinnest recommended wall for injection molding at Protolabs, converted from inches, read on 2026-12-25. Other plastics: the lowest value of these.
export const MOLD_WALL = { ABS: 1.14, PC: 1.02, PP: 0.64, PA: 0.76 };
export const BLOCK = [10, 8000]; // cm³ around the part: the published casting and molding prices cover 125 to 750, and the growth between is a guess
export const LONGEST = { mill: 288, turn: 43 }; // mm, the longest milled and turned part with a published price
export const SOLID = { mill: 443, turn: 25 }; // cm³ around the largest part with a published price. Above 10 times it warns, above 100 times it gives no price: both steps are our own
// A solid read from a file that is hardly cut from a block: little of the block is left, thin walls, a deep housing with walls up to about 3 mm, or mostly free surfaces. The numbers are guesses, checked on our own files.
export const hollow = (g) => {
  const h = g?.shape;
  return (
    !!h &&
    !g.tube &&
    (g.round
      ? h.left < 0.1 || h.curved > 0.25
      : h.left < 0.1 ||
        (h.left < 0.2 && h.wall < 2) ||
        (h.left < 0.3 && h.wall < 3.2 && Math.min(...g.size) > 9 * h.wall) ||
        h.curved > 0.25)
  );
};
// A thin plate with something standing on it. It may be machined, or sheet metal with pressed or welded features. 3.2 mm is the thickest sheet with a published price.
export const maybeSheet = (p) => {
  const s = p.geo?.notSheet?.sheet,
    r = s?.relief;
  return !!(r?.raised || r?.extra) && s.t <= 3.2 && (p.process !== 'turn' || r.pressed === r.raised);
};
// A free surface saved as small planes, as after a conversion from a printing file. A cut part has at most a few slanted planes. 12 directions are our own limit: none of about 900 other files of ours has more than 0.
export const faceted = (g) => (g?.shape?.facets ?? 0) >= 12;
// Thick sheet drawn with sharp corners: it can as well be milled from a block. 3.2 mm is the thickest sheet with a published price.
// So can a thinner U or Z when its stated material is 6061: that alloy is the usual one for milling, and it cracks in a bend.
export const maybeBlock = (p) => {
  const s = p.geo?.sheet;
  return (
    p.src?.type === 'step' &&
    p.process === 'sheet' &&
    !!s?.sharp &&
    s.bends.length > 0 &&
    (s.t > 3.2 || (s.bends.length > 1 && p.material === 'A6061' && !p.asks.material))
  );
};
// The same with two bends or more, a U or a Z: it is priced as milled, and may as well be bent.
export const maybeBent = (p) => {
  const s = p.geo?.sheet;
  return p.src?.type === 'step' && p.process === 'mill' && !!s?.sharp && s.bends.length > 1 && s.t > 3.2 && s.t <= 6.05;
};
const down = (a) => [...a].sort((x, y) => y - x),
  mm = (v) => trim(v, 2) + ' mm';
// The bends come from a layer whose name speaks of bends and of openings: the reason for no price names the layer, and how to read it as cut lines.
const readLines = (o, p) => {
  const l = (p.issues || []).filter((i) => i.code === 'lines-as-bends');
  if (!l.length) return;
  const one = l.length === 1 && l[0].n === 1,
    n = l.reduce((s, i) => s + i.n, 0),
    names = l.map((i) => i.layer).join(', '),
    t = o.text,
    en = ` The bends are ${one ? '1 line' : n + ' lines'} from edge to edge on the layer ${names}, whose name speaks of bends and of openings. If ${one ? 'it is' : 'they are'} cut, `,
    zh = `这里的折弯是图层 ${names} 上从一边直通另一边的 ${n} 条线，这个名字里既有折弯又有开口的字。如果是切割线，`,
    set = l.map((i) => `"${i.layer}": "cut"`).join(', ');
  o.api = { en: `${t.en}${en}state dxf_layers: {${set}}.`, zh: `${t.zh}${zh}请填 dxf_layers: {${set}}。` };
  o.text = { en: `${t.en}${en}read the layer as cut lines.`, zh: `${t.zh}${zh}请把这个图层改成切割线。` };
};
export function limits(p, seller) {
  const out = [],
    g = p.geo || {},
    s = g.sheet,
    t = p.t,
    size = down(g.kind === 'flat' ? [s.blank[0], s.blank[1], t || 0] : g.size || [0, 0, 0]),
    thin = size[2],
    typed = p.src?.type === 'typed';
  const add = (level, code, field, en, zh, page) =>
    out.push({
      level,
      code,
      field,
      text: { en: en + (page ? ` (${P[page][0]})` : ' (a guess)'), zh: zh + (page ? `（${P[page][0]}）` : '（猜测）') },
      url: page ? P[page][1] : null,
      making: true,
    });
  if (SOLID[p.process] && size[2]) {
    const cc = (size[0] * size[1] * size[2]) / 1000,
      top = SOLID[p.process],
      v = trim(cc, 0),
      kind = p.process === 'mill' ? ['milled', '铣削'] : ['turned', '车削'];
    if (cc > 100 * top)
      add(
        'unpriced',
        'no-price-for-size',
        'length_mm',
        `No price: the block around this part is ${v} cm³, and the largest ${kind[0]} part with a published price is ${top} cm³. Ask one factory for a quotation.`,
        `不报价：这个零件的外形体积是 ${v} cm³，有公开价的${kind[1]}件最大只有 ${top} cm³。请直接问一家工厂。`,
      );
    else if (cc > 10 * top)
      add(
        'warn',
        'size-beyond-prices',
        'length_mm',
        `The block around this part is ${v} cm³, and the largest ${kind[0]} part with a published price is ${top} cm³. The price is less certain than the range shows.`,
        `这个零件的外形体积是 ${v} cm³，有公开价的${kind[1]}件最大只有 ${top} cm³。这个价比区间显示的更没把握。`,
      );
  }
  if (
    LONGEST[p.process] &&
    size[0] > 2 * LONGEST[p.process] &&
    (!out.length || (size[0] > 2000 && out[0].level !== 'unpriced')) &&
    (p.process === 'mill' || size[0] > 400)
  )
    add(
      'warn',
      'long-to-machine',
      'length_mm',
      `The part is ${trim(size[0], 0)} mm long, and the longest ${p.process === 'mill' ? 'milled' : 'turned'} part with a published price is ${LONGEST[p.process]} mm. ${size[0] > 2000 ? 'Few shops have a machine for this length. Ask first.' : 'It needs a large machine. The price is less certain than the range shows.'}`,
      `这个零件长 ${trim(size[0], 0)} mm，有公开价的${p.process === 'mill' ? '铣削' : '车削'}件最长只有 ${LONGEST[p.process]} mm。${size[0] > 2000 ? '能做这么长的厂很少，请先问能不能做。' : '要用大机床，这个价比区间显示的更没把握。'}`,
    );
  if (p.process === 'sheet' && s) {
    const n = p.bends ?? s.bends.length,
      [w, h] = s.blank;
    if (n && t > 10)
      (add(
        'stop',
        'bend-too-thick',
        'thickness_mm',
        `${mm(t)} is too thick to bend. The published limit is 10 mm. Use machined or welded parts.`,
        `${mm(t)} 太厚，折不了弯，公开的上限是 10 mm。请改用机加工或焊接。`,
        'pcb',
      ),
        readLines(out.at(-1), p));
    else if (n && t > 6.35)
      add(
        'warn',
        'thick-bend',
        'thickness_mm',
        `Bends in ${mm(t)}: many shops stop at 6.35 mm. Ask before you plan with it.`,
        `${mm(t)} 折弯：很多厂只折到 6.35 mm，请先问。`,
        'scs',
      );
    if (n && (typed || p.bends != null) && (w + h) / (n + 2) < 2.5 * t)
      add(
        'stop',
        'bends-do-not-fit',
        'bends',
        `${n} bends do not fit on ${trim(w, 1)} × ${trim(h, 1)} mm: each side needs at least 2.5 times the thickness, ${mm(2.5 * t)}.`,
        `${trim(w, 1)} × ${trim(h, 1)} mm 上放不下 ${n} 道折弯：每一边至少要板厚的 2.5 倍，也就是 ${mm(2.5 * t)}。`,
        'pcb',
      );
    if (n && ['A6061', 'A7075'].includes(p.material))
      add(
        'warn',
        'alloy-cracks',
        'material',
        `${p.material === 'A6061' ? '6061-T6' : '7075-T6'} tends to crack in a bend. 5052 is the usual choice.`,
        `${p.material === 'A6061' ? '6061-T6' : '7075-T6'} 折弯容易开裂，通常用 5052。`,
        p.material === 'A6061' ? 'scs' : null,
      );
    if (size[0] > 3000 || size[1] > 1500)
      add(
        'warn',
        'over-sheet-size',
        'length_mm',
        `The flat size is above 3000 × 1500 mm, the largest published sheet.`,
        '展开尺寸超过 3000 × 1500 mm，这是公开写明的最大板。',
        'pcb',
      );
    else if (seller === 'online_platform' && size[0] > 800)
      add(
        'warn',
        'over-platform-size',
        'length_mm',
        'JLCCNC makes sheet parts up to 800 mm. Longer ones need another platform or a factory.',
        'JLCCNC 的钣金最长 800 mm，更长的要找别的平台或工厂。',
        'jlc',
      );
    if (seller === 'online_platform' && (t < 0.5 || t > 6))
      add(
        'warn',
        'thickness-not-listed',
        'thickness_mm',
        `JLCCNC lists sheet from 0.5 to 6 mm, not ${mm(t)}.`,
        `JLCCNC 的板厚是 0.5 到 6 mm，没有 ${mm(t)}。`,
        'jlc',
      );
  } else if (p.process === 'laser') {
    if (t > 20)
      add(
        'warn',
        'thick-plastic-price',
        'thickness_mm',
        'The board prices end at 20 mm. Above that the price grows with the weight.',
        '板价只到 20 mm，更厚的按重量推算。',
      );
  } else if (p.process === 'mill') {
    const plastic = ['POM', 'ABS', 'PC', 'PMMA'].includes(p.material),
      [low, good] = plastic ? [1, 1.5] : [0.5, 0.8],
      left = g.volume / (size[0] * size[1] * size[2]),
      wall = g.volume / (size[0] * size[1] + 2 * (size[0] + size[1]) * size[2]);
    if (thin && thin < low)
      add(
        'stop',
        'too-thin-to-mill',
        'height_mm',
        `A part ${mm(thin)} thick cannot be milled. The published limit is ${mm(low)}. Use sheet metal or etching.`,
        `${mm(thin)} 厚的零件铣不出来，公开的下限是 ${mm(low)}。请改用钣金或蚀刻。`,
        'hubs',
      );
    else if (thin && thin < good)
      add(
        'warn',
        'thin-to-mill',
        'height_mm',
        `${mm(thin)} is thin for milling. ${mm(good)} or more is recommended.`,
        `${mm(thin)} 对铣削来说太薄，建议 ${mm(good)} 以上。`,
        'hubs',
      );
    if (typed && left < 0.1 && thin > 20) {
      const no = wall < low;
      add(
        no ? 'stop' : 'warn',
        no ? 'walls-too-thin' : 'little-material',
        'volume_percent',
        `${trim(left * 100, 1)}% of the block remains. As an open box its walls would be about ${mm(wall)}${no ? `, and the published limit is ${mm(low)}` : ''}. Deep pockets cost far more than this price shows.`,
        `只剩毛坯的 ${trim(left * 100, 1)}%。按开口盒子算，壁厚只有 ${mm(wall)} 左右${no ? `，公开的下限是 ${mm(low)}` : ''}。深腔的实际价会高很多。`,
        'hubs',
      );
    } else if (!typed && hollow(g) && g.shape.curved <= 0.25)
      add(
        'warn',
        'little-material',
        'process',
        `Only ${trim(left * 100, 0)}% of the block remains, with walls of about ${mm(+g.shape.wall.toFixed(1))}. Cut from a block, deep pockets and thin walls cost far more than this price shows.`,
        `只剩毛坯的 ${trim(left * 100, 0)}%，壁厚平均 ${mm(+g.shape.wall.toFixed(1))} 左右。用整块料铣，深腔和薄壁的实际价会比这个高很多。`,
      );
  } else if (p.process === 'turn') {
    const d = g.round?.d ?? size[1],
      l = g.round?.l ?? size[0],
      k = l / d;
    if (k > 100)
      add(
        'stop',
        'too-slender',
        'length_mm',
        `The length is ${trim(k, 0)} times the diameter. A lathe cannot hold it. Buy ground rod instead.`,
        `长度是直径的 ${trim(k, 0)} 倍，车床夹不住。请直接买光圆棒。`,
      );
    else if (k > 10)
      add(
        'warn',
        'slender',
        'length_mm',
        `The length is ${trim(k, 0)} times the diameter. It bends while it is turned: expect a higher price.`,
        `长度是直径的 ${trim(k, 0)} 倍，车的时候会弯，实际价会更高。`,
      );
  } else if (p.process === 'print') {
    const M = PRINTERS[p.material],
      box = down((M || PRINTERS.ABSP).slice(0, 3));
    if (size.some((v, i) => v > box[i]))
      add(
        'stop',
        'over-printer-size',
        'length_mm',
        `${size.map((v) => trim(v, 0)).join(' × ')} mm does not fit the printer, ${box.join(' × ')} mm. Split the part or choose another process.`,
        `${size.map((v) => trim(v, 0)).join(' × ')} mm 放不进打印机，最大 ${box.join(' × ')} mm。请拆开或换工艺。`,
        M ? 'jlc3' : null,
      );
    if (M && thin && thin < M[3])
      add(
        'stop',
        'too-thin-to-print',
        'height_mm',
        `${mm(thin)} is thinner than the smallest wall that is accepted, ${mm(M[3])}.`,
        `${mm(thin)} 比能接的最小壁厚 ${mm(M[3])} 还薄。`,
        'jlc3',
      );
  } else if (p.process === 'vcast' || p.process === 'mold') {
    const wall0 = MOLD_WALL[p.material] ?? Math.min(...Object.values(MOLD_WALL));
    if (p.process === 'mold' && thin && thin < wall0)
      add(
        'warn',
        'thin-to-mold',
        'height_mm',
        `${mm(thin)} is thinner than the smallest recommended wall for injection molding, ${mm(wall0)}${MOLD_WALL[p.material] ? '' : ' for the thinnest listed plastic'}. The price may not hold.`,
        `${mm(thin)} 比注塑建议的最小壁厚 ${mm(wall0)} 还薄${MOLD_WALL[p.material] ? '' : '（按列出的最薄的塑料）'}，这个价可能不成立。`,
        'proto',
      );
    const cc = (size[0] * size[1] * size[2]) / 1000;
    if (p.process === 'vcast' && (size[0] > 1900 || size[1] > 900 || size[2] > 750))
      add(
        'stop',
        'over-casting-size',
        'length_mm',
        'Vacuum casting is published up to 1900 × 900 × 750 mm.',
        '公开写明的真空复模最大是 1900 × 900 × 750 mm。',
        'mat',
      );
    else if (p.process === 'vcast' && thin && thin < 0.75)
      add(
        'stop',
        'too-thin-to-cast',
        'height_mm',
        `${mm(thin)} is thinner than the smallest wall for vacuum casting, 0.75 mm.`,
        `${mm(thin)} 比真空复模的最小壁厚 0.75 mm 还薄。`,
        'mat',
      );
    else if (cc < BLOCK[0] || cc > BLOCK[1])
      add(
        'unpriced',
        'no-price-for-size',
        'length_mm',
        `No price: the block around this part is ${trim(cc, cc < 10 ? 1 : 0)} cm³. The published prices are for 125 to 750 cm³, and this method carries them to ${BLOCK[0]} to ${BLOCK[1]} cm³ at most. Ask one supplier for a quotation${cc < BLOCK[0] ? ', or price the part as printing_3d' : ''}.`,
        `不报价：这个零件的外形体积是 ${trim(cc, cc < 10 ? 1 : 0)} cm³。公开价只有 125 到 750 cm³ 的，这个算法最多推到 ${BLOCK[0]} 到 ${BLOCK[1]} cm³。请直接问一家供应商${cc < BLOCK[0] ? '，或者按 3D 打印（printing_3d）算' : ''}。`,
      );
  }
  return out;
}
