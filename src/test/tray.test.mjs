// Issue #26: a closed chain of bends must not make another layer of nesting in the cuts.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { runFull } from '../api.mjs';
import { nodeEnv } from '../env-node.mjs';
import { parseDXF, partsFromDXF } from '../geo-flat.mjs';

const dir = path.resolve(import.meta.dirname, '../../known-faults/26-holes-and-windows-of-a-tray-become-parts'),
  read = (name) => fs.readFileSync(path.join(dir, name), 'utf8'),
  draw = (text, bends) => partsFromDXF(parseDXF(text), { scale: 1, bends }),
  near = (a, b) => assert(Math.abs(a - b) < 0.001, a + ' vs ' + b);

for (const [name, holes, factory, platform] of [
  ['holes-all-on-one-layer', 4, 3.73, 2.16],
  ['holes-bends-on-their-own-layer', 4, 3.73, 2.16],
  ['window-bends-on-the-outline-layer', 0, 3.99, 2.32],
  ['window-bends-on-their-own-layer', 0, 3.99, 2.32],
]) {
  const request = JSON.parse(read(name + '.request.json')),
    { file, bends } = request.parts[0],
    { parts } = draw(read(file), bends);
  assert.equal(parts.length, 1, name);
  const [p] = parts;
  assert.equal(p.bends.length, 4);
  assert.equal(p.holes, holes);
  assert.equal(p.inners.length, holes || 1);
  near(p.area, holes ? 12476 - 25 * Math.PI : 7100);
  near(p.cut, holes ? 480 + 20 * Math.PI : 800);
  near(p.holeToBend, holes ? 11.5 : 5);
  const r = await runFull('estimate_cost', request, nodeEnv(dir)),
    codes = r.warnings.map((w) => w.code);
  assert.equal(r.answer.factory.factory_per_product, factory);
  assert.equal(r.answer.online_platform.factory_per_product, platform);
  assert(!codes.includes('SEVERAL_BODIES'));
  assert(!codes.includes('BOX_ON_CUT'));
  assert.equal(codes.includes('CORNER_LINES'), !name.endsWith('their-own-layer'));
  assert.equal(codes.includes('HOLE_NEAR_BEND'), !holes);
  // Any of the four lines can appear first in the file.
  if (codes.includes('CORNER_LINES')) {
    const d = parseDXF(read(file));
    for (let k = 0; k < 3; k++) {
      d.curves.splice(4, 0, ...d.curves.splice(1, 1));
      const r = partsFromDXF(d, { scale: 1, bends });
      assert.equal(r.parts.length, 1);
      assert.equal(r.parts[0].bends.length, 4);
      near(r.parts[0].area, p.area);
    }
  }
}

// Naming a window's layer should not turn its four sides into four more bends.
for (const layer of ['CUT', '0']) {
  const r = draw(read('window-bends-on-the-outline-layer.dxf').replace('WINDOW', layer), 4);
  assert.equal(r.parts.length, 1);
  assert.equal(r.parts[0].bends.length, 4);
  assert.equal(r.parts[0].inners.length, 1);
  near(r.parts[0].area, 7100);
}

// A small plate inside the window is still a part, as is a separate one beside the tray.
const circle = (x) => `0\nCIRCLE\n8\n0\n10\n${x}\n20\n45\n40\n5\n`,
  text = read('window-bends-on-the-outline-layer.dxf').replace(
    /0\s+ENDSEC\s+0\s+EOF\s*$/,
    circle(75) + circle(200) + '0\nENDSEC\n0\nEOF\n',
  ),
  { parts } = draw(text, 4);
assert.equal(parts.length, 3);
assert.equal(parts[0].inners.length, 1);
assert.equal(parts[0].bends.length, 4);
for (const p of parts.slice(1)) {
  near(p.area, 25 * Math.PI);
  assert.equal(p.bends.length, 0);
}
console.log('tray cutouts, prices and separate parts ok');
