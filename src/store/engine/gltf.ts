import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

/** Opens the store's models. They're packed (scripts/shrink-models.mjs), so a plain GLTFLoader can't read them. */
export const gltfLoader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
