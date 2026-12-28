'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';

import { SceneBoundary } from '@/components/SceneBoundary';
import { GridShellScene } from '@/components/GridShellScene';
import type { ReferenceSurfaceBase } from '@/lib/components/types/reference-surface';
import { Vector3 } from 'three';
import { isBeamDesignTooLarge } from '@/lib/components/logic/beam/estimate-beam-size';
import {
  absoluteToControlPointDeltas,
  type ControlPointDeltas,
  emptyControlPointDeltas,
  refitControlPointDeltas,
  resolveControlPoints
} from '@/lib/components/logic/reference-surface/control-point-deltas';
import { getDepth, getSpacing, getWidth } from '@/lib/components/logic/reference-surface/base-compute';
import { getMinimumDivisions, type ShapeType } from '@/lib/components/types/shape';
import { ReferenceSurfaceSettings } from '@/components/ui/configurator/ReferenceSurfaceSettings';
import { AxisSettings } from '@/components/ui/configurator/AxisSettings';
import { ViewSettingsUI } from '@/components/ui/configurator/ViewSettings';
import { ConfiguratorPanel } from '@/components/ui/configurator/ConfiguratorPanel';
import { ZoomToExtentsButton } from '@/components/ui/configurator/ZoomToExtentsButton';
import { SceneMessage } from '@/components/ui/configurator/SceneMessage';
import { BeamSettings } from '@/components/ui/configurator/BeamSettings';
import { PointToolbar } from '@/components/ui/configurator/PointToolbar';
import { useR3FStore } from '@/store/r3f-store';
import { ControlPointSettings } from '@/components/ui/configurator/ControlPointSettings';
import {
  createDefaultConfiguratorState,
  encodeConfiguratorState,
  loadConfiguratorState,
  type ConfiguratorState
} from '@/components/ui/state-string/densing-state';

const URL_SYNC_DEBOUNCE_MS = 300;

const applyConfiguratorState = (
  loaded: ConfiguratorState,
  setters: {
    setAxisType: (v: ConfiguratorState['axisType']) => void;
    setReferenceSurfaceBase: (v: ConfiguratorState['referenceSurfaceBase']) => void;
    setShape: (v: ConfiguratorState['shape']) => void;
    setControlPointDeltas: (v: ConfiguratorState['controlPointDeltas']) => void;
    setBeamType: (v: ConfiguratorState['beam']) => void;
    setViewSettings: (v: ConfiguratorState['viewSettings']) => void;
  }
) => {
  setters.setAxisType(loaded.axisType);
  setters.setReferenceSurfaceBase(loaded.referenceSurfaceBase);
  setters.setShape(loaded.shape);
  setters.setControlPointDeltas(loaded.controlPointDeltas);
  setters.setBeamType(loaded.beam);
  setters.setViewSettings(loaded.viewSettings);
};

type SavedMoves = { base: ReferenceSurfaceBase; deltas: ControlPointDeltas };
type PerShape<T> = Partial<Record<ShapeType['type'], T>>;

