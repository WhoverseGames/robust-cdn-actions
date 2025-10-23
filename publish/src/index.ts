import * as core from '@actions/core';
import * as fs from 'fs';
import * as path from 'path';
import { publishToRobustCDN } from './lib/publish';
import { ServerBuild } from './lib/types';

async function run() {
  try {
    const cdnUrl = core.getInput('cdn-url', { required: true });
    const forkName = core.getInput('fork-name', { required: true });
    const publishToken = core.getInput('publish-token', { required: true });
    const version = core.getInput('version', { required: true });
    const engineVersion = core.getInput('engine-version', { required: true });
    const filesDirectory = core.getInput('files-directory', { required: true });
    const maxBatchSizeMB = parseInt(core.getInput('max-batch-size') || '45', 10);
    const maxConcurrentUploads = parseInt(core.getInput('max-concurrent-uploads') || '3', 10);

    if (!fs.existsSync(filesDirectory)) {
      throw new Error(`Files directory not found: ${filesDirectory}`);
    }

    const clientZipPath = path.join(filesDirectory, 'SS14.Client.zip');
    if (!fs.existsSync(clientZipPath)) {
      throw new Error(`Client zip not found: ${clientZipPath}`);
    }

    const files = fs.readdirSync(filesDirectory);
    const serverBuilds: ServerBuild[] = files
      .filter(f => f.startsWith('SS14.Server_') && f.endsWith('.zip'))
      .map(f => {
        const match = f.match(/SS14\.Server_(.+)\.zip$/);
        if (!match) {
          throw new Error(`Invalid server build filename: ${f}`);
        }
        return {
          platform: match[1],
          path: path.join(filesDirectory, f)
        };
      });

    if (serverBuilds.length === 0) {
      throw new Error(`No server builds found in ${filesDirectory}`);
    }

    core.info(`Publishing ${forkName} version ${version} to ${cdnUrl}`);
    core.info(`Engine version: ${engineVersion}`);
    core.info(`Files directory: ${filesDirectory}`);
    core.info(`Client zip: ${clientZipPath}`);
    core.info(`Server builds: ${serverBuilds.length}`);

    const result = await publishToRobustCDN({
      cdnUrl,
      forkName,
      publishToken,
      version,
      engineVersion,
      clientZipPath,
      serverBuilds,
      maxBatchSizeMB,
      maxConcurrentUploads,
      onProgress: (event) => {
        switch (event.type) {
          case 'extract-start':
            core.info(`Extracting ${event.zipPath}...`);
            break;
          case 'extract-complete':
            core.info(`Extracted ${event.fileCount} files`);
            break;
          case 'hash-progress':
            if (event.current % 1000 === 0 || event.current === event.total) {
              core.info(`Hashing files: ${event.current}/${event.total}`);
            }
            break;
          case 'hash-complete':
            core.info(`Computed hashes for ${event.fileCount} files`);
            break;
          case 'publish-start':
            core.info(`Starting publish: ${event.totalFiles} total files, ${event.missingFiles} need upload`);
            break;
          case 'batch-upload-start':
            core.info(`Uploading batch ${event.batchNumber}: ${event.fileCount} files (${event.sizeMB} MB)`);
            break;
          case 'batch-upload-complete':
            core.info(`Batch ${event.batchNumber} uploaded successfully`);
            break;
          case 'server-build-upload':
            core.info(`Uploading server build for ${event.platform}...`);
            break;
          case 'publish-complete':
            core.info('Publish completed successfully!');
            break;
        }
      }
    });

    core.setOutput('upload-id', result.uploadId);
    core.setOutput('total-files', result.totalFiles.toString());
    core.setOutput('uploaded-files', result.uploadedFiles.toString());
    core.setOutput('deduplicated-files', result.deduplicatedFiles.toString());

    core.info(`Upload ID: ${result.uploadId}`);
    core.info(`Total files: ${result.totalFiles}`);
    core.info(`Uploaded: ${result.uploadedFiles}`);
    core.info(`Deduplicated: ${result.deduplicatedFiles}`);

  } catch (error) {
    if (error instanceof Error) {
      core.setFailed(error.message);
    } else {
      core.setFailed(String(error));
    }
  }
}

run();
