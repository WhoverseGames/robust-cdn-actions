import ZstdCodec from 'zstd-codec';

let zstdModule: any = null;

async function getZstd() {
  if (!zstdModule) {
    zstdModule = await new Promise((resolve, reject) => {
      ZstdCodec.run((zstd: any) => {
        resolve(zstd);
      });
    });
  }
  return zstdModule;
}

export async function compressZstd(data: Buffer): Promise<Buffer> {
  const zstd = await getZstd();
  const compressed = zstd.compress(new Uint8Array(data), 3);
  return Buffer.from(compressed);
}
