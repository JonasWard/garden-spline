import { judge, type Verdict } from './build';
import { fromCode } from './genes';
import { raise } from './mat';

/** `goal`: how much may be missing before the check for building gives up; `null` for no check. */
export type RaiseRequest = { id: number; code: string; goal: number | null };
export type RaiseResult = { id: number; code: string; works: boolean; position: Float64Array; verdict: Verdict | null };

/** Raises shells away from the page, so looking around stays smooth. */
self.onmessage = ({ data: { id, code, goal } }: MessageEvent<RaiseRequest>) => {
  const mats = raise(fromCode(code)!);
  const { works, position } = mats;
  const result: RaiseResult = { id, code, works, position, verdict: goal !== null && works ? judge(mats, goal) : null };
  self.postMessage(result, { transfer: [position.buffer] });
};
