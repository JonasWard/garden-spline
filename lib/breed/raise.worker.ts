import { fromCode } from './genes';
import { raise } from './mat';

export type RaiseRequest = { id: number; code: string };
export type RaiseResult = { id: number; code: string; works: boolean; position: Float64Array };

/** Raises shells away from the page, so looking around stays smooth. */
self.onmessage = ({ data: { id, code } }: MessageEvent<RaiseRequest>) => {
  const mats = raise(fromCode(code)!);
  const result: RaiseResult = { id, code, works: mats.works, position: mats.position };
  self.postMessage(result, { transfer: [mats.position.buffer] });
};
