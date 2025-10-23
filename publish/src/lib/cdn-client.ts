import {
  StartPublishRequest,
  StartPublishResponse,
  BlobBatchResponse,
  ServerBuildResponse,
  FinishPublishRequest,
  FinishPublishResponse
} from './types';

export class CDNClient {
  constructor(
    private readonly baseUrl: string,
    private readonly forkName: string,
    private readonly token: string
  ) {}

  async startPublish(request: StartPublishRequest): Promise<StartPublishResponse> {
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

  async uploadBlobBatch(uploadId: string, batchData: Buffer): Promise<BlobBatchResponse> {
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

    return await response.json();
  }

  async uploadServerBuild(
    uploadId: string,
    platform: string,
    zipData: Buffer
  ): Promise<ServerBuildResponse> {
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

    return await response.json();
  }

  async finishPublish(request: FinishPublishRequest): Promise<FinishPublishResponse> {
    const response = await fetch(`${this.baseUrl}/fork/${this.forkName}/publish/finish`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.token}`
      },
      body: JSON.stringify(request)
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Failed to finish publish: ${response.status} ${errorText}`);
    }

    return await response.json();
  }
}
