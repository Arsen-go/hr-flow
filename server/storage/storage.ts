import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { access, mkdir, open, unlink } from "node:fs/promises";
import { join, resolve, sep } from "node:path";

export interface StorageService {
  save(companyId: string, content: Buffer): Promise<string>;
  read(storageKey: string): Promise<Buffer>;
  remove(storageKey: string): Promise<void>;
  exists(storageKey: string): Promise<boolean>;
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const keyPattern = /^([0-9a-f-]{36})\/([0-9a-f-]{36})$/i;

export class LocalStorageService implements StorageService {
  private readonly root: string;

  constructor(directory = process.env.CV_STORAGE_DIR ?? ".private-uploads") {
    this.root = resolve(directory);
  }

  private pathFor(storageKey: string) {
    const match = keyPattern.exec(storageKey);
    if (!match || !uuid.test(match[1]) || !uuid.test(match[2])) throw new Error("Invalid storage key");
    const path = resolve(this.root, match[1], match[2]);
    if (!path.startsWith(this.root + sep)) throw new Error("Invalid storage path");
    return path;
  }

  async save(companyId: string, content: Buffer) {
    if (!uuid.test(companyId)) throw new Error("Invalid company ID");
    const storageKey = `${companyId}/${randomUUID()}`;
    const path = this.pathFor(storageKey);
    await mkdir(join(this.root, companyId), { recursive: true, mode: 0o700 });
    const file = await open(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
    try { await file.writeFile(content); } catch (error) { await file.close(); await unlink(path).catch(() => {}); throw error; }
    await file.close();
    return storageKey;
  }

  async read(storageKey: string) {
    const file = await open(this.pathFor(storageKey), constants.O_RDONLY | constants.O_NOFOLLOW);
    try { return await file.readFile(); } finally { await file.close(); }
  }

  async remove(storageKey: string) {
    try { await unlink(this.pathFor(storageKey)); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
  }

  async exists(storageKey: string) {
    try { await access(this.pathFor(storageKey)); return true; }
    catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return false; throw error; }
  }
}

export const resumeStorage: StorageService = new LocalStorageService();
