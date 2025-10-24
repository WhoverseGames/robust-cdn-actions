import { DownloadedVersion } from './types';
import { buildBlobBatch, createBatches as createBinaryBatches, BlobEntry } from '@robust-cdn-actions/shared';

interface StartPublishRequest {
  version: string;
  engineVersion: string;
  files: Array<{
    path: string;
    hash: string;
    size: number;
  }>;
  serverBuilds: Array<{
    platform: string;
    fileName: string;
  }>;
}

interface StartPublishResponse {
  uploadId: string;
  missingHashes: string[];
  totalFiles: number;
}

export class TargetCDNClient {
  constructor(
    private readonly baseUrl: string,
    private readonly forkName: string,
    private readonly token: string,
    private readonly onProgress?: (event: any) => void
  ) {}

  async uploadVersion(downloadedVersion: DownloadedVersion): Promise<{
    uploaded: number;
    deduplicated: number;
  }> {
    // Start publish
    const startResponse = await this.startPublish({
      version: downloadedVersion.version,
      engineVersion: downloadedVersion.engineVersion,
      files: downloadedVersion.clientFiles.map(f => ({
        path: f.path,
        hash: f.hash,
        size: f.data.length
      })),
      serverBuilds: downloadedVersion.serverBuilds.map(sb => ({
        platform: sb.platform,
        fileName: `SS14.Server_${sb.platform}.zip`
      }))
    });

    const { uploadId, missingHashes, totalFiles } = startResponse;

    // Upload missing files
    if (missingHashes.length > 0) {
      const missingHashSet = new Set(missingHashes);
      const missingFiles = downloadedVersion.clientFiles.filter(f =>
        missingHashSet.has(f.hash)
      );

      // Convert to BlobEntry format
      const blobs: BlobEntry[] = missingFiles.map(f => ({
        hash: f.hash,
        data: f.data,
        uncompressedSize: f.uncompressedSize,
        compressedSize: f.compressedSize
      }));

      // Batch files by size (max 50 MB per batch)
      const batches = createBinaryBatches(blobs, 50 * 1024 * 1024);

      if (this.onProgress) {
        this.onProgress({
          type: 'upload-start',
          version: downloadedVersion.version,
          totalBatches: batches.length
        });
      }

      for (let i = 0; i < batches.length; i++) {
        const batch = batches[i];
        const batchSizeBytes = batch.reduce((sum, b) => sum + 32 + 4 + 4 + b.data.length, 0);
        const batchSizeMB = Math.round((batchSizeBytes / (1024 * 1024)) * 100) / 100;

        if (this.onProgress) {
          this.onProgress({
            type: 'upload-batch',
            version: downloadedVersion.version,
            batchNumber: i + 1,
            totalBatches: batches.length,
            fileCount: batch.length,
            sizeMB: batchSizeMB
          });
        }

        await this.uploadBlobBatch(uploadId, batch);
      }
    }

    // Upload server builds
    for (const serverBuild of downloadedVersion.serverBuilds) {
      await this.uploadServerBuild(uploadId, serverBuild.platform, serverBuild.data);
    }

    // Finish publish
    await this.finishPublish(uploadId);

    return {
      uploaded: missingHashes.length,
      deduplicated: totalFiles - missingHashes.length
    };
  }

  private async startPublish(request: StartPublishRequest): Promise<StartPublishResponse> {
    const response = await fetch(`${this.baseUrl}/fork/${this.forkName}/publish/start`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.token}`
      },
      body: JSON.stringify(request)
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Failed to start publish: ${response.status} ${errorText}`);
    }

    return await response.json();
  }

  private async uploadBlobBatch(
    uploadId: string,
    blobs: BlobEntry[]
  ): Promise<void> {
    // Build batch data using shared binary protocol utilities
    const batchData = buildBlobBatch(blobs);

    const response = await fetch(`${this.baseUrl}/fork/${this.forkName}/publish/blob-batch`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'Authorization': `Bearer ${this.token}`,
        'X-Upload-Id': uploadId
      },
      body: batchData
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Failed to upload blob batch: ${response.status} ${errorText}`);
    }
  }

  private async uploadServerBuild(
    uploadId: string,
    platform: string,
    zipData: Buffer
  ): Promise<void> {
    const response = await fetch(`${this.baseUrl}/fork/${this.forkName}/publish/server-build`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'Authorization': `Bearer ${this.token}`,
        'X-Upload-Id': uploadId,
        'X-Platform': platform
      },
      body: zipData
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Failed to upload server build: ${response.status} ${errorText}`);
    }
  }

  private async finishPublish(uploadId: string): Promise<void> {
    const response = await fetch(`${this.baseUrl}/fork/${this.forkName}/publish/finish`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.token}`
      },
      body: JSON.stringify({ uploadId })
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Failed to finish publish: ${response.status} ${errorText}`);
    }
  }

  // Batching logic now in shared library
}
