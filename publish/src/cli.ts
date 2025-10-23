#!/usr/bin/env node

import { Command } from 'commander';
import * as fs from 'fs';
import * as path from 'path';
import { publishToRobustCDN } from './lib/publish';
import { ServerBuild } from './lib/types';

const program = new Command();

program
  .name('robust-cdn-publish')
  .description('Publish SS14 builds to Robust.CDN')
  .version('1.0.0');

program
  .command('publish')
  .description('Publish a new build to Robust.CDN')
  .requiredOption('--cdn-url <url>', 'CDN base URL (e.g., https://cdn.example.com)')
  .requiredOption('--fork <name>', 'Fork identifier (e.g., quantum-blue)')
  .requiredOption('--token <token>', 'CDN publish token')
  .requiredOption('--version <hash>', 'Git commit hash')
  .requiredOption('--engine-version <version>', 'SS14 engine version (e.g., 0.115.0.0)')
  .requiredOption('--files-dir <path>', 'Directory containing SS14.Client.zip and SS14.Server_*.zip files')
  .option('--max-batch-size <mb>', 'Maximum batch size in MB', '45')
  .option('--max-concurrent <count>', 'Maximum concurrent uploads', '3')
  .option('--json', 'Output result as JSON')
  .action(async (options) => {
    try {
      if (!fs.existsSync(options.filesDir)) {
        console.error(`Error: Files directory not found: ${options.filesDir}`);
        process.exit(1);
      }

      const clientZipPath = path.join(options.filesDir, 'SS14.Client.zip');
      if (!fs.existsSync(clientZipPath)) {
        console.error(`Error: Client zip not found: ${clientZipPath}`);
        process.exit(1);
      }

      const files = fs.readdirSync(options.filesDir);
      const serverBuilds: ServerBuild[] = files
        .filter(f => f.startsWith('SS14.Server_') && f.endsWith('.zip'))
        .map(f => {
          const match = f.match(/SS14\.Server_(.+)\.zip$/);
          if (!match) {
            throw new Error(`Invalid server build filename: ${f}`);
          }
          return {
            platform: match[1],
            path: path.join(options.filesDir, f)
          };
        });

      if (serverBuilds.length === 0) {
        console.error(`Error: No server builds found in ${options.filesDir}`);
        console.error('Expected files matching pattern: SS14.Server_*.zip');
        process.exit(1);
      }

      if (!options.json) {
        console.log(`Found ${serverBuilds.length} server builds:`);
        serverBuilds.forEach(b => console.log(`  - ${b.platform}`));
        console.log('');
      }

      const result = await publishToRobustCDN({
        cdnUrl: options.cdnUrl,
        forkName: options.fork,
        publishToken: options.token,
        version: options.version,
        engineVersion: options.engineVersion,
        clientZipPath,
        serverBuilds,
        maxBatchSizeMB: parseInt(options.maxBatchSize, 10),
        maxConcurrentUploads: parseInt(options.maxConcurrent, 10),
        onProgress: options.json ? undefined : (event) => {
          switch (event.type) {
            case 'extract-start':
              console.log(`Extracting ${event.zipPath}...`);
              break;
            case 'extract-complete':
              console.log(`✓ Extracted ${event.fileCount} files`);
              break;
            case 'hash-progress':
              if (event.current % 1000 === 0 || event.current === event.total) {
                process.stdout.write(`\rHashing files: ${event.current}/${event.total}`);
                if (event.current === event.total) process.stdout.write('\n');
              }
              break;
            case 'hash-complete':
              console.log(`✓ Computed hashes for ${event.fileCount} files`);
              break;
            case 'publish-start':
              console.log(`Starting publish: ${event.totalFiles} total files`);
              console.log(`  - Files to upload: ${event.missingFiles}`);
              console.log(`  - Deduplicated: ${event.totalFiles - event.missingFiles}`);
              break;
            case 'batch-upload-start':
              process.stdout.write(`Uploading batch ${event.batchNumber}: ${event.fileCount} files (${event.sizeMB} MB)...`);
              break;
            case 'batch-upload-complete':
              console.log(' ✓');
              break;
            case 'server-build-upload':
              process.stdout.write(`Uploading server build for ${event.platform}...`);
              break;
            case 'publish-complete':
              console.log('\n✓ Publish completed successfully!');
              break;
          }
        }
      });

      if (options.json) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        console.log('\nResults:');
        console.log(`  Upload ID: ${result.uploadId}`);
        console.log(`  Total files: ${result.totalFiles}`);
        console.log(`  Uploaded: ${result.uploadedFiles}`);
        console.log(`  Deduplicated: ${result.deduplicatedFiles}`);
      }

    } catch (error) {
      if (options.json) {
        console.error(JSON.stringify({ error: String(error) }));
      } else {
        console.error(`\nError: ${error}`);
      }
      process.exit(1);
    }
  });

program.parse();
