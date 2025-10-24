import * as fs from 'fs';
import * as path from 'path';
import {
  PublishOptions,
  PublishResult,
  FileEntry,
  ProgressEvent
} from './types';
import { extractZipFiles } from './zip-extractor';
import { blake2bHash } from './hash';
import { compressZstd } from './compression';
import { CDNClient } from './cdn-client';
import { buildBlobBatch, createBatches as createBinaryBatches, BlobEntry } from '@robust-cdn-actions/shared';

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

    // Convert to BlobEntry format with compression
    const blobs: BlobEntry[] = await Promise.all(
      missingFiles.map(async (file) => {
        const compressed = await compressZstd(file.data);
        return {
          hash: file.hash,
          data: compressed,
          uncompressedSize: file.size,
          compressedSize: compressed.length
        };
      })
    );

    const batches = createBinaryBatches(blobs, maxBatchSizeMB * 1024 * 1024);

    const uploadBatch = async (batch: BlobEntry[], batchNumber: number) => {
      const batchSizeBytes = batch.reduce((sum, b) => sum + 32 + 4 + 4 + b.data.length, 0);
      const batchSizeMB = Math.round((batchSizeBytes / (1024 * 1024)) * 100) / 100;

      emit({
        type: 'batch-upload-start',
        batchNumber,
        fileCount: batch.length,
        sizeMB: batchSizeMB
      });

      const batchData = buildBlobBatch(batch);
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

// Binary protocol utilities now in shared library
