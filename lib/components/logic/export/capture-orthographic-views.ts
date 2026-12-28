import { Box3, Color, OrthographicCamera, Scene, Vector2, Vector3, type WebGLRenderer } from 'three';

import { CONFIGURATOR_WORLD_MATRIX, worldBoxFromLocalBox } from '../view/fit-camera-to-box';

export type OrthographicViewId = 'top' | 'front' | 'left';

export type OrthographicViewCaptures = Record<OrthographicViewId, string>;

/** Image size of each view; the PDF places the images at the same proportions. */
export const CAPTURE_SIZE = { width: 1200, height: 900 };

const VIEWS: OrthographicViewId[] = ['top', 'front', 'left'];

/** Free space around the structure, as a share of its size. */
const MARGIN = 0.18;

const VIEW_EYE: Record<OrthographicViewId, Vector3> = {
  top: new Vector3(0, 1, 0),
  front: new Vector3(0, 0, 1),
  left: new Vector3(-1, 0, 0)
};

/** Top uses the direction away from the front viewer, so left and right agree between Top and Front. */
const VIEW_UP: Record<OrthographicViewId, Vector3> = {
  top: new Vector3(0, 0, -1),
  front: new Vector3(0, 1, 0),
  left: new Vector3(0, 1, 0)
};

/** One camera per view, all at the same scale and without distortion at the given aspect ratio. */
export const createOrthographicViewCameras = (
  localBox: Box3,
  aspect: number
): Record<OrthographicViewId, OrthographicCamera> => {
  const worldBox = worldBoxFromLocalBox(localBox, CONFIGURATOR_WORLD_MATRIX);
  const center = worldBox.getCenter(new Vector3());
  const { x: width, y: height, z: depth } = worldBox.getSize(new Vector3());
  const distance = Math.max(Math.hypot(width, height, depth) * 2, 8);

  const widest = Math.max(width, depth);
  const tallest = Math.max(height, depth);
  const halfHeight = (Math.max(tallest, widest / aspect, 0.01) * (1 + MARGIN)) / 2;

  const cameras = {} as Record<OrthographicViewId, OrthographicCamera>;
  for (const view of VIEWS) {
    const camera = new OrthographicCamera(-halfHeight * aspect, halfHeight * aspect, halfHeight, -halfHeight, 0.1, distance * 2);
    camera.position.copy(center).addScaledVector(VIEW_EYE[view], distance);
    camera.up.copy(VIEW_UP[view]);
    camera.lookAt(center);
    camera.updateMatrixWorld();
    cameras[view] = camera;
  }
  return cameras;
};

/** Render top / front / left orthographic screenshots (world space, white background). */
export const captureOrthographicViews = (
  gl: WebGLRenderer,
  scene: Scene,
  localBox: Box3
): OrthographicViewCaptures => {
  const { width, height } = CAPTURE_SIZE;
  const cameras = createOrthographicViewCameras(localBox, width / height);
  const prevSize = new Vector2();
  gl.getSize(prevSize);
  const prevPixelRatio = gl.getPixelRatio();
  const prevBackground = scene.background;
  const prevClear = new Color();
  gl.getClearColor(prevClear);
  const prevClearAlpha = gl.getClearAlpha();

  gl.setPixelRatio(1);
  gl.setSize(width, height, false);
  scene.background = new Color(0xffffff);
  gl.setClearColor(0xffffff, 1);

  const out = {} as OrthographicViewCaptures;

  try {
    for (const view of VIEWS) {
      gl.render(scene, cameras[view]);
      out[view] = gl.domElement.toDataURL('image/png');
    }
  } finally {
    gl.setPixelRatio(prevPixelRatio);
    gl.setSize(prevSize.x, prevSize.y, false);
    scene.background = prevBackground;
    gl.setClearColor(prevClear, prevClearAlpha);
  }

  return out;
};
