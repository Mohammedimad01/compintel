import fs from "node:fs/promises";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";

/** Private object storage. Paths are `<bucket>/<org_id>/...`. Never public. */
export interface BlobStore {
  put(bucket: Bucket, key: string, data: string | Uint8Array, contentType?: string): Promise<void>;
  get(bucket: Bucket, key: string): Promise<Uint8Array | null>;
}
export type Bucket = "datasets" | "eval-results" | "exports" | "models";

class LocalBlobStore implements BlobStore {
  constructor(private root: string) {}
  private p(bucket: string, key: string) {
    const full = path.resolve(this.root, bucket, key);
    if (!full.startsWith(path.resolve(this.root))) throw new Error("bad key");
    return full;
  }
  async put(bucket: Bucket, key: string, data: string | Uint8Array) {
    const f = this.p(bucket, key);
    await fs.mkdir(path.dirname(f), { recursive: true });
    await fs.writeFile(f, data);
  }
  async get(bucket: Bucket, key: string) {
    try { return new Uint8Array(await fs.readFile(this.p(bucket, key))); } catch { return null; }
  }
}

class SupabaseBlobStore implements BlobStore {
  private client = createClient(env.supabaseUrl, env.supabaseServiceKey, { auth: { persistSession: false } });
  async put(bucket: Bucket, key: string, data: string | Uint8Array, contentType = "application/octet-stream") {
    const { error } = await this.client.storage.from(bucket).upload(key, data, { upsert: true, contentType });
    if (error) throw new Error(`storage put failed: ${error.message}`);
  }
  async get(bucket: Bucket, key: string) {
    const { data, error } = await this.client.storage.from(bucket).download(key);
    if (error || !data) return null;
    return new Uint8Array(await data.arrayBuffer());
  }
}

let store: BlobStore | undefined;
export function blobs(): BlobStore {
  if (!store) {
    store = env.supabaseUrl && env.supabaseServiceKey
      ? new SupabaseBlobStore()
      : new LocalBlobStore(process.env.BLOB_DIR ?? path.join(process.cwd(), ".data", "blobs"));
  }
  return store;
}
export function setBlobs(s: BlobStore) { store = s; }
