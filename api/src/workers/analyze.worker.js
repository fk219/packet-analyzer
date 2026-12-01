import { parentPort, workerData } from 'node:worker_threads';
import { readFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { parsePcap } from '../pcap.js';

const { filePath, filename, rules } = workerData;

try {
  const buffer = await readFile(filePath);
  const started = performance.now();
  const result = parsePcap(buffer, {
    filename,
    rules,
    onProgress: (progress) => parentPort.postMessage({ type: 'progress', ...progress })
  });

  parentPort.postMessage({
    type: 'done',
    result,
    parseMs: Math.round(performance.now() - started)
  });
} catch (error) {
  parentPort.postMessage({
    type: 'error',
    message: error instanceof Error ? error.message : 'Capture parsing failed'
  });
}
