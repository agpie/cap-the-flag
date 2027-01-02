/** Builds tiles away from the main thread, so the film never stutters while more of the city arrives. */
import { buildMesh } from './mesh';

const here = self as unknown as { onmessage: (e: MessageEvent<{ id: number; data: ArrayBuffer; size: number; plots: number[] }>) => void; postMessage(m: unknown, give?: Transferable[]): void };
here.onmessage = ({ data: { id, data, size, plots } }) => {
  try {
    const mesh = buildMesh(data, size, plots);
    here.postMessage({ id, mesh }, [mesh.corners, mesh.faces.buffer, mesh.water.buffer, mesh.trees.buffer, mesh.heights.buffer, mesh.walls.buffer, mesh.grass.buffer, ...mesh.roads.map((r) => r.line.buffer)]);
  } catch (e) { here.postMessage({ id, error: String(e) }); }
};
