import { create } from 'zustand';

export type ConstraintAxis = 'x' | 'y' | 'z';
/** What can be dragged in the scene: a few guides that move the surface smoothly, or every control point. */
export type HandleMode = 'off' | 'guides' | 'points';

type R3FStore = {
  enableOrbitConrol: boolean;
  setEnableOrbitConrol: (enableOrbitConrol: boolean) => void;
  handles: HandleMode;
  setHandles: (handles: HandleMode) => void;
  /** Moves the guide on the opposite edge along. */
  mirrorGuides: boolean;
  setMirrorGuides: (mirrorGuides: boolean) => void;
  controlPointConstraint: ConstraintAxis;
  setControlPointConstraint: (controlPointConstraint: ConstraintAxis) => void;
  /** Index of the guide or control point being edited. */
  selectedControlPoint: number | null;
  setSelectedControlPoint: (selectedControlPoint: number | null) => void;
};

export const useR3FStore = create<R3FStore>((set) => ({
  enableOrbitConrol: true,
  setEnableOrbitConrol: (enableOrbitConrol) => set({ enableOrbitConrol }),
  handles: 'off',
  setHandles: (handles) => set({ handles, selectedControlPoint: null }),
  mirrorGuides: true,
  setMirrorGuides: (mirrorGuides) => set({ mirrorGuides }),
  controlPointConstraint: 'z',
  setControlPointConstraint: (controlPointConstraint) => set({ controlPointConstraint }),
  selectedControlPoint: null,
  setSelectedControlPoint: (selectedControlPoint) => set({ selectedControlPoint })
}));
