/** Builds tiles away from the main thread, so the film never stutters while more of the city arrives. */
import { buildMesh } from './mesh';

const here = self as unknown as { onmessage: (e: MessageEvent<{ id: number; data: ArrayBuffer; size: number }>) => void; postMessage(m: unknown, give?: Transferable[]): void };
here.onmessage = ({ data: { id, data, size } }) => {
  try {
    const mesh = buildMesh(data, size);
    here.postMessage({ id, mesh }, [mesh.corners, mesh.faces.buffer, mesh.water.buffer, mesh.trees.buffer]);
  } catch (e) { here.postMessage({ id, error: String(e) }); }
};
