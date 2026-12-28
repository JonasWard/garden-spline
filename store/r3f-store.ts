import { create } from 'zustand';

export type ConstraintAxis = 'x' | 'y' | 'z';

type R3FStore = {
  enableOrbitConrol: boolean;
  setEnableOrbitConrol: (enableOrbitConrol: boolean) => void;
  showControlPoints: boolean;
  setShowControlPoints: (showControlPoints: boolean) => void;
  controlPointConstraint: ConstraintAxis;
  setControlPointConstraint: (controlPointConstraint: ConstraintAxis) => void;
  /** Index of the control point being edited. */
  selectedControlPoint: number | null;
  setSelectedControlPoint: (selectedControlPoint: number | null) => void;
};

export const useR3FStore = create<R3FStore>((set) => ({
  enableOrbitConrol: true,
  setEnableOrbitConrol: (enableOrbitConrol) => set({ enableOrbitConrol }),
  showControlPoints: false,
  setShowControlPoints: (showControlPoints) => set({ showControlPoints, selectedControlPoint: null }),
  controlPointConstraint: 'z',
  setControlPointConstraint: (controlPointConstraint) => set({ controlPointConstraint }),
  selectedControlPoint: null,
  setSelectedControlPoint: (selectedControlPoint) => set({ selectedControlPoint })
}));
