import { parentPort, workerData } from 'node:worker_threads';
import { extractTextFromPdfBuffer } from '../documents/pdf-intelligence.service.js';

parentPort?.postMessage(
  extractTextFromPdfBuffer(
    Buffer.from(workerData as Uint8Array),
    8 * 1024 * 1024,
  ),
);
