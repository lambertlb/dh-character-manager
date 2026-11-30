import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { prepareNativeTestRun } from './nativeSourceInputs.mjs';
import { checkNativePack } from '../tools/native_pack.mjs';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const files = ['tests/tooling/NativePack.test.mjs', 'tests/distribution/stageDistribution.test.ts'];
let inputs;
try {
  inputs = await prepareNativeTestRun(root, files);
  console.log(JSON.stringify(await checkNativePack({ root, workRoot: inputs.workRoot }), null, 2));
  process.exitCode = spawnSync(process.execPath, ['--test', ...files], { cwd: root, stdio: 'inherit', env: inputs.env }).status ?? 1;
} catch (error) { console.error(error); process.exitCode = 1; }
finally { await inputs?.dispose(); }
