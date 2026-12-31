'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';

import { SceneBoundary } from '@/components/SceneBoundary';
import { GridShellScene } from '@/components/GridShellScene';
import type { ReferenceSurfaceBase } from '@/lib/components/types/reference-surface';
import { Vector3 } from 'three';
import { isBeamDesignTooLarge } from '@/lib/components/logic/beam/estimate-beam-size';
import {
  absoluteToControlPointDeltas,
  refitControlPointDeltas,
  resolveControlPoints
} from '@/lib/components/logic/reference-surface/control-point-deltas';
import { withDivisions } from '@/lib/components/logic/reference-surface/base-compute';
import { getGuides, moveGuide } from '@/lib/components/logic/reference-surface/guides';
import { getShapeControlPoints } from '@/lib/components/logic/reference-surface/shapes';
import type { ShapeType } from '@/lib/components/types/shape';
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
import { ModeSwitch } from '@/components/ui/shared/ModeSwitch';
import { fromCode, type Shell } from '@/lib/breed/genes';
import { raise } from '@/lib/breed/mat';
import { toSurface } from '@/lib/breed/to-surface';
import {
  createDefaultConfiguratorState,
  encodeConfiguratorState,
  loadConfiguratorState,
  type ConfiguratorState
} from '@/components/ui/state-string/densing-state';

const URL_SYNC_DEBOUNCE_MS = 300;

/** Two crossing layers of the laths that shells are bred from. */
const BRED_BEAM = { type: 'stack', width: 0.05, height: 0.03, count: 1, up: true } as const;

/** A bred shell as a design of its own. */
const fromShell = (shell: Shell): ConfiguratorState => {
  const { surface, axis } = toSurface(shell, raise(shell));
  const { controlPoints, ...base } = surface;
  return {
    axisType: axis,
    referenceSurfaceBase: base,
    controlPointDeltas: absoluteToControlPointDeltas(base, controlPoints),
    beam: BRED_BEAM,
    viewSettings: createDefaultConfiguratorState().viewSettings
  };
};

/** The address of this page with another design; the shell it was made from stays. */
const addressWith = (encodedState: string): URL => {
  const url = new URL(window.location.href);
  url.searchParams.set('state', encodedState);
  return url;
};

const applyConfiguratorState = (
  loaded: ConfiguratorState,
  setters: {
    setAxisType: (v: ConfiguratorState['axisType']) => void;
    setReferenceSurfaceBase: (v: ConfiguratorState['referenceSurfaceBase']) => void;
    setControlPointDeltas: (v: ConfiguratorState['controlPointDeltas']) => void;
    setBeamType: (v: ConfiguratorState['beam']) => void;
    setViewSettings: (v: ConfiguratorState['viewSettings']) => void;
  }
) => {
  setters.setAxisType(loaded.axisType);
  setters.setReferenceSurfaceBase(loaded.referenceSurfaceBase);
  setters.setControlPointDeltas(loaded.controlPointDeltas);
  setters.setBeamType(loaded.beam);
  setters.setViewSettings(loaded.viewSettings);
};

