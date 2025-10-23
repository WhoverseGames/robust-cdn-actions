import { DownloadedVersion } from './types';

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
    private readonly token: string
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

      // For simplicity, upload all in one batch
      // In production, you'd want to batch by size
      await this.uploadBlobBatch(uploadId, missingFiles);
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
    files: Array<{ path: string; hash: string; data: Buffer }>
  ): Promise<void> {
    // Build batch data: [hash: 32 bytes][size: 4 bytes LE][data: <size> bytes]
    const chunks: Buffer[] = [];

    for (const file of files) {
      // Convert hex hash to bytes
      const hashBytes = Buffer.from(file.hash, 'hex');

      // File data is already compressed from source CDN
      const sizeBuffer = Buffer.alloc(4);
      sizeBuffer.writeUInt32LE(file.data.length, 0);

      chunks.push(hashBytes);
      chunks.push(sizeBuffer);
      chunks.push(file.data);
    }

    const batchData = Buffer.concat(chunks);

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
}
