import * as fs from 'fs';
import * as path from 'path';
import {
  PublishOptions,
  PublishResult,
  FileEntry,
  ProgressEvent
} from './types';
import { extractZipFiles } from './zip-extractor';
import { blake2bHash, hexToBytes } from './hash';
import { compressZstd } from './compression';
import { CDNClient } from './cdn-client';

export async function publishToRobustCDN(options: PublishOptions): Promise<PublishResult> {
  const {
    cdnUrl,
    forkName,
    publishToken,
    version,
    engineVersion,
    clientZipPath,
    serverBuilds,
    maxBatchSizeMB = 45,
    maxConcurrentUploads = 3,
    onProgress
  } = options;

  const emit = (event: ProgressEvent) => {
    if (onProgress) onProgress(event);
  };

  const client = new CDNClient(cdnUrl, forkName, publishToken);

  emit({ type: 'extract-start', zipPath: clientZipPath });
  const extractedFiles = await extractZipFiles(clientZipPath);
  emit({ type: 'extract-complete', fileCount: extractedFiles.length });

  emit({ type: 'hash-progress', current: 0, total: extractedFiles.length });
  const files: FileEntry[] = [];

  for (let i = 0; i < extractedFiles.length; i++) {
    const file = extractedFiles[i];
    const hash = blake2bHash(file.data);

    files.push({
      path: file.path,
      hash,
      size: file.data.length,
      data: file.data
    });

    if ((i + 1) % 100 === 0 || i === extractedFiles.length - 1) {
      emit({ type: 'hash-progress', current: i + 1, total: extractedFiles.length });
    }
  }

  emit({ type: 'hash-complete', fileCount: files.length });

  const startResponse = await client.startPublish({
    version,
    engineVersion,
    files: files.map(f => ({
      path: f.path,
      hash: f.hash,
      size: f.size
    })),
    serverBuilds: serverBuilds.map(sb => ({
      platform: sb.platform,
      fileName: path.basename(sb.path)
    }))
  });

  const { uploadId, missingHashes, totalFiles } = startResponse;

  emit({
    type: 'publish-start',
    totalFiles,
    missingFiles: missingHashes.length
  });

  let uploadedFiles = 0;

  if (missingHashes.length > 0) {
    const missingHashSet = new Set(missingHashes);
    const missingFiles = files.filter(f => missingHashSet.has(f.hash));

    const batches = await createBatches(missingFiles, maxBatchSizeMB * 1024 * 1024);

    const uploadBatch = async (batch: FileEntry[], batchNumber: number) => {
      const batchSizeMB = batch.reduce((sum, f) => sum + f.data.length, 0) / (1024 * 1024);

      emit({
        type: 'batch-upload-start',
        batchNumber,
        fileCount: batch.length,
        sizeMB: Math.round(batchSizeMB * 100) / 100
      });

      const batchData = await buildBlobBatch(batch);
      await client.uploadBlobBatch(uploadId, batchData);

      emit({ type: 'batch-upload-complete', batchNumber });

      return batch.length;
    };

    for (let i = 0; i < batches.length; i += maxConcurrentUploads) {
      const batchGroup = batches.slice(i, i + maxConcurrentUploads);
      const results = await Promise.all(
        batchGroup.map((batch, idx) => uploadBatch(batch, i + idx + 1))
      );
      uploadedFiles += results.reduce((sum, count) => sum + count, 0);
    }
  }

  for (const serverBuild of serverBuilds) {
    emit({ type: 'server-build-upload', platform: serverBuild.platform });

    const serverZipData = await fs.promises.readFile(serverBuild.path);
    await client.uploadServerBuild(uploadId, serverBuild.platform, serverZipData);
  }

  await client.finishPublish({ uploadId });

  const result: PublishResult = {
    uploadId,
    totalFiles,
    uploadedFiles,
    deduplicatedFiles: totalFiles - uploadedFiles
  };

  emit({ type: 'publish-complete', result });

  return result;
}

async function createBatches(files: FileEntry[], maxBatchSize: number): Promise<FileEntry[][]> {
  const batches: FileEntry[][] = [];
  let currentBatch: FileEntry[] = [];
  let currentBatchSize = 0;

  for (const file of files) {
    const compressedSize = (await compressZstd(file.data)).length;
    const entrySize = 32 + 4 + compressedSize;

    if (currentBatchSize + entrySize > maxBatchSize && currentBatch.length > 0) {
      batches.push(currentBatch);
      currentBatch = [];
      currentBatchSize = 0;
    }

    currentBatch.push(file);
    currentBatchSize += entrySize;
  }

  if (currentBatch.length > 0) {
    batches.push(currentBatch);
  }

  return batches;
}

async function buildBlobBatch(files: FileEntry[]): Promise<Buffer> {
  const chunks: Buffer[] = [];

  for (const file of files) {
    const hashBytes = hexToBytes(file.hash);
    const compressed = await compressZstd(file.data);
    const sizeBuffer = Buffer.alloc(4);
    sizeBuffer.writeUInt32LE(compressed.length, 0);

    chunks.push(hashBytes);
    chunks.push(sizeBuffer);
    chunks.push(compressed);
  }

  return Buffer.concat(chunks);
}
