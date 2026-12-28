'use client';

import { Line } from '@react-three/drei';
import { type ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import { useCallback, useEffect, useRef, useState } from 'react';
import { type Camera, type Group, OrthographicCamera, PerspectiveCamera, type Ray, Vector3 } from 'three';

import { infiniteLineIntersection } from '@/lib/components/logic/geometry/line3d';
import { type ConstraintAxis, useR3FStore } from '@/store/r3f-store';

const HANDLE_RADIUS_PX = 5;
const SELECTED_RADIUS_PX = 8;
/** A finger needs a 44 px target; a mouse should not grab a point it is only near. */
const TOUCH_RADIUS_PX = 22;
const MOUSE_RADIUS_PX = 10;
const GUIDE_LINE_HALF_LENGTH = 400;

const AXIS: Record<ConstraintAxis, Vector3> = {
  x: new Vector3(1, 0, 0),
  y: new Vector3(0, 1, 0),
  z: new Vector3(0, 0, 1)
};

const TMP = { point: new Vector3(), camera: new Vector3() };

type Drag = {
  pointerId: number;
  index: number;
  axis: ConstraintAxis;
  startPositions: Vector3[];
  startWorld: Vector3;
  axisWorld: Vector3;
  /** Where along the axis the pointer grabbed, so the point does not jump to the finger. */
  grabbedAt: number;
};

/** World size of one screen pixel at `point`. */
const worldPerPixel = (point: Vector3, camera: Camera, viewportHeight: number): number => {
  if (camera instanceof PerspectiveCamera) {
    const distance = point.distanceTo(camera.getWorldPosition(TMP.camera));
    return (2 * distance * Math.tan((camera.fov * Math.PI) / 360)) / viewportHeight;
  }
  if (camera instanceof OrthographicCamera) return (camera.top - camera.bottom) / camera.zoom / viewportHeight;
  return 1;
};

const Handle: React.FC<{ index: number; position: Vector3; selected: boolean }> = ({ index, position, selected }) => {
  const ref = useRef<Group>(null);

  useFrame(({ camera, size }) => {
    ref.current?.scale.setScalar(worldPerPixel(ref.current.getWorldPosition(TMP.point), camera, size.height));
  });

  return (
    <group ref={ref} position={position}>
      <mesh>
        <sphereGeometry args={[selected ? SELECTED_RADIUS_PX : HANDLE_RADIUS_PX, 20, 20]} />
        <meshStandardMaterial color={selected ? '#ff8a3d' : '#fbf0df'} metalness={0.15} roughness={0.55} />
      </mesh>
      <mesh visible={false} userData={{ controlPoint: index }}>
        <sphereGeometry args={[TOUCH_RADIUS_PX, 12, 12]} />
      </mesh>
    </group>
  );
};

/** The point whose centre is nearest to the pointer: touch areas of neighbouring points overlap. */
const pickPoint = (e: ThreeEvent<PointerEvent>): { index: number; world: Vector3 } | null => {
  const reach = e.nativeEvent.pointerType === 'mouse' ? MOUSE_RADIUS_PX : TOUCH_RADIUS_PX;
  let nearest: { index: number; world: Vector3 } | null = null;
  let nearestPx = reach;
  for (const { object } of e.intersections) {
    const index: unknown = object.userData.controlPoint;
    if (typeof index !== 'number') continue;
    const world = object.getWorldPosition(new Vector3());
    const px = e.ray.distanceToPoint(world) / object.getWorldScale(TMP.point).x;
    if (px > nearestPx) continue;
    nearest = { index, world };
    nearestPx = px;
  }
  return nearest;
};

const positionOnAxis = (origin: Vector3, direction: Vector3, ray: Ray): number | null =>
  infiniteLineIntersection({ origin, direction }, ray)?.[0] ?? null;

export const ControlPoints: React.FC<{
  positions: Vector3[];
  /** `from` is the same array for a whole drag; a cancelled drag reports it unchanged. */
  onChange: (positions: Vector3[], from: Vector3[]) => void;
  /** Report every step of a drag; when false only the final position is reported. */
  live?: boolean;
}> = ({ positions, onChange, live = true }) => {
  const groupRef = useRef<Group>(null);
  const drag = useRef<Drag | null>(null);
  const frame = useRef(0);
  const latest = useRef({ positions, onChange, live });
  latest.current = { positions, onChange, live };

  const controls = useThree((s) => s.controls) as { enabled: boolean } | null;
  const axis = useR3FStore((s) => s.controlPointConstraint);
  const selected = useR3FStore((s) => s.selectedControlPoint);
  const setSelected = useR3FStore((s) => s.setSelectedControlPoint);
  const setEnableOrbitConrol = useR3FStore((s) => s.setEnableOrbitConrol);

  const [preview, setPreview] = useState<Vector3[] | null>(null);
  const previewRef = useRef<Vector3[] | null>(null);
  const shown = (live ? null : preview) ?? positions;

  const stopListening = useRef<() => void>(() => {});

  const finishDrag = useCallback(
    (keep: boolean) => {
      const d = drag.current;
      if (!d) return;
      drag.current = null;
      stopListening.current();
      cancelAnimationFrame(frame.current);
      if (keep) {
        if (previewRef.current) latest.current.onChange(previewRef.current, d.startPositions);
      } else if (latest.current.live && previewRef.current) {
        latest.current.onChange(d.startPositions, d.startPositions);
      }
      previewRef.current = null;
      setPreview(null);
      setEnableOrbitConrol(true);
    },
    [setEnableOrbitConrol]
  );

  /**
   * On window: a cancelled touch is not reported by the scene, and the pointer may end anywhere.
   * Attached at once rather than in an effect, because a quick tap can end before the next render.
   */
  const listenForEnd = (pointerId: number) => {
    const listeners = new AbortController();
    const { signal } = listeners;
    const end = (keep: boolean) => (e: PointerEvent) => {
      if (e.pointerId === pointerId) finishDrag(keep);
    };
    window.addEventListener('pointerup', end(true), { signal });
    window.addEventListener('pointercancel', end(false), { signal });
    window.addEventListener('keydown', (e) => e.key === 'Escape' && finishDrag(false), { signal });
    stopListening.current = () => listeners.abort();
  };

  const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (drag.current || e.button !== 0 || !groupRef.current) return;
    const picked = pickPoint(e);
    if (!picked) return;
    e.stopPropagation();

    const axisWorld = AXIS[axis].clone().transformDirection(groupRef.current.matrixWorld);
    drag.current = {
      pointerId: e.pointerId,
      index: picked.index,
      axis,
      startPositions: positions,
      startWorld: picked.world,
      axisWorld,
      grabbedAt: positionOnAxis(picked.world, axisWorld, e.ray) ?? 0
    };
    // Directly as well as through the store: orbiting must be off before this same event reaches it.
    if (controls) controls.enabled = false;
    setEnableOrbitConrol(false);
    setSelected(picked.index);
    listenForEnd(e.pointerId);
    (e.target as Element).setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: ThreeEvent<PointerEvent>) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    e.stopPropagation();
    const at = positionOnAxis(d.startWorld, d.axisWorld, e.ray);
    if (at === null) return;

    const next = d.startPositions.map((p) => p.clone());
    next[d.index]![d.axis] += at - d.grabbedAt;
    previewRef.current = next;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      setPreview(next);
      if (latest.current.live) latest.current.onChange(next, d.startPositions);
    });
  };

  useEffect(
    () => () => {
      stopListening.current();
      cancelAnimationFrame(frame.current);
      setEnableOrbitConrol(true);
    },
    [setEnableOrbitConrol]
  );

  const selectedPosition = selected === null ? undefined : shown[selected];

  return (
    <group
      ref={groupRef}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerMissed={() => setSelected(null)}
    >
      {selectedPosition && (
        <Line
          points={[-1, 1].map((side) => selectedPosition.clone().addScaledVector(AXIS[axis], side * GUIDE_LINE_HALF_LENGTH))}
          color="#f3d5a3"
          lineWidth={1}
          depthTest={false}
          renderOrder={10}
          opacity={0.5}
          transparent
        />
      )}
      {shown.map((position, index) => (
        <Handle key={index} index={index} position={position} selected={index === selected} />
      ))}
    </group>
  );
};
