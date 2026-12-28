import * as THREE from 'three';

import { RING, visibleLaths } from './laths';
import { groundHeight, type Mats, TIGHT_BEND } from './mat';

const WOOD = [new THREE.Color('#e8b56c'), new THREE.Color('#ffdfa6')] as const;
const RING_WOOD = new THREE.Color('#8a4b2a');
const TIGHT = new THREE.Color('#f07a24');
const TOO_TIGHT = new THREE.Color('#d1232a');
const MAX_LATHS = 9000;
/** Height of each layer above or below the middle of the shell (m). */
const LAYERS = [-0.022, 0.022, 0.066, 0.11, -0.07];
const FIELD = 90;

/** Repeatable scatter, so the garden looks the same on every visit. */
const scatter = (n: number): number => {
  const x = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return x - Math.floor(x);
};

const pathAt = (t: number): [number, number] => [-30 + t * 60, -9.5 + Math.sin(t * 5) * 1.6 - t * 2];

const sky = (): THREE.Texture => {
  const canvas = document.createElement('canvas');
  canvas.width = 2;
  canvas.height = 256;
  const context = canvas.getContext('2d')!;
  const fade = context.createLinearGradient(0, 0, 0, 256);
  [['0', '#5f86b8'], ['0.35', '#a9b9c9'], ['0.52', '#ffd9a8'], ['0.6', '#f6b98a'], ['1', '#7c8a5a']].forEach(([stop, colour]) =>
    fade.addColorStop(Number(stop), colour!)
  );
  context.fillStyle = fade;
  context.fillRect(0, 0, 2, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
};

const field = (garden: number): THREE.Mesh => {
  const geometry = new THREE.PlaneGeometry(FIELD * 2, FIELD * 2, 120, 120);
  const place = geometry.getAttribute('position');
  const colours: number[] = [];
  const [grass, dry, path] = [new THREE.Color('#4f7a3a'), new THREE.Color('#7c9447'), new THREE.Color('#cdb48c')];
  for (let k = 0; k < place.count; k++) {
    const [x, y] = [place.getX(k), place.getY(k)];
    const far = Math.max(0, Math.hypot(x, y) - 38);
    place.setZ(k, groundHeight(garden, x, y) + far * 0.12 * (1.3 + Math.sin(x * 0.07) * Math.cos(y * 0.06 + 1)) - 0.02);
    const [, py] = pathAt((x + 30) / 60);
    const colour = grass.clone().lerp(dry, 0.5 + 0.5 * Math.sin(x * 0.35 + Math.sin(y * 0.5)) * Math.cos(y * 0.3));
    if (Math.abs(x) < 45) colour.lerp(path, Math.max(0, 1 - Math.abs(y - py) / 1.3));
    colours.push(colour.r, colour.g, colour.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.receiveShadow = true;
  return mesh;
};

const instances = (
  geometry: THREE.BufferGeometry,
  colour: string,
  places: { at: THREE.Vector3; size: THREE.Vector3; turn?: number; tint?: number }[]
): THREE.InstancedMesh => {
  const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshLambertMaterial({ flatShading: true }), places.length);
  const matrix = new THREE.Matrix4();
  places.forEach(({ at, size, turn = 0, tint = 0 }, k) => {
    matrix.compose(at, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, turn)), size);
    mesh.setMatrixAt(k, matrix);
    mesh.setColorAt(k, new THREE.Color(colour).offsetHSL(tint * 0.05, 0, tint * 0.08));
  });
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
};

