const BUCKET = "admin-uploads";

export function publicUploadUrl(folder: string, filename: string): string {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  return `${base}/storage/v1/object/public/${BUCKET}/${folder}/${filename}`;
}

/** Prefer CDN path used by the public site when filename-only is stored in DB.
 *
 * `folder` is the CDN subfolder (e.g. "hero", "assets", "home"). If `filename`
 * already contains a slash, the prefix is treated as the folder and `folder`
 * is ignored, so callers can pass either "hero/foo.png" or ("hero", "foo.png").
 */
function isLegacyHashedCharacterFile(filename: string): boolean {
  return /^character-(male|female)-[a-f0-9]{10,}\.(jpe?g|png|webp)$/i.test(filename);
}

export function mediaUrl(
  folder: string,
  filename: string | null | undefined,
  cdn = "https://edu4u.world",
) {
  if (!filename) return "";
  if (filename.startsWith("http://") || filename.startsWith("https://")) {
    // Prefer same-origin public assets for newly generated slug avatars.
    if (folder === "characters") {
      const base = filename.split("/").pop()?.split("?")[0] || "";
      if (base && /^character-(male|female)-/i.test(base) && !isLegacyHashedCharacterFile(base)) {
        return `/images/characters/${base}?v=transparent`;
      }
    }
    return filename;
  }
  if (filename.includes("/")) return `${cdn}/images/${filename}`;
  if (
    folder === "characters" &&
    /^character-(male|female)-/i.test(filename) &&
    !isLegacyHashedCharacterFile(filename)
  ) {
    return `/images/characters/${filename}?v=transparent`;
  }
  return `${cdn}/images/${folder}/${filename}`;
}