function ConfiguratorPageContent() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [initialState] = useState(createDefaultConfiguratorState);
  const [axisType, setAxisType] = useState(initialState.axisType);
  const [referenceSurfaceBase, setReferenceSurfaceBase] = useState(initialState.referenceSurfaceBase);
  const [shape, setShape] = useState(initialState.shape);
  const [controlPointDeltas, setControlPointDeltas] = useState(initialState.controlPointDeltas);
  /** What each shape was like when another one was chosen, so returning to it brings everything back. */
  const [leftShapes, setLeftShapes] = useState<PerShape<SavedMoves & { shape: ShapeType }>>({});
  /** Moves taken off by "Reset moved points", until they are brought back. */
  const [resetMoves, setResetMoves] = useState<PerShape<SavedMoves>>({});
  const [beam, setBeamType] = useState(initialState.beam);
  const [viewSettings, setViewSettings] = useState(initialState.viewSettings);
  const [urlHydrated, setUrlHydrated] = useState(false);
  /** After a broken link: the state shown in its place. The URL is kept until this is edited. */
  const [unreadableLinkState, setUnreadableLinkState] = useState<string | null>(null);
  const [cameraFitKey, setCameraFitKey] = useState(0);
  const [pdfExportKey, setPdfExportKey] = useState(0);
  const [isPdfExporting, setIsPdfExporting] = useState(false);

  /** One object per actual change: every piece of scene geometry is rebuilt when its identity changes. */
  const referenceSurface = useMemo(
    () => ({
      ...referenceSurfaceBase,
      controlPoints: resolveControlPoints(referenceSurfaceBase, shape, controlPointDeltas)
    }),
    [referenceSurfaceBase, shape, controlPointDeltas]
  );

  const tooLarge = isBeamDesignTooLarge(axisType, referenceSurfaceBase, beam);

  const configuratorState = useMemo<ConfiguratorState>(
    () => ({ axisType, referenceSurfaceBase, shape, controlPointDeltas, beam, viewSettings }),
    [axisType, referenceSurfaceBase, shape, controlPointDeltas, beam, viewSettings]
  );

  const encodedState = useMemo(() => {
    try {
      return encodeConfiguratorState(configuratorState);
    } catch {
      return null;
    }
  }, [configuratorState]);

  /** Path + query only (SSR-safe); origin is added when copying on the client. */
  const shareUrl = useMemo(() => {
    if (!encodedState) return '';
    return `${pathname}?state=${encodeURIComponent(encodedState)}`;
  }, [encodedState, pathname]);

  useEffect(() => {
    const { state: loaded, readable } = loadConfiguratorState(searchParams.get('state'));
    setUnreadableLinkState(readable ? null : encodeConfiguratorState(loaded));
    applyConfiguratorState(loaded, {
      setAxisType,
      setReferenceSurfaceBase,
      setShape,
      setControlPointDeltas,
      setBeamType,
      setViewSettings
    });
    setUrlHydrated(true);
    requestAnimationFrame(() => setCameraFitKey((k) => k + 1));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hydrate from URL once on mount
  }, []);

  useEffect(() => {
    if (!urlHydrated || !encodedState || encodedState === unreadableLinkState) return;
    setUnreadableLinkState(null);
    const id = window.setTimeout(() => {
      const url = new URL(window.location.href);
      if (url.searchParams.get('state') === encodedState) return;
      url.searchParams.set('state', encodedState);
      window.history.replaceState(null, '', url);
    }, URL_SYNC_DEBOUNCE_MS);
    return () => window.clearTimeout(id);
  }, [urlHydrated, encodedState, unreadableLinkState]);

  useEffect(() => {
    if (!urlHydrated || !encodedState) return;
    const onPopState = () => {
      const encoded = new URLSearchParams(window.location.search).get('state');
      if (!encoded || encoded === encodedState) return;
      const { state: loaded, readable } = loadConfiguratorState(encoded);
      setUnreadableLinkState(readable ? null : encodeConfiguratorState(loaded));
      applyConfiguratorState(loaded, {
        setAxisType,
        setReferenceSurfaceBase,
        setShape,
        setControlPointDeltas,
        setBeamType,
        setViewSettings
      });
      // They belong to the design that was open before.
      setLeftShapes({});
      setResetMoves({});
      requestAnimationFrame(() => setCameraFitKey((k) => k + 1));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [urlHydrated, encodedState]);

  const onPdfExportComplete = useCallback(() => setIsPdfExporting(false), []);

  const onControlPointsChange = useCallback(
    (positions: Vector3[]) =>
      setControlPointDeltas(absoluteToControlPointDeltas(referenceSurfaceBase, shape, positions)),
    [referenceSurfaceBase, shape]
  );

  /** Applies a size and number of divisions together with moves made on `from`. */
  const applySurface = useCallback((next: ReferenceSurfaceBase, { base: from, deltas }: SavedMoves) => {
    setReferenceSurfaceBase(next);
    if (next.n === from.n && next.m === from.m) {
      setControlPointDeltas(deltas);
      return;
    }
    setControlPointDeltas(refitControlPointDeltas(from, next, deltas));
    useR3FStore.getState().setSelectedControlPoint(null);
  }, []);

  const currentMoves = useMemo<SavedMoves>(
    () => ({ base: referenceSurfaceBase, deltas: controlPointDeltas }),
    [referenceSurfaceBase, controlPointDeltas]
  );

  const onReferenceSurfaceBaseChange = useCallback(
    ({ n, m, dX, dY }: ReferenceSurfaceBase) => {
      // The spacing still belongs to the current divisions; their product is the size to keep.
      const width = getWidth({ ...referenceSurfaceBase, dX });
      const depth = getDepth({ ...referenceSurfaceBase, dY });
      applySurface({ n, m, dX: getSpacing(width, n), dY: getSpacing(depth, m) }, currentMoves);
    },
    [referenceSurfaceBase, currentMoves, applySurface]
  );

  const onShapeChange = useCallback(
    (requested: ShapeType) => {
      const switched = requested.type !== shape.type;
      const left = switched ? leftShapes[requested.type] : undefined;
      const next = left?.shape ?? requested;

      // A shape comes back on its own divisions, so its moves are exactly as they were; the size stays as it is now.
      const wanted = left?.base ?? referenceSurfaceBase;
      const min = getMinimumDivisions(next);
      const [n, m] = [Math.max(wanted.n, min.n), Math.max(wanted.m, min.m)];
      const base = {
        n,
        m,
        dX: getSpacing(getWidth(referenceSurfaceBase), n),
        dY: getSpacing(getDepth(referenceSurfaceBase), m)
      };

      if (switched) {
        setLeftShapes((all) => ({ ...all, [shape.type]: { ...currentMoves, shape } }));
        useR3FStore.getState().setSelectedControlPoint(null);
      }
      applySurface(base, left ?? (switched ? { base, deltas: emptyControlPointDeltas(base) } : currentMoves));
      setShape(next);
    },
    [referenceSurfaceBase, shape, leftShapes, currentMoves, applySurface]
  );

  const hasMoves = controlPointDeltas.some((d) => d !== null);
  const movesToRestore = hasMoves ? undefined : resetMoves[shape.type];

  const onResetMoves = () => {
    setResetMoves((all) => ({ ...all, [shape.type]: currentMoves }));
    setControlPointDeltas(emptyControlPointDeltas(referenceSurfaceBase));
  };

  return (
    <div className="w-full h-dvh relative overflow-hidden">
      {/* Shell overlay uses world XZ origin as pattern center — matches centered makeControlGrid footprint. */}
      <SceneBoundary>
        <GridShellScene
          referenceSurface={referenceSurface}
          axisType={axisType}
          beam={beam}
          viewSettings={viewSettings}
          hideBeams={tooLarge}
          cameraFitKey={cameraFitKey}
          configuratorState={configuratorState}
          shareUrl={shareUrl}
          pdfExportKey={pdfExportKey}
          isPdfExporting={isPdfExporting}
          onPdfExportComplete={onPdfExportComplete}
          onControlPointsChange={onControlPointsChange}
        />
      </SceneBoundary>

      <PointToolbar positions={referenceSurface.controlPoints} onChange={onControlPointsChange} />

      {unreadableLinkState !== null && (
        <SceneMessage>This link could not be read, so you are seeing the default design. It may be incomplete.</SceneMessage>
      )}

      {tooLarge && (
        <SceneMessage>Too many beams to draw. Use larger or fewer pattern repeats, or a smaller surface.</SceneMessage>
      )}

      <ZoomToExtentsButton onClick={() => setCameraFitKey((k) => k + 1)} />

      <ConfiguratorPanel
        shareUrl={shareUrl}
        pdfExporting={isPdfExporting}
        onDownloadPdf={
          tooLarge
            ? undefined
            : () => {
                if (isPdfExporting) return;
                setIsPdfExporting(true);
                setPdfExportKey((k) => k + 1);
              }
        }
        sections={[
          { id: 'axis', content: <AxisSettings axis={axisType} setAxis={setAxisType} surface={referenceSurface} /> },
          {
            id: 'surface',
            content: (
              <ReferenceSurfaceSettings
                referenceSurface={referenceSurfaceBase}
                setReferenceSurface={onReferenceSurfaceBaseChange}
                shape={shape}
                setShape={onShapeChange}
                onResetMoves={hasMoves ? onResetMoves : undefined}
                onRestoreMoves={
                  movesToRestore ? () => applySurface(referenceSurfaceBase, movesToRestore) : undefined
                }
              />
            )
          },
          {
            id: 'view',
            content: <ViewSettingsUI viewSettings={viewSettings} setViewSettings={setViewSettings} />
          },
          { id: 'points', content: <ControlPointSettings /> },
          { id: 'beam', content: <BeamSettings beam={beam} setBeamType={setBeamType} /> }
        ]}
      />
    </div>
  );
}

export default function SimpleGridShellPage() {
  return (
    <Suspense fallback={<div className="w-full h-dvh bg-[#1a1a1a]" />}>
      <ConfiguratorPageContent />
    </Suspense>
  );
}