const plants = (garden: number): THREE.Object3D[] => {
  const on = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, groundHeight(garden, x, y) + z);
  const trees = Array.from({ length: 46 }, (_, n) => {
    const angle = scatter(n) * 2 * Math.PI;
    const distance = 17 + scatter(n + 100) * 24;
    return { x: Math.cos(angle) * distance, y: Math.sin(angle) * distance, height: 3.5 + scatter(n + 200) * 4.5, tint: scatter(n + 300) - 0.5 };
  }).filter(({ x, y }) => Math.abs(y - pathAt((x + 30) / 60)[1]) > 3);
  const tufts = Array.from({ length: 900 }, (_, n) => {
    const angle = scatter(n + 1000) * 2 * Math.PI;
    const distance = 2 + scatter(n + 2000) ** 0.7 * 30;
    return { x: Math.cos(angle) * distance, y: Math.sin(angle) * distance, n };
  }).filter(({ x, y }) => Math.abs(y - pathAt((x + 30) / 60)[1]) > 1.2);

  const trunk = new THREE.CylinderGeometry(0.5, 0.8, 1, 6).rotateX(Math.PI / 2);
  const crown = new THREE.IcosahedronGeometry(1, 1);
  const blade = new THREE.ConeGeometry(0.05, 0.4, 4).rotateX(Math.PI / 2);
  const bloom = new THREE.OctahedronGeometry(0.07);
  return [
    instances(trunk, '#6b4b36', trees.map(({ x, y, height }) => ({ at: on(x, y, height * 0.25), size: new THREE.Vector3(0.3, 0.3, height * 0.55) }))),
    instances(
      crown,
      '#5f8240',
      trees.flatMap(({ x, y, height, tint }, n) =>
        [0, 1, 2].map((part) => ({
          at: on(x + (scatter(n * 3 + part) - 0.5) * height * 0.3, y + (scatter(n * 5 + part) - 0.5) * height * 0.3, height * (0.55 + part * 0.17)),
          size: new THREE.Vector3(1, 1, 0.85).multiplyScalar(height * (0.3 - part * 0.055)),
          turn: part * 2 + n,
          tint
        }))
      )
    ),
    instances(blade, '#8ea653', tufts.map(({ x, y, n }) => ({ at: on(x, y, 0.15), size: new THREE.Vector3(1, 1, 0.6 + scatter(n) * 0.9), tint: scatter(n + 5) - 0.5 }))),
    ...['#f4efe2', '#e8638a', '#f2b53a'].map((colour, c) =>
      instances(bloom, colour, tufts.filter(({ n }) => n % 9 === c).map(({ x, y, n }) => ({ at: on(x + 0.1, y, 0.3 + scatter(n) * 0.15), size: new THREE.Vector3(1, 1, 1) })))
    )
  ];
};

/** Someone 1.75 m tall, for scale. */
const visitor = (garden: number): THREE.Group => {
  const group = new THREE.Group();
  const cloth = new THREE.MeshLambertMaterial({ color: '#2f4a6b' });
  const skin = new THREE.MeshLambertMaterial({ color: '#c98f6b' });
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, z: number) => {
    const part = new THREE.Mesh(geometry, material);
    part.position.set(x, 0, z);
    part.castShadow = true;
    group.add(part);
  };
  const limb = (radius: number, length: number) => new THREE.CapsuleGeometry(radius, length, 4, 8).rotateX(Math.PI / 2);
  add(new THREE.SphereGeometry(0.12, 12, 10), skin, 0, 1.63);
  add(limb(0.17, 0.4), cloth, 0, 1.12);
  add(limb(0.08, 0.7), cloth, -0.1, 0.43);
  add(limb(0.08, 0.7), cloth, 0.1, 0.43);
  const [x, y] = [-9.5, pathAt(20.5 / 60)[1] + 1];
  group.position.set(x, y, groundHeight(garden, x, y));
  return group;
};

