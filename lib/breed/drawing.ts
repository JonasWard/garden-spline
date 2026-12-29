import { explain, smallestRadius } from './build';
import { byLength, type CuttingPlan } from './cutting';
import { lengthsToBuy, LONGEST } from './joints';
import { type ModelPlan, STRIP } from './model';

/** A flat drawing in metres, x to the right and y up. Text sizes are in millimetres on paper. */
export type Drawing = {
  title: string;
  left: number;
  bottom: number;
  width: number;
  height: number;
  lines: { from: readonly [number, number]; to: readonly [number, number]; style: keyof typeof STYLES }[];
  marks: { at: readonly [number, number]; name: string }[];
  /** Beside the start of a lath, or `onTop` of its middle. */
  labels: { at: readonly [number, number]; text: string; turn: number; onTop: boolean }[];
};

/** Colour and thickness on paper (mm). */
export const STYLES = {
  joint: { colour: '#0f8b8d', thickness: 1.4 },
  second: { colour: '#8fd0c9', thickness: 1.4 },
  B: { colour: '#a8722f', thickness: 0.4 },
  A: { colour: '#1f1a14', thickness: 0.35 },
  D: { colour: '#c4472b', thickness: 0.9 },
  R: { colour: '#8a4b2a', thickness: 0.7 },
  tight: { colour: '#d1232a', thickness: 0.5 },
  seam: { colour: '#2b5fa8', thickness: 0.25 }
} as const;

const SCALES = [10, 20, 25, 50, 75, 100, 150, 200];
const PAGE = { width: 420, height: 297, margin: 14, head: 20 };

/** One drawing per mat: every lath in its place, numbered at its end, and the feet. */
export const drawMats = ({ laths, feet, seam, mats, spots }: CuttingPlan): Drawing[] =>
  Array.from({ length: mats }, (_, mat) => {
    const own = laths.filter((lath) => lath.mat === mat);
    // Joints first, as a wide band under the lath.
    const bands = own.flatMap(({ joints, pieces }) =>
      joints.flatMap((list, second) => list.map((n) => ({ ...pieces[n]!, style: second ? ('second' as const) : ('joint' as const) })))
    );
    const lines: Drawing['lines'] = own
      // Doubled laths first, so that the lath they lie on stays visible.
      .toSorted((a, b) => Number(b.layer === 'D') - Number(a.layer === 'D'))
      .flatMap(({ layer, pieces }) => pieces.map((piece) => ({ ...piece, style: layer })));
    lines.unshift(...bands);
    for (const { place: [x, y] } of spots.filter((spot) => spot.mat === mat)) {
      for (const turn of [1, -1]) lines.push({ from: [x - 0.12, y - 0.12 * turn], to: [x + 0.12, y + 0.12 * turn], style: 'tight' });
    }
    const [xs, ys] = [0, 1].map((c) => lines.flatMap(({ from, to }) => [from[c]!, to[c]!])) as [number[], number[]];
    const [left, right, bottom, top] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    if (seam !== null) {
      for (const x of [0, seam]) lines.push({ from: [x, bottom - 0.3], to: [x, top + 0.3], style: 'seam' });
    }
    const pad = 0.7;
    return {
      title: seam !== null ? 'Tower, unrolled' : mats > 1 ? `Mat ${mat + 1} of ${mats}` : 'Mat',
      left: left - pad,
      bottom: bottom - pad,
      width: right - left + 2 * pad,
      height: top - bottom + 2 * pad,
      lines,
      marks: feet.filter((foot) => foot.mat === mat).map(({ place, name }) => ({ at: place, name })),
      labels: own.map(({ name, layer, pieces }) => {
        const onTop = layer === 'D' || layer === 'R';
        const { from, to } = pieces[onTop ? Math.floor(pieces.length / 2) : 0]!;
        const turn = Math.atan2(to[1] - from[1], to[0] - from[0]);
        const at = onTop
          ? ([(from[0] + to[0]) / 2 - Math.sin(turn) * 0.06, (from[1] + to[1]) / 2 + Math.cos(turn) * 0.06] as const)
          : ([from[0] - Math.cos(turn) * 0.12, from[1] - Math.sin(turn) * 0.12] as const);
        return { at, text: name, turn, onTop };
      })
    };
  });

const LEGEND = [
  'B below (brown) · A above (black) · D doubled on top (red) · R ring · F foot · red cross: bends too tightly.',
  'Laths are numbered where they begin; pieces a, b, c follow from there. Green: two pieces overlap (pale: in the second layer).'
];

