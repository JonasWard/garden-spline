import { describe, expect, setDefaultTimeout, test } from 'bun:test';

import { planCutting } from './cutting';
import { describeModel } from './drawing';
import { fromCode } from './genes';
import { raise } from './mat';
import { planModel } from './model';

setDefaultTimeout(60_000);

// A mat, a group, two towers on different ground and one large mat, all bred until they could be built.
const CODES = [
  'Ij4alWHvpDjgIaUA3_EeqgosshmlGvP7nWZQN',
  'I6TsO1hSA3VaGkrghiRc17LRlynBlNjThnNZBVuMG-SYXVpXRqq2AAHjWm5Eybs_WjPKl_t6m',
  'Jqa_Rv-Xsurcjzbqh',
  'LtebkqNOym_tuBzUu',
  'G-ciA2P5Yl5TAKlf5iNUaGf34lFPit0qqC0JR'
];
const models = CODES.map((code) => {
  const [shell, full] = [fromCode(code)!, raise(fromCode(code)!)];
  return { shell, full, model: planModel(shell, full) };
});

describe('table models', () => {
  test('have the shape of the full shell with far fewer laths', () => {
    for (const { full, model } of models) {
      expect(model.matches).toBe(true);
      expect(model.plan.height / full.height).toBeCloseTo(model.likeness, 9);
      expect(model.plan.bolts).toBeLessThan(planCutting(full).bolts * 0.75);
    }
  });

  test('fit on a table and a board, from strips that can be bought', () => {
    for (const { model } of models) {
      const { scale, plan, feet, material } = model;
      expect(plan.height / scale).toBeLessThanOrEqual(1);
      expect(material).not.toBeNull();
      for (const { east, north } of feet) expect(Math.hypot(east, north) / scale).toBeLessThanOrEqual(0.75);
      for (const { layer, parts } of plan.laths) if (layer !== 'R') for (const { length } of parts) expect(length / scale).toBeLessThanOrEqual(1);
    }
  });

  test('stand on the same feet as the shell, the lowest one on the board', () => {
    for (const { full, model } of models) {
      expect(model.feet.length).toBe(full.feet.length);
      expect(Math.min(...model.feet.map(({ above }) => above))).toBe(0);
    }
  });

  test('strips cross at least two others or stand on a foot', () => {
    for (const { shell, full, model } of models) {
      const { laths, feet, seam } = model.plan;
      const place = (mat: number, [x, y]: readonly [number, number]) => `${mat}:${Math.round((seam ? (x + seam) % seam : x) * 100) % Math.round((seam ?? 1e6) * 100)}:${Math.round(y * 100)}`;
      const places = ({ mat, pieces }: (typeof laths)[number]) => [pieces[0]!.from, ...pieces.map(({ to }) => to)].map((point) => place(mat, point));
      const strips = laths.filter(({ layer }) => layer !== 'R');
      const at = { A: new Set<string>(), B: new Set<string>() };
      for (const strip of strips) for (const name of places(strip)) at[strip.layer as 'A' | 'B'].add(name);
      const footed = new Set(feet.map((foot) => place(foot.mat, foot.place)));
      for (const strip of strips) {
        const ties = places(strip).filter((name) => at[strip.layer === 'A' ? 'B' : 'A'].has(name)).length;
        expect(ties >= 2 || places(strip).some((name) => footed.has(name))).toBe(true);
      }
      expect(shell.tower).toBe(full.seam !== null);
    }
  });

  test('are described in one sentence, with a warning when they turn out different', () => {
    const { model } = models[0]!;
    expect(describeModel(model)).toMatch(/^Table model 1:\d+: \d+ cm tall, \d+ strips, \d+ knots\.$/);
    // One of the few that turn out different with fewer laths.
    const other = fromCode('JBfPZj_sY8sbusaGA')!;
    expect(describeModel(planModel(other, raise(other)))).toMatch(/With so few strips it becomes \d+% lower/);
    expect(describeModel({ ...model, material: null })).toContain('too tight');
  });
});
