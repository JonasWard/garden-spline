import { byLength, type CuttingPlan } from './cutting';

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
  B: { colour: '#a8722f', thickness: 0.4 },
  A: { colour: '#1f1a14', thickness: 0.35 },
  D: { colour: '#c4472b', thickness: 0.9 },
  R: { colour: '#8a4b2a', thickness: 0.7 },
  seam: { colour: '#2b5fa8', thickness: 0.25 }
} as const;

const SCALES = [10, 20, 25, 50, 75, 100, 150, 200];
const PAGE = { width: 420, height: 297, margin: 14, head: 16 };

/** One drawing per mat: every lath in its place, numbered at its end, and the feet. */
export const drawMats = ({ laths, feet, seam, mats }: CuttingPlan): Drawing[] =>
  Array.from({ length: mats }, (_, mat) => {
    const own = laths.filter((lath) => lath.mat === mat);
    const lines: Drawing['lines'] = own
      // Doubled laths first, so that the lath they lie on stays visible.
      .toSorted((a, b) => Number(b.layer === 'D') - Number(a.layer === 'D'))
      .flatMap(({ layer, pieces }) => pieces.map((piece) => ({ ...piece, style: layer })));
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

const LEGEND = 'B below (brown) · A above (black) · D doubled on top (red) · R ring · F foot. Laths are numbered where they begin.';

const round = (value: number) => Number(value.toFixed(3));

/** All mats side by side, true to scale: one metre is `1000 / scale` millimetres. */
export const toSvg = (plan: CuttingPlan, scale = 50): string => {
  const drawings = drawMats(plan);
  const unit = 1000 / scale;
  const width = drawings.reduce((sum, d) => sum + d.width * unit, 0);
  const height = Math.max(...drawings.map((d) => d.height * unit)) + 18;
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
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${round(width)}mm" height="${round(height)}mm" viewBox="0 0 ${round(width)} ${round(height)}" font-family="Helvetica, Arial, sans-serif"><rect width="100%" height="100%" fill="#fff"/>${parts.join('')}<text x="4" y="${round(height - 3)}" font-size="3">${LEGEND}</text></svg>`;
};

/** A3 pages: one per mat, then the list of laths and where the feet go. */
export const toPdf = async (plan: CuttingPlan, address: string): Promise<Blob> => {
  const { jsPDF } = await import('jspdf');
  const page = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a3' });
  const { width, height, margin, head } = PAGE;

  drawMats(plan).forEach((d, n) => {
    if (n > 0) page.addPage();
    const [across, up] = [width - 2 * margin, height - 2 * margin - head - 6];
    const scale = SCALES.find((s) => (d.width * 1000) / s <= across && (d.height * 1000) / s <= up) ?? SCALES[SCALES.length - 1]!;
    const unit = 1000 / scale;
    const [x0, y0] = [margin + (across - d.width * unit) / 2, margin + head + (up - d.height * unit) / 2];
    const place = ([x, y]: readonly [number, number]) => [x0 + (x - d.left) * unit, y0 + (d.height - (y - d.bottom)) * unit] as const;
    page.setFontSize(16).setTextColor('#1f1a14').text(`${d.title}, scale 1:${scale}`, margin, margin + 5);
    page.setFontSize(9).text(LEGEND, margin, margin + 11);
    if (plan.seam !== null) page.text('Dashed blue: the left and right edges meet here when the mat is rolled up.', margin, margin + 15.5);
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

  page.addPage();
  const { laths, feet, bolts } = plan;
  const total = laths.reduce((sum, { length }) => sum + length, 0);
  page.setTextColor('#1f1a14').setFontSize(16).text('Laths and feet', margin, margin + 5);
  page.setFontSize(9);
  page.text(`${laths.length} laths, ${total.toFixed(0)} m in all. ${bolts} bolts where laths cross. Crossings every ${(plan.spacing * 100).toFixed(0)} cm along a lath, 5 cm beyond the last one.`, margin, margin + 11);
  page.text('Laths longer than your timber have to be joined. This is a shape study, not an engineering check: weight, wind and snow are not included.', margin, margin + 15.5);

  const column = (width - 2 * margin) / 2 - 6;
  let [x, y] = [margin, margin + head + 8];
  const row = (cells: [string, number][], wrapAt?: number) => {
    const last = cells[cells.length - 1]!;
    const wrapped = wrapAt === undefined ? [last[0]] : (page.splitTextToSize(last[0], wrapAt) as string[]);
    if (y + wrapped.length * 4 > height - margin) {
      if (x === margin) x = margin + column + 12;
      else {
        page.addPage();
        x = margin;
      }
      y = margin + 6;
    }
    cells.slice(0, -1).forEach(([text, at]) => page.text(text, x + at, y));
    page.text(wrapped, x + last[1], y);
    y += wrapped.length * 4 + 1;
  };
  page.setFont('helvetica', 'bold');
  row([['Length', 0], ['Pieces', 20], ['Numbers', 38]]);
  page.setFont('helvetica', 'normal');
  for (const { length, names } of byLength(laths)) row([[`${length.toFixed(2)} m`, 0], [`${names.length}`, 20], [names.join('  '), 38]], column - 38);
  y += 5;
  page.setFont('helvetica', 'bold');
  row([['Foot', 0], ['East', 20], ['North', 42], ['Above ground', 64]]);
  page.setFont('helvetica', 'normal');
  for (const { name, east, north, lift } of feet) row([[name, 0], [`${east.toFixed(2)} m`, 20], [`${north.toFixed(2)} m`, 42], [lift > 0.05 ? `${lift.toFixed(2)} m, on a pole` : 'on the ground', 64]]);
  row([['East and north are measured from the middle of the garden.', 0]], column);
  if (address) row([[`Open this shell: ${address}`, 0]], column);
  return page.output('blob');
};
