import { copyFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const destination = new URL('../public/pose/runtime/', import.meta.url);
await mkdir(destination, { recursive: true });
for (const name of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) {
  await copyFile(require.resolve('@mediapipe/tasks-vision/' + name), new URL(name, destination));
}
