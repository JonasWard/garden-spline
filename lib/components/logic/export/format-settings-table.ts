import { getFittedRepeats } from '@/lib/components/logic/axis/pattern-layout';
import { getDepth, getWidth } from '@/lib/components/logic/reference-surface/base-compute';
import type { ConfiguratorState } from '@/components/ui/state-string/densing-state';

export type SettingsTableRow = { label: string; value: string };

const yesNo = (v: boolean) => (v ? 'Yes' : 'No');

export const formatConfiguratorSettingsRows = (state: ConfiguratorState): SettingsTableRow[] => {
  const { axisType, referenceSurfaceBase: rs, beam, viewSettings: vs } = state;
  const fitted = getFittedRepeats(axisType, rs);
  const rows: SettingsTableRow[] = [
    { label: 'Pattern', value: axisType.type },
    fitted
      ? { label: 'Pattern repeats', value: `${fitted.across} across × ${fitted.along} along` }
      : { label: 'Pattern size', value: `${axisType.globalSize} m` }
  ];

  if (axisType.type === 'quad' || axisType.type === 'octagonal') {
    rows.push({ label: 'Gap ratio', value: String(axisType.relativeSize) });
  }

  const { shape } = state;
  rows.push({ label: 'Shape', value: shape.type === 'wave' ? `wave, ${shape.count}×` : shape.type });
  if (shape.type !== 'flat') rows.push({ label: 'Shape height', value: `${shape.height} m` });
  if ('opening' in shape) rows.push({ label: 'Opening height', value: `${shape.opening} m` });

  rows.push(
    { label: 'Surface size', value: `${getWidth(rs)} × ${getDepth(rs)} m` },
    { label: 'Divisions', value: `${rs.n} × ${rs.m}` },
    { label: 'Beam type', value: beam.type },
    { label: 'Beam width', value: `${beam.width} m` },
    { label: 'Beam height', value: `${beam.height} m` }
  );

  if (beam.type === 'stack') {
    rows.push(
      { label: 'Stack count', value: String(beam.count) },
      { label: 'Stack up from surface', value: yesNo(beam.up) }
    );
  }

  rows.push(
    { label: 'Show axis', value: yesNo(vs.showAxis) },
    { label: 'Show axis 3D', value: yesNo(vs.showAxis3d) },
    { label: 'Show beam', value: yesNo(vs.showBeam) },
    { label: 'Show reference surface', value: yesNo(vs.showReferenceSurfaceVisualisation) },
    { label: 'Show divided face edges', value: yesNo(vs.showDividedFaceEdges) },
    { label: 'Show wireframe', value: yesNo(vs.showWireframe) },
    { label: 'Show bottom plane', value: yesNo(vs.showBottomPlane) }
  );

  return rows;
};