const round = (value: number) => Number(value.toFixed(3));

/** All mats side by side, true to scale: one metre is `1000 / scale` millimetres. */
export const toSvg = (plan: CuttingPlan, scale = 50): string => {
  const drawings = drawMats(plan);
  const unit = 1000 / scale;
  const width = drawings.reduce((sum, d) => sum + d.width * unit, 0);
  const height = Math.max(...drawings.map((d) => d.height * unit)) + 22;
  let offset = 0;
  const parts = drawings.map((d) => {
    const place = ([x, y]: readonly [number, number]) => [round(offset + (x - d.left) * unit), round(12 + (d.height - (y - d.bottom)) * unit)] as const;
    const lines = Object.entries(STYLES).map(([style, { colour, thickness }]) => {
      const path = d.lines.filter((line) => line.style === style).map(({ from, to }) => `M${place(from)}L${place(to)}`).join('');
      return path && `<path d="${path}" stroke="${colour}" stroke-width="${thickness}"${style === 'seam' ? ' stroke-dasharray="3 2"' : ''}/>`;
    });
    const marks = d.marks.map(({ at, name }) => {
      const [x, y] = place(at);
      return `<circle cx="${x}" cy="${y}" r="2.2" fill="none" stroke="#2b5fa8" stroke-width=".5"/><text x="${x + 2.6}" y="${y + 7.5}" fill="#2b5fa8" font-size="3">${name}</text>`;
    });
    const labels = d.labels.map(({ at, text, turn, onTop }) => {
      const [x, y] = place(at);
      return `<text x="${x}" y="${y}" text-anchor="${onTop ? 'middle' : 'end'}" fill="${onTop ? '#c4472b' : '#1f1a14'}" font-size="2.2" transform="rotate(${round((-turn * 180) / Math.PI)} ${x} ${y})">${text}</text>`;
    });
    const title = `<text x="${round(offset + 4)}" y="8" font-size="5">${d.title}, 1:${scale}</text>`;
    offset += d.width * unit;
    return `<g fill="none" stroke-linecap="round">${lines.join('')}</g>${marks.join('')}<g>${labels.join('')}${title}</g>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${round(width)}mm" height="${round(height)}mm" viewBox="0 0 ${round(width)} ${round(height)}" font-family="Helvetica, Arial, sans-serif"><rect width="100%" height="100%" fill="#fff"/>${parts.join('')}${LEGEND.map((line, n) => `<text x="4" y="${round(height - 7 + 4 * n)}" font-size="3">${line}</text>`).join('')}</svg>`;
};

const ORDER_OF_WORK = [
  'Bend a spare lath as described under Test bend and leave it overnight. If it cracks, use better timber.',
  'Mark the feet in the garden, and dig in poles and anchors.',
  'Lay out the flat mat on level ground, lower laths first. Put bolts in all crossings and overlaps, but keep them loose.',
  'With helpers all around, lift the middle and slowly push the feet in, a little at each one in turn, until they reach their marks.',
  'Fix the feet. Check the height, and that no lath cracks.',
  'Pull the cables diagonally over all squares, in both directions, and clamp them where they cross a bolt.',
  'For two layers, screw the blocks between them. Then tighten all bolts.'
];
const ROLLING = 'Roll the mat up until the dashed edges meet and bolt them together. Put the rings on before pulling the tower into shape.';
const WARNING =
  'This is a shape study with a rough check of bends and own weight, not an engineering check. Wind, snow, people climbing on it and sudden buckling are not included, nor is the strength of bolts, joints, blocks and anchors. Build a small model first, and have an engineer look at anything people will walk under.';

/** What to buy, as pairs of an amount and a thing. */
export const shoppingList = ({ verdict: { lath, layers }, laths, bolts, blocks, cables, feet }: CuttingPlan): [string, string][] => {
  const [thickness, width] = lath;
  const isTube = ({ length }: { length: number }) => length / 2 / Math.PI < smallestRadius(lath);
  const rings = laths.filter(({ layer }) => layer === 'R');
  /** Rings are made of full lengths that overlap by half a metre. */
  const inRings = (length: number) => Math.ceil(length / (LONGEST - 0.5));
  const pieces = laths.flatMap((l) => (l.layer === 'R' ? [] : l.parts.map(({ length }) => length)));
  const toBuy = lengthsToBuy(pieces) + rings.reduce((sum, ring) => sum + (isTube(ring) ? 0 : inRings(ring.length)), 0);
  const poles = feet.filter(({ lift }) => lift > 0.05);
  return [
    [`${toBuy}`, `laths of ${LONGEST} m, ${thickness} × ${width} mm, straight and without knots. Buy a tenth more, for breakage.`],
    [`${bolts}`, `bolts M6 × ${Math.ceil(((2 * layers + 1) * thickness + 15) / 10) * 10} mm with washers and locknuts`],
    ...(blocks ? [[`${blocks}`, `blocks of ${thickness} × ${width} mm, 15 cm long, each with two screws`] as [string, string]] : []),
    [`${Math.ceil(cables.reduce((sum, length) => sum + length, 0))} m`, `steel cable, 3 mm, in ${cables.length} lengths, with clamps`],
    ...rings.map((ring): [string, string] => [
      '1',
      `ring ${ring.name}, ${ring.length.toFixed(2)} m around: ${isTube(ring) ? 'too tight for these laths, so use steel tube' : `from ${inRings(ring.length)} of these laths, overlapping by 50 cm`}`
    ]),
    ...poles.map(({ name, lift }): [string, string] => ['1', `pole for foot ${name}, ${(lift + 0.8).toFixed(2)} m, of which 80 cm in the ground`]),
    [`${feet.length}`, 'ground anchors or small foundations. The feet push outwards.']
  ];
};

/** An empty A3 page with two columns of text, and a way to add the flat mats. */
const startPdf = async () => {
  const { jsPDF } = await import('jspdf');
  const page = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a3' });
  const { width, height, margin, head } = PAGE;
  const column = (width - 2 * margin) / 2 - 6;
  const second = margin + column + 12;
  let [x, y] = [margin, margin + head + 8];
  /** One row of a table, wrapping its last cell and going on in the next column when this one is full. */
  const row = (cells: [string, number][], bold = false) => {
    const last = cells[cells.length - 1]!;
    const line = page.getFontSize() * 0.41;
    const wrapped = page.splitTextToSize(last[0], column - last[1]) as string[];
    if (y + wrapped.length * line > height - margin) {
      if (x === margin) x = second;
      else {
        page.addPage();
        x = margin;
      }
      y = margin + 6;
    }
    page.setFont('helvetica', bold ? 'bold' : 'normal');
    cells.slice(0, -1).forEach(([text, at]) => page.text(text, x + at, y));
    page.text(wrapped, x + last[1], y);
    y += wrapped.length * line + 1;
  };
  const steps = (title: string, list: string[]) => {
    row([[title, 0]], true);
    list.forEach((step, n) => row([[`${n + 1}`, 0], [step, 8]]));
    y += 5;
  };
  const title = (text: string, below: string, size = 16) => {
    page.setFont('helvetica', 'normal').setTextColor('#1f1a14').setFontSize(size).text(text, margin, margin + (size === 16 ? 5 : 6));
    page.setFontSize(size === 16 ? 9 : 12).text(below, margin, margin + (size === 16 ? 11 : 14));
    [x, y] = [margin, margin + head + (size === 16 ? 0 : 8)];
  };
  const gap = () => (y += 5);
  const toSecondColumn = () => ([x, y] = [second, margin + head + 8]);

  /** `model`: how many times smaller than the real shell the thing being built is. */
  const addMats = (plan: CuttingPlan, legend: string[], model = 1) => {
    drawMats(plan).forEach((d) => {
      page.addPage();
      page.setFont('helvetica', 'normal').setTextColor('#1f1a14');
      const [across, up] = [width - 2 * margin, height - 2 * margin - head - 6];
      const scale = SCALES.find((s) => (d.width * 1000) / s <= across && (d.height * 1000) / s <= up) ?? SCALES[SCALES.length - 1]!;
      const unit = 1000 / scale;
      const [x0, y0] = [margin + (across - d.width * unit) / 2, margin + head + (up - d.height * unit) / 2];
      const place = ([x, y]: readonly [number, number]) => [x0 + (x - d.left) * unit, y0 + (d.height - (y - d.bottom)) * unit] as const;
      page.setFontSize(16).text(`${d.title}, scale 1:${Number((scale / model).toFixed(1))}`, margin, margin + 5);
      page.setFontSize(9).text(legend, margin, margin + 11);
      if (plan.seam !== null) page.text('Dashed blue: the left and right edges meet here when the mat is rolled up.', margin, margin + 19.5);
      for (const { from, to, style } of d.lines) {
        const { colour, thickness } = STYLES[style];
        page.setDrawColor(colour).setLineWidth(thickness).setLineDashPattern(style === 'seam' ? [3, 2] : [], 0);
        page.line(...place(from), ...place(to));
      }
      page.setLineDashPattern([], 0).setDrawColor('#2b5fa8').setTextColor('#2b5fa8').setLineWidth(0.5).setFontSize(8);
      for (const { at, name } of d.marks) {
        const [x, y] = place(at);
        page.circle(x, y, 2.2).text(name, x + 2.6, y + 7.5);
      }
      page.setFontSize(Math.min(7, Math.max(5, 350 / scale)));
      for (const { at, text, turn, onTop } of d.labels) {
        const [x, y] = place(at);
        const long = page.getTextWidth(text) * (onTop ? 0.5 : 1);
        page.setTextColor(onTop ? '#c4472b' : '#1f1a14');
        page.text(text, x - Math.cos(turn) * long, y + Math.sin(turn) * long, { angle: (turn * 180) / Math.PI });
      }
    });
  };
  return { page, row, steps, title, gap, toSecondColumn, addMats };
};

/** A3 pages: what to buy and do, then one per mat, then the lists of pieces, cables and feet. */
export const toPdf = async (plan: CuttingPlan, address: string): Promise<Blob> => {
  const { page, row, steps, title, gap, toSecondColumn, addMats } = await startPdf();
  const { verdict, laths, feet, cables } = plan;
  title(plan.seam === null ? 'Timber shell' : 'Timber tower', `${plan.height.toFixed(1)} m high. ${explain(verdict, plan.height)}`, 20);
  row([['To buy', 0]], true);
  for (const [amount, thing] of shoppingList(plan)) row([[amount, 0], [thing, 22]]);
  gap();
  row([['Test bend', 0]], true);
  row([[`The laths have to take a radius of ${smallestRadius(verdict.lath).toFixed(2)} m, about the curve of a hoop ${(2 * smallestRadius(verdict.lath)).toFixed(1)} m across.`, 0]]);
  toSecondColumn();
  const order = plan.seam === null ? ORDER_OF_WORK : [...ORDER_OF_WORK.slice(0, 3), ROLLING, ...ORDER_OF_WORK.slice(4)];
  steps('Order of work', verdict.layers === 2 ? order : [...order.slice(0, -1), 'Tighten all bolts.']);
  row([['Please note', 0]], true);
  row([[WARNING, 0]]);
  gap();
  if (address) row([[`Open this shell: ${address}`, 0]]);

  addMats(plan, LEGEND);

  page.addPage();
  title(
    'Pieces, cables and feet',
    `Crossings every ${(plan.spacing * 100).toFixed(0)} cm along a lath, and 5 cm of wood beyond the last one. ${verdict.layers === 2 ? 'Numbers with /2 are for the second layer.' : ''}`
  );
  row([['Length', 0], ['Pieces', 20], ['Numbers', 38]], true);
  for (const { length, names } of byLength(laths.flatMap(({ layer, parts }) => (layer === 'R' ? [] : parts)))) {
    row([[`${length.toFixed(2)} m`, 0], [`${names.length}`, 20], [names.join('  '), 38]]);
  }
  gap();
  row([['Cables', 0], ['rounded up to 10 cm, with 15 cm at each end for fastening', 20]], true);
  const rounded = byLength(cables.map((length) => ({ length: Math.ceil(length * 10) / 10, name: '' })));
  row([[rounded.map(({ length, names }) => `${names.length} × ${length.toFixed(1)} m`).join(' · '), 0]]);
  gap();
  row([['Foot', 0], ['East', 20], ['North', 42], ['Above ground', 64]], true);
  for (const { name, east, north, lift } of feet) row([[name, 0], [`${east.toFixed(2)} m`, 20], [`${north.toFixed(2)} m`, 42], [lift > 0.05 ? `${lift.toFixed(2)} m, on a pole` : 'on the ground', 64]]);
  row([['East and north are measured from the middle of the garden.', 0]]);
  return page.output('blob');
};

const MODEL_LEGEND = [
  'B below (brown) · A above (black) · R ring · F foot · red cross: bends too tightly. Tie every place where a brown and a black line cross.',
  'Strips are numbered where they begin; pieces a, b, c follow from there and overlap where the line is green.'
];

/** The sentence about a table model on the page and at the top of its plan. */
export const describeModel = ({ scale, plan, material, matches, likeness }: ModelPlan): string => {
  const strips = plan.laths.filter(({ layer }) => layer !== 'R').length;
  const size = `Table model 1:${scale}: ${Math.round((plan.height / scale) * 100)} cm tall, ${strips} strips, ${plan.bolts} knots.`;
  if (!material) return `${size} Some bends are too tight for any strip or rod I know of.`;
  return matches ? size : `${size} With so few strips it becomes ${Math.round(Math.abs(likeness - 1) * 100)}% ${likeness < 1 ? 'lower' : 'higher'} than the big one.`;
};

/** A3 pages for a table model: what to buy and do, the flat mats, and the lists of strips and feet. All in model size. */
export const toModelPdf = async (model: ModelPlan, address: string): Promise<Blob> => {
  const { page, row, steps, title, gap, toSecondColumn, addMats } = await startPdf();
  const { plan, scale, material, radius, feet } = model;
  const cm = (metres: number) => `${((metres / scale) * 100).toFixed(1)} cm`;
  const parts = plan.laths.flatMap(({ layer, parts: all }) => (layer === 'R' ? [] : all));
  const rings = plan.laths.filter(({ layer }) => layer === 'R');
  const reach = Math.max(...feet.map(({ east, north }) => Math.max(Math.abs(east), Math.abs(north))));
  const mark = cm(plan.spacing);

  title('Table model', describeModel(model), 20);
  row([['To buy', 0]], true);
  row([[`${lengthsToBuy(parts.map(({ length }) => length / scale), STRIP)}`, 0], [`${material?.name ?? 'the most flexible rods you can find, 1 mm or thinner'}, 1 m long. Buy a tenth more, for breakage.`, 22]]);
  for (const { name, length } of rings) row([['1', 0], [`ring ${name}, ${cm(length)} around, from stiff wire`, 22]]);
  row([['1', 0], [`board of at least ${Math.ceil(((2 * reach) / scale) * 10 + 1) * 10} cm square, soft enough for pins`, 22]]);
  row([['', 0], ['strong thread, glue, and pins or small nails', 22]]);
  gap();
  row([['Test bend', 0]], true);
  row([[`Bend a spare strip around something ${(radius * 200).toFixed(0)} cm across. If it breaks, use a thinner one.${material?.name.includes('lime') ? ' Soaking the wood in warm water helps.' : ''}`, 0]]);
  toSecondColumn();
  steps('Order of work', [
    `Cut the strips. Put the first mark ${cm(0.05)} from the end, then one every ${mark}.`,
    'Lay them out flat as drawn, brown ones first. Tie every crossing with thread, tight enough to stay but loose enough to turn.',
    ...(plan.seam === null ? [] : ['Roll the mat up until the dashed edges meet and tie them. Put the rings on.']),
    'Mark the feet on the board. Put a block or stick under every foot that stands higher.',
    'Push the feet in slowly, all at once if you can, and pin them to their marks.',
    'Look at it from all sides and push it into shape. Then put a drop of glue on every knot.'
  ]);
  row([['What it shows', 0]], true);
  row([['Whether the shape can be pushed up, how the pieces go together and what it looks like. It does not show whether the big one is strong enough: small things are much stiffer for their weight.', 0]]);
  gap();
  if (address) row([[`Open this shell: ${address}`, 0]]);

  addMats(plan, MODEL_LEGEND, scale);

  page.addPage();
  title('Strips and feet', `Marks every ${mark}, the first and last one ${cm(0.05)} from the ends.`);
  row([['Length', 0], ['Strips', 20], ['Numbers', 38]], true);
  for (const { length, names } of byLength(parts)) row([[cm(length), 0], [`${names.length}`, 20], [names.join('  '), 38]]);
  gap();
  row([['Foot', 0], ['Right', 20], ['Up', 42], ['Above the board', 64]], true);
  for (const { name, east, north, above } of feet) row([[name, 0], [cm(east), 20], [cm(north), 42], [above / scale > 0.002 ? cm(above) : 'on the board', 64]]);
  row([['Right and up are measured from the middle of the board; with a minus, to the left and down.', 0]]);
  return page.output('blob');
};
