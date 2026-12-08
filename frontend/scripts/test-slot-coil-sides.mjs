import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { importTypeScriptModule } from './import-typescript-module.mjs';

const { concentratedSlotSides } = await importTypeScriptModule(new URL('../src/public/toothCoils.ts', import.meta.url));
const { concentratedCoilSides, slotPlaceAt, COIL_SIDE_GAP_MM } = await importTypeScriptModule(
  new URL('../src/components/tutorials/slotCoilSides.ts', import.meta.url),
);

// Tooth coils: every slot's sides match the backend's, side for side, and a slot
// shared by two coils lists the one behind (tooth k − 1) first, as the backend does.
const fixture = JSON.parse(readFileSync(new URL('../../tests/fixtures/tooth_coil_layouts.json', import.meta.url), 'utf8'));
for (const { slot_count: slots, pole_count: poles, layers, slots: expected } of fixture.cases) {
  const sides = concentratedSlotSides(slots, poles, layers);
  expected.forEach((slotSides, slot) => {
    const ours = sides.filter((side) => side.slot === slot);
    assert.deepEqual(
      ours.map((side) => [side.phase, side.direction]),
      slotSides.map(([phase, direction]) => [phase, direction]),
      `${poles}p/${slots}s, ${layers} layer(s), slot ${slot}`,
    );
    if (ours.length === 1) assert.equal(ours[0].place, 'whole');
    else assert.deepEqual(ours.map((side) => side.place), ['behind', 'ahead']);
  });
}

// Full pitch, one phase per slot: 2p/6s as the solver winds Lessons 9 and 11
// (backend /preview winding_layout).
assert.deepEqual(
  concentratedSlotSides(6, 2, 1).map((side) => [side.slot, side.place, side.phase, side.direction]),
  [[0, 'whole', 'A', 'in'], [1, 'whole', 'C', 'out'], [2, 'whole', 'B', 'in'],
    [3, 'whole', 'A', 'out'], [4, 'whole', 'C', 'in'], [5, 'whole', 'B', 'out']],
);
// Lesson 11's 14p/12s outrunner, every tooth wound: slot 0 holds B out (layer 1) then A in.
assert.deepEqual(
  concentratedSlotSides(12, 14, 2).filter((side) => side.slot < 2).map((side) => [side.phase, side.direction]),
  [['B', 'out'], ['A', 'in'], ['A', 'out'], ['A', 'out']],
);

assert.deepEqual(slotPlaceAt(5, 6), { slot: 0, place: 'ahead' });
assert.deepEqual(slotPlaceAt(-5, 6), { slot: 0, place: 'behind' });
assert.deepEqual(slotPlaceAt(355, 6), { slot: 0, place: 'behind' });

// A mesh: each slot a 6 mm × 10 mm block on its radial line, meshed as a fan
// whose centre sits off the line, so the centre line cuts through triangles.
function mesh(slotCount, inner, outer) {
  const nodes = [];
  const triangles = [];
  const regions = [];
  for (let slot = 0; slot < slotCount; slot += 1) {
    const angle = (slot * 2 * Math.PI) / slotCount;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const world = ([u, v]) => [v * c - u * s, v * s + u * c];
    const base = nodes.length;
    for (const corner of [[-3, inner], [-1, inner], [1.4, inner], [3, inner], [3, outer], [0.6, outer], [-3, outer]]) {
      nodes.push(world(corner));
    }
    nodes.push(world([0.3, (inner + outer) / 2]));
    for (let i = 0; i < 7; i += 1) {
      triangles.push([base + i, base + ((i + 1) % 7), base + 7]);
      regions.push('slot_winding');
    }
    triangles.push([base, base + 6, base + 1]);
    regions.push('stator_tooth');
  }
  return { nodes, triangles, regions };
}

// 2p/6s: one whole side per slot, one dot per turn, ⊙ where the Design view draws it.
{
  const { nodes, triangles, regions } = mesh(6, 40, 50);
  const sides = concentratedCoilSides(nodes, triangles, regions, 6, 2, 1, 36);
  assert.equal(sides.length, 6, 'one coil side per slot');
  assert.deepEqual(sides.map((side) => side.phase), ['a', 'c', 'b', 'a', 'c', 'b']);
  assert.deepEqual(sides.map((side) => side.outOfPage), [true, false, true, false, true, false]);
  for (const side of sides) {
    assert.equal(side.place, 'whole');
    assert.equal(side.turns.points.length, 36, 'one dot per turn');
    // The mark sits towards the slot opening, nearer the bore than the slot bottom.
    assert.ok(Math.hypot(...side.turns.marker.point) < 45);
  }
}

// 14p/12s outer rotor: two sides per slot, split along the centre line with a gap.
{
  const { nodes, triangles, regions } = mesh(12, 40, 50);
  const sides = concentratedCoilSides(nodes, triangles, regions, 12, 14, 2, 12, true);
  assert.equal(sides.length, 24, 'two coil sides in every slot');
  for (const side of sides) {
    const angle = (side.slotIndex * Math.PI) / 6;
    const tangent = [-Math.sin(angle), Math.cos(angle)];
    for (const [x, y] of side.loops.flat()) {
      const offset = x * tangent[0] + y * tangent[1];
      assert.ok(side.place === 'ahead'
        ? offset >= COIL_SIDE_GAP_MM / 2 - 1e-9
        : offset <= -COIL_SIDE_GAP_MM / 2 + 1e-9);
    }
    assert.equal(side.turns.points.length, 12);
    // An outer rotor's slots open outward, so the mark sits towards the outside.
    assert.ok(Math.hypot(...side.turns.marker.point) > 45);
  }
}

// Without any winding nothing is drawn.
{
  const { nodes, triangles, regions } = mesh(6, 40, 50);
  assert.equal(concentratedCoilSides(nodes, triangles, regions.map(() => 'air'), 6, 2, 1, 36).length, 0);
}

console.log('slot coil sides: ok');