function ConfiguratorPageContent() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [initialState] = useState(createDefaultConfiguratorState);
  const [axisType, setAxisType] = useState(initialState.axisType);
  const [referenceSurfaceBase, setReferenceSurfaceBase] = useState(initialState.referenceSurfaceBase);
  const [controlPointDeltas, setControlPointDeltas] = useState(initialState.controlPointDeltas);
  const [beam, setBeamType] = useState(initialState.beam);
  const [viewSettings, setViewSettings] = useState(initialState.viewSettings);
  const [urlHydrated, setUrlHydrated] = useState(false);
  /** After a broken link: the state shown in its place. The URL is kept until this is edited. */
  const [unreadableLinkState, setUnreadableLinkState] = useState<string | null>(null);
  /** The state a bred shell was turned into, until it is edited, and whether other mats were left out. */
  const [converted, setConverted] = useState<{ state: string; partial: boolean } | null>(null);
  const [cameraFitKey, setCameraFitKey] = useState(0);
  const [pdfExportKey, setPdfExportKey] = useState(0);
  const [isPdfExporting, setIsPdfExporting] = useState(false);

  /** One object per actual change: every piece of scene geometry is rebuilt when its identity changes. */
  const referenceSurface = useMemo(
    () => ({
      ...referenceSurfaceBase,
      controlPoints: resolveControlPoints(referenceSurfaceBase, controlPointDeltas)
    }),
    [referenceSurfaceBase, controlPointDeltas]
  );

  const tooLarge = isBeamDesignTooLarge(axisType, referenceSurfaceBase, beam);

  const configuratorState = useMemo<ConfiguratorState>(
    () => ({ axisType, referenceSurfaceBase, controlPointDeltas, beam, viewSettings }),
    [axisType, referenceSurfaceBase, controlPointDeltas, beam, viewSettings]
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
    const shell = searchParams.get('state') ? null : fromCode(searchParams.get('shell'));
    const { state: loaded, readable } = shell
      ? { state: fromShell(shell), readable: true }
      : loadConfiguratorState(searchParams.get('state'));
    if (shell) setConverted({ state: encodeConfiguratorState(loaded), partial: shell.mats.length > 1 });
    setUnreadableLinkState(readable ? null : encodeConfiguratorState(loaded));
    applyConfiguratorState(loaded, {
      setAxisType,
      setReferenceSurfaceBase,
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
      if (new URLSearchParams(window.location.search).get('state') === encodedState) return;
      window.history.replaceState(null, '', addressWith(encodedState));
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
          setControlPointDeltas,
        setBeamType,
        setViewSettings
      });
      requestAnimationFrame(() => setCameraFitKey((k) => k + 1));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [urlHydrated, encodedState]);

  const onPdfExportComplete = useCallback(() => setIsPdfExporting(false), []);

  const handles = useR3FStore((s) => s.handles);
  const mirrorGuides = useR3FStore((s) => s.mirrorGuides);
  const guides = useMemo(() => getGuides(referenceSurface), [referenceSurface]);
  const handlePositions = { off: null, guides, points: referenceSurface.controlPoints }[handles];

  /** The surface a guide drag began on. Every step starts from it, so nothing adds up and cancelling is exact. */
  const guideStart = useRef({ guides, surface: referenceSurface });

  const onHandlesChange = (positions: Vector3[], from: Vector3[]) => {
    let points = positions;
    if (handles === 'guides') {
      if (guideStart.current.guides !== from) guideStart.current = { guides: from, surface: referenceSurface };
      const { surface } = guideStart.current;
      const moved = positions.findIndex((p, i) => !p.equals(from[i]!));
      points = moved < 0 ? surface.controlPoints : moveGuide(surface, moved, positions[moved]!, mirrorGuides);
    }
    setControlPointDeltas(absoluteToControlPointDeltas(referenceSurfaceBase, points));
  };

  /** Takes the size from `next` as it is, and refits moved points when the divisions change. */
  const applySurface = (next: ReferenceSurfaceBase) => {
    setReferenceSurfaceBase(next);
    if (next.n === referenceSurfaceBase.n && next.m === referenceSurfaceBase.m) return;
    setControlPointDeltas(refitControlPointDeltas(referenceSurfaceBase, next, controlPointDeltas));
    useR3FStore.getState().setSelectedControlPoint(null);
  };

  /** Replaces all points; the browser's back button returns to the design before. */
  const onStartFrom = (shape: ShapeType) => {
    const columns = Math.max(referenceSurfaceBase.n, shape.type === 'wave' ? 4 * shape.count : 4);
    const base = withDivisions(referenceSurfaceBase, columns, Math.max(referenceSurfaceBase.m, 4));
    if (encodedState) window.history.replaceState(null, '', addressWith(encodedState));
    window.history.pushState(null, '', window.location.href);
    setReferenceSurfaceBase(base);
    setControlPointDeltas(absoluteToControlPointDeltas(base, getShapeControlPoints(base, shape)));
    useR3FStore.getState().setSelectedControlPoint(null);
  };

  return (
    <div className="configurator-page w-full h-dvh relative overflow-hidden">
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
          handlePositions={handlePositions}
          onHandlesChange={onHandlesChange}
        />
      </SceneBoundary>

      {handlePositions && <PointToolbar positions={handlePositions} onChange={onHandlesChange} />}

      {unreadableLinkState !== null && (
        <SceneMessage>This link could not be read, so you are seeing the default design. It may be incomplete.</SceneMessage>
      )}

      {tooLarge && (
        <SceneMessage>Too many beams to draw. Use larger or fewer pattern repeats, or a smaller surface.</SceneMessage>
      )}

      {converted !== null && converted.state === encodedState && (
        <SceneMessage>
          This surface follows the shell you bred. Openings are closed and the laths are laid out anew.
          {converted.partial && ' Only its first mat is here, since a design has one surface.'}
        </SceneMessage>
      )}

      <ModeSwitch
        mode="configurator"
        shell={searchParams.get('shell')}
        state={encodedState}
        onLeave={() => {
          // The address follows edits with a delay; Back should return to the last one.
          if (encodedState && encodedState !== unreadableLinkState) window.history.replaceState(null, '', addressWith(encodedState));
        }}
      />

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
                referenceSurface={referenceSurface}
                setReferenceSurface={applySurface}
                startFrom={onStartFrom}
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
