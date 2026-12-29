import * as THREE from 'three';

import { lathFor, stretch, STRETCH_LIMIT, THINNEST } from './build';
import { LAB_SHADER, surfaceBending } from './curvature';
import { chain, type Piece, RING, visibleLaths } from './laths';
import { type Mats, STEPS } from './mat';

const WOOD = ['#e8b56c', '#ffdfa6', '#e8b56c', '#ffdfa6', '#8a4b2a'].map((colour) => new THREE.Color(colour));
const TIGHT = new THREE.Color('#f07a24');
const TOO_TIGHT = new THREE.Color('#d1232a');
/** Height of each layer above or below the middle of the shell (m). */
const LAYERS = [-0.022, 0.022, 0.066, 0.11, -0.07];
const [WIDTH, THICKNESS, OVERHANG] = [0.095, 0.04, 0.05];

/** What the colours show: wood, where laths bend too tightly, or how the surface is curved. */
export type View = 'wood' | 'tight' | 'curvature';

/** Wood, except where the strip carries a bending: there the curvature colours, hardly shaded so they can be read. */
export const lathMaterial = (): THREE.Material => {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.75, vertexColors: true });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `attribute vec2 bending;\nvarying vec2 vBending;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvBending = bending;'
    );
    shader.fragmentShader = `varying vec2 vBending;\n${LAB_SHADER}\n${shader.fragmentShader}`.replace(
      '#include <opaque_fragment>',
      'if (vBending.x >= 0.0) outgoingLight = bendingColour(vBending) * mix(0.72, 1.0, abs(dot(normal, normalize(vViewPosition))));\n#include <opaque_fragment>'
    );
  };
  return material;
};

/** Every lath as one bent strip through all its crossings. */
export const lathGeometry = (mats: Mats, view: View): THREE.BufferGeometry => {
  const { position, normal, size } = mats;
  const tight = view === 'tight' ? stretch(mats, lathFor(mats) ?? THINNEST) : null;
  const pieces = visibleLaths(mats);
  /** Short straight parts between two crossings, enough to look bent; fewer while the shell is moving. */
  const parts = mats.steps < STEPS ? 2 : 5;
  const surface = view === 'curvature' ? surfaceBending(mats) : null;
  const [places, normals, colours, bendings, index]: number[][] = [[], [], [], [], []] as const;
  const mean = (values: ArrayLike<number>, [p, q]: Piece['from']) =>
    new THREE.Vector3().fromArray(values, 3 * p).add(new THREE.Vector3().fromArray(values, 3 * q)).multiplyScalar(0.5);
  const add = (place: THREE.Vector3, facing: THREE.Vector3, colour: THREE.Color, bending: number[]) => {
    places!.push(place.x, place.y, place.z);
    normals!.push(facing.x, facing.y, facing.z);
    colours!.push(colour.r, colour.g, colour.b);
    bendings!.push(...bending);
    return places!.length / 3 - 1;
  };

  const strip = (whole: Piece[], layer: number) => {
    const closed = layer === RING;
    const ends = [...(closed ? [] : [whole[0]!.from]), ...whole.map(({ to }) => to)];
    const ups = ends.map((end) => mean(normal, end).normalize());
    const points = ends.map((end, k) => mean(position, end).addScaledVector(ups[k]!, LAYERS[layer]! / size));
    if (!closed) {
      const last = points.length - 1;
      const [first, final] = [points[0]!.clone().sub(points[1]!), points[last]!.clone().sub(points[last - 1]!)];
      points[0]!.addScaledVector(first.normalize(), OVERHANG / size);
      points[last]!.addScaledVector(final.normalize(), OVERHANG / size);
    }
    const count = whole.length * parts;
    const line = new THREE.CatmullRomCurve3(points, closed, 'catmullrom').getPoints(count);

    /** Closes both ends; afterwards, since the corners along the strip have to follow each other. */
    const caps: [THREE.Vector3[], THREE.Vector3, THREE.Color, number[]][] = [];
    line.forEach((middle, k) => {
      const [before, after] = closed ? [line[(k + count - 1) % count]!, line[(k + 1) % count]!] : [line[k - 1] ?? middle, line[k + 1] ?? middle];
      const along = after.clone().sub(before).normalize();
      const [n, share] = [Math.floor(k / parts), (k % parts) / parts];
      const [here, next] = [n % ends.length, (n + 1) % ends.length];
      const side = ups[here]!.clone().lerp(ups[next]!, share).cross(along).normalize();
      const up = along.clone().cross(side);
      const bent = tight && !closed ? Math.max(...ends[share < 0.5 ? here : next]!.map((crossing) => tight[crossing]!)) / STRETCH_LIMIT : 0;
      const colour = bent <= 1 ? WOOD[layer]! : bent > 1.5 ? TOO_TIGHT : TIGHT;

      /** Rings aren't part of the surface; below zero they stay wood. */
      const bending = [0, 1].map((c) => {
        const [from, to] = [here, next].map((end) => ends[end]!.reduce((sum, crossing) => sum + (surface?.[2 * crossing + c] ?? 0) / 2, 0));
        return surface && !closed ? from! + (to! - from!) * share : -1;
      });

      const corner = (right: number, above: number) =>
        middle.clone().addScaledVector(side, (right * WIDTH) / 2 / size).addScaledVector(up, (above * THICKNESS) / 2 / size);
      const corners = [corner(-1, 1), corner(1, 1), corner(1, -1), corner(-1, -1)];
      [up, side, up.clone().negate(), side.clone().negate()].forEach((facing, face) => {
        const a = add(corners[face]!, facing, colour, bending);
        const b = add(corners[(face + 1) % 4]!, facing, colour, bending);
        if (k < count) index!.push(a, a + 8, b, b, a + 8, b + 8);
      });
      if (!closed && k === 0) caps.push([corners.reverse(), along.negate(), colour, bending]);
      if (!closed && k === count) caps.push([corners, along, colour, bending]);
    });
    for (const [corners, facing, colour, bending] of caps) {
      const [a, b, c, d] = corners.map((place) => add(place, facing, colour, bending)) as [number, number, number, number];
      index!.push(a, c, b, a, d, c);
    }
  };

  LAYERS.forEach((_, layer) => {
    for (const whole of chain(pieces.filter((piece) => piece.layer === layer))) strip(whole, layer);
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(places!, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals!, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours!, 3));
  geometry.setAttribute('bending', new THREE.Float32BufferAttribute(bendings!, 2));
  return geometry.setIndex(index!);
};
