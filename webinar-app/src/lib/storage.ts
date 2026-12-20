// Supabase Storage helpers (bucket: covers — public read, see migration 0006).

import { supabase } from "./supabase";
import { uidSafe } from "./ids";

const BUCKET = "covers";
const MAX_MB = 2;

/** Validate + upload a webinar cover image. Returns the public URL. */
export async function uploadCover(orgId: string, file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Cover must be an image (PNG/JPG/WebP).");
  }
  if (file.size > MAX_MB * 1024 * 1024) {
    throw new Error(`Cover must be under ${MAX_MB}MB (got ${(file.size / 1024 / 1024).toFixed(1)}MB).`);
  }
  const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
  const path = `${orgId}/${uidSafe()}.${ext}`;

  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, file, { cacheControl: "3600", upsert: false, contentType: file.type });
  if (error) throw new Error(error.message);

  const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

/** Best-effort delete of a previously uploaded cover (ignores failures). */
export async function deleteCover(publicUrl: string): Promise<void> {
  try {
    const marker = `/${BUCKET}/`;
    const idx = publicUrl.indexOf(marker);
    if (idx === -1) return;
    const path = publicUrl.slice(idx + marker.length).split("?")[0];
    await supabase.storage.from(BUCKET).remove([path]);
  } catch {
    // non-fatal
  }
}