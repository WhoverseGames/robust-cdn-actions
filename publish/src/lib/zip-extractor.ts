import * as fs from 'fs';
import * as path from 'path';
import { promisify } from 'util';
import { exec } from 'child_process';

const execAsync = promisify(exec);

export interface ExtractedFile {
  path: string;
  data: Buffer;
}

export async function extractZipFiles(zipPath: string): Promise<ExtractedFile[]> {
  const tempDir = await fs.promises.mkdtemp(path.join('/tmp', 'robust-cdn-extract-'));

  try {
    await execAsync(`unzip -q "${zipPath}" -d "${tempDir}"`);

    const files: ExtractedFile[] = [];

    async function walkDir(dir: string, relativeTo: string) {
      const entries = await fs.promises.readdir(dir, { withFileTypes: true });

      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);

        if (entry.isDirectory()) {
          await walkDir(fullPath, relativeTo);
        } else if (entry.isFile()) {
          const data = await fs.promises.readFile(fullPath);
          const relativePath = path.relative(relativeTo, fullPath);

          files.push({
            path: relativePath.replace(/\\/g, '/'),
            data
          });
        }
      }
    }

    await walkDir(tempDir, tempDir);

    return files.sort((a, b) => a.path.localeCompare(b.path));
  } finally {
    await fs.promises.rm(tempDir, { recursive: true, force: true });
  }
}