/** One garden with one shell in it, drawn with plain three.js so the same scene serves the large view and the relatives. */
export class GardenScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(38, 1, 0.3, 260);
  private readonly scene = new THREE.Scene();
  private readonly laths: THREE.InstancedMesh;
  private readonly poles = new THREE.Group();
  private readonly gardens = new Map<number, THREE.Group>();
  private readonly pole = new THREE.MeshLambertMaterial({ color: '#4a3527' });

  constructor(canvas: HTMLCanvasElement, sharpShadows: boolean) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: !sharpShadows });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene.background = sky();
    this.scene.fog = new THREE.Fog('#d9c3a6', 35, 120);
    this.camera.up.set(0, 0, 1);

    this.scene.add(new THREE.HemisphereLight('#cfe0ff', '#8d8a4f', 1.5));
    const sun = new THREE.DirectionalLight('#ffd49a', 3.4);
    sun.position.set(-17, -13, 13);
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(sharpShadows ? 2048 : 512);
    Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 60 });
    sun.shadow.normalBias = 0.03;
    this.scene.add(sun);

    this.laths = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.75 }), MAX_LATHS);
    this.laths.castShadow = true;
    this.laths.receiveShadow = true;
    this.laths.frustumCulled = false;
    this.scene.add(this.laths, this.poles);
  }

  private showGarden(garden: number) {
    if (!this.gardens.has(garden)) {
      const group = new THREE.Group();
      group.add(field(garden), ...plants(garden), visitor(garden));
      this.gardens.set(garden, group);
      this.scene.add(group);
    }
    for (const [key, group] of this.gardens) group.visible = key === garden;
  }

  show(mats: Mats, showBends: boolean) {
    this.showGarden(mats.garden);
    const { position: P, normal, bend } = mats;
    const pieces = visibleLaths(mats);
    const [a, b, along, up, side] = Array.from({ length: 5 }, () => new THREE.Vector3()) as [
      THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3
    ];
    const matrix = new THREE.Matrix4();
    const colour = new THREE.Color();
    const middle = (into: THREE.Vector3, [p, q]: readonly [number, number]) =>
      into.set(P[3 * p]! + P[3 * q]!, P[3 * p + 1]! + P[3 * q + 1]!, P[3 * p + 2]! + P[3 * q + 2]!).multiplyScalar(0.5);
    const count = Math.min(pieces.length, MAX_LATHS);
    for (let n = 0; n < count; n++) {
      const { from, to, layer } = pieces[n]!;
      const [p, q] = [from[0], to[0]];
      middle(a, from);
      middle(b, to);
      up.fromArray(normal, 3 * p);
      along.subVectors(b, a);
      const length = along.length() || 1;
      along.divideScalar(length);
      side.crossVectors(up, along).normalize();
      up.crossVectors(along, side);
      a.add(b).multiplyScalar(0.5).addScaledVector(up, LAYERS[layer]!);
      matrix.makeBasis(along.multiplyScalar(length + 0.05), side.multiplyScalar(0.095), up.multiplyScalar(0.04)).setPosition(a);
      this.laths.setMatrixAt(n, matrix);
      const bent = showBends ? Math.max(bend[p]!, bend[q]!) / TIGHT_BEND : 0;
      if (layer === RING) colour.copy(RING_WOOD);
      else colour.copy(bent > 1.5 ? TOO_TIGHT : bent > 1 ? TIGHT : WOOD[(layer % 2) as 0 | 1]);
      this.laths.setColorAt(n, colour);
    }
    this.laths.count = count;
    this.laths.instanceMatrix.needsUpdate = true;
    if (this.laths.instanceColor) this.laths.instanceColor.needsUpdate = true;

    this.poles.clear();
    for (const k of mats.feet) {
      const [x, y, z] = [P[3 * k]!, P[3 * k + 1]!, P[3 * k + 2]!];
      const length = z - groundHeight(mats.garden, x, y);
      if (length < 0.15) continue;
      const pole = new THREE.Mesh(POLE, this.pole);
      pole.scale.set(1, 1, length);
      pole.position.set(x, y, z - length / 2);
      pole.castShadow = true;
      this.poles.add(pole);
    }
  }

  /** Looks at the shell from a direction, near enough to fill the view. */
  look(turn: number, tilt: number, { distance, height }: { distance: number; height: number }) {
    const target = new THREE.Vector3(0, 0, height);
    const eye = new THREE.Vector3(Math.cos(turn) * Math.cos(tilt), Math.sin(turn) * Math.cos(tilt), Math.sin(tilt));
    this.camera.position.copy(target).addScaledVector(eye, distance);
    this.camera.lookAt(target);
  }

  resize(width: number, height: number, ratio: number) {
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.scene.traverse((item) => {
      if (item instanceof THREE.Mesh) {
        item.geometry.dispose();
        (item.material as THREE.Material).dispose();
      }
    });
    this.renderer.dispose();
  }
}

const POLE = new THREE.CylinderGeometry(0.05, 0.05, 1, 8).rotateX(Math.PI / 2);
