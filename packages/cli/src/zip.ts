import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { buffer } from "node:stream/consumers";
import { fromBufferPromise } from "yauzl";
import { ZipFile } from "yazl";

const FILE_TYPE_MASK = 0o170000;
const REGULAR_FILE = 0o100000;

export type ZipEntry = { path: string; bytes: Buffer; executable: boolean };

/** The same files, in any order, always give the same bytes. */
export async function zip(files: ZipEntry[]): Promise<Buffer> {
  const archive = new ZipFile();
  for (const { path, bytes, executable } of files.toSorted((a, b) => (a.path < b.path ? -1 : 1))) {
    archive.addBuffer(bytes, path, {
      mode: executable ? 0o100755 : 0o100644,
      mtime: new Date(1980, 0, 1),
      forceDosTimestamp: true,
    });
  }
  archive.end();
  return buffer(archive.outputStream);
}

/** Throws on a damaged zip, a link, and a path outside `folder` (yauzl refuses those). */
export async function unzip(bytes: Buffer, folder: string): Promise<void> {
  const archive = await fromBufferPromise(bytes, { strictFileNames: true });
  for await (const entry of archive.eachEntry()) {
    if (entry.fileName.endsWith("/")) continue;
    const mode = entry.externalFileAttributes >>> 16;
    if (![0, REGULAR_FILE].includes(mode & FILE_TYPE_MASK)) throw new Error("not a regular file");
    const target = join(folder, entry.fileName);
    await mkdir(dirname(target), { recursive: true });
    const content = await buffer(await archive.openReadStreamPromise(entry));
    await writeFile(target, content, { mode: mode & 0o111 ? 0o755 : 0o644, flag: "wx" });
  }
}
