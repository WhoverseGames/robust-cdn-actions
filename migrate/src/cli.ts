#!/usr/bin/env node

import { Command } from 'commander';
import { migrateCDN } from './lib/migrate';
import { VersionFilter } from './lib/types';

const program = new Command();

program
  .name('robust-cdn-migrate')
  .description('Migrate SS14 builds between Robust CDN instances')
  .version('1.0.0');

program
  .command('migrate')
  .description('Migrate builds from source CDN to target CDN')
  .requiredOption('--source-cdn <url>', 'Source CDN URL (e.g., https://old-cdn.example.com)')
  .requiredOption('--source-fork <name>', 'Source fork name')
  .requiredOption('--target-cdn <url>', 'Target CDN URL (e.g., https://new-cdn.example.com)')
  .requiredOption('--target-fork <name>', 'Target fork name')
  .requiredOption('--target-token <token>', 'Target CDN publish token')
  .option('--all', 'Migrate all versions')
  .option('--last <n>', 'Migrate last N versions', parseInt)
  .option('--versions <versions>', 'Migrate specific versions (comma-separated hashes)')
  .option('--dry-run', 'Show what would be migrated without uploading')
  .option('--json', 'Output result as JSON')
  .action(async (options) => {
    try {
      // Validate version filter options
      const filterOptions = [options.all, options.last, options.versions].filter(Boolean);
      if (filterOptions.length === 0) {
        console.error('Error: Must specify one of --all, --last, or --versions');
        process.exit(1);
      }
      if (filterOptions.length > 1) {
        console.error('Error: Cannot specify multiple version filters');
        process.exit(1);
      }

      // Build version filter
      let versionFilter: VersionFilter;
      if (options.all) {
        versionFilter = { type: 'all' };
      } else if (options.last) {
        versionFilter = { type: 'last', count: options.last };
      } else if (options.versions) {
        const versions = options.versions.split(',').map((v: string) => v.trim());
        versionFilter = { type: 'specific', versions };
      } else {
        throw new Error('Invalid version filter');
      }

      if (options.dryRun && !options.json) {
        console.log('DRY RUN MODE - No data will be uploaded\n');
      }

      const result = await migrateCDN({
        sourceCdnUrl: options.sourceCdn,
        sourceForkName: options.sourceFork,
        targetCdnUrl: options.targetCdn,
        targetForkName: options.targetFork,
        targetPublishToken: options.targetToken,
        versionFilter,
        dryRun: options.dryRun,
        onProgress: options.json ? undefined : (event) => {
          switch (event.type) {
            case 'fetch-manifest':
              console.log('Fetching source CDN manifest...');
              break;
            case 'manifest-fetched':
              console.log(`Found ${event.totalVersions} total versions`);
              console.log(`Selected ${event.selectedVersions} versions for migration\n`);
              break;
            case 'version-start':
              console.log(`[${event.index}/${event.total}] Processing version ${event.version.substring(0, 8)}...`);
              break;
            case 'download-client-manifest':
              process.stdout.write('  Downloading client manifest...');
              break;
            case 'download-client-files':
              process.stdout.write(` ✓\n  Downloading ${event.fileCount} client files...`);
              break;
            case 'download-server-build':
              process.stdout.write(` ✓\n  Downloading server build (${event.platform})...`);
              break;
            case 'version-downloaded':
              console.log(' ✓');
              console.log(`  Downloaded ${event.clientFiles} client files, ${event.serverBuilds} server builds`);
              break;
            case 'upload-start':
              if (!options.dryRun) {
                console.log(`  Uploading to target CDN (${event.totalBatches} batch${event.totalBatches > 1 ? 'es' : ''})...`);
              }
              break;
            case 'upload-batch':
              if (!options.dryRun) {
                console.log(`    Batch ${event.batchNumber}/${event.totalBatches}: ${event.fileCount} files (${event.sizeMB} MB) ✓`);
              }
              break;
            case 'upload-complete':
              if (!options.dryRun) {
                console.log(`  Upload complete: ${event.uploaded} files uploaded, ${event.deduplicated} files deduplicated\n`);
              } else {
                console.log('  (Skipped upload - dry run mode)\n');
              }
              break;
            case 'migration-complete':
              console.log(`\n✓ Migration complete! Processed ${event.totalVersions} versions`);
              break;
          }
        }
      });

      if (options.json) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        console.log('\nMigration Summary:');
        console.log(`  Versions migrated: ${result.migratedVersions}`);
        if (!options.dryRun) {
          console.log(`  Total files uploaded: ${result.totalUploaded}`);
          console.log(`  Total files deduplicated: ${result.totalDeduplicated}`);
        }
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
