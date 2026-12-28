import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const loader = new GLTFLoader();

export interface GlbLoadOptions {
  /** Target height (in meters) to auto-scale the loaded model */
  targetHeight?: number;
  /** Target length along Z (in meters) to auto-scale vehicles */
  targetLength?: number;
  /** Optional Y rotation offset in radians */
  rotationY?: number;
}

/**
 * Attempts to load an optional .glb model from /models/<filename>.
 * If the file does not exist (404), returns null gracefully so the
 * procedural fallback model stays visible without errors.
 */
export async function tryLoadGlbModel(
  filename: string,
  opts: GlbLoadOptions = {}
): Promise<THREE.Group | null> {
  const url = `/models/${filename}`;
  try {
    const head = await fetch(url, { method: 'HEAD' });
    if (!head.ok) return null;
    const contentType = head.headers.get('content-type') || '';
    if (contentType.includes('text/html')) return null;

    const gltf = await loader.loadAsync(url);
    const root = gltf.scene;

    // Enable shadows and PBR env intensity on every mesh
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });

    // Auto-normalize scale and sit cleanly on Y = 0
    const box = new THREE.Box3().setFromObject(root);
    const size = new THREE.Vector3();
    box.getSize(size);

    if (opts.targetHeight && size.y > 0.001) {
      const s = opts.targetHeight / size.y;
      root.scale.setScalar(s);
    } else if (opts.targetLength && size.z > 0.001) {
      const s = opts.targetLength / size.z;
      root.scale.setScalar(s);
    }

    // Recompute bounds after scaling and center X/Z, ground Y = 0
    const scaledBox = new THREE.Box3().setFromObject(root);
    const center = new THREE.Vector3();
    scaledBox.getCenter(center);
    root.position.set(-center.x, -scaledBox.min.y, -center.z);

    const wrapper = new THREE.Group();
    if (opts.rotationY) wrapper.rotation.y = opts.rotationY;
    wrapper.add(root);
    return wrapper;
  } catch {
    return null;
  }
}

