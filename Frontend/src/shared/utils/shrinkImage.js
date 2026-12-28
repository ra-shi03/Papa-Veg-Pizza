// Phone camera photos are often 4-10 MB. Before they are uploaded they are shrunk to a JPEG that is still easy to read
// (documents included): the longest side at most 2000 px. This keeps sign-up and profile uploads small enough for the
// server and fast on mobile data. If the browser cannot decode a photo (e.g. HEIC outside Safari), or shrinking would
// not make it smaller, the original file is kept.

const MAX_SIDE = 2000;
const QUALITY = 0.85;
const SMALL_ENOUGH = 400 * 1024; // already small: sent as it is

/** One image File -> a smaller JPEG File (or the same file when it cannot or need not be shrunk). */
export async function shrinkImage(file, { maxSide = MAX_SIDE, quality = QUALITY } = {}) {
  if (!(file instanceof Blob) || !String(file.type || "").startsWith("image/") || file.size <= SMALL_ENOUGH) return file;
  if (typeof createImageBitmap !== "function" || typeof document === "undefined") return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff"; // a transparent PNG gets a white background instead of black
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (!blob || blob.size >= file.size) return file;
    const base = String(file.name || "photo").replace(/\.[^.]+$/, "") || "photo";
    return new File([blob], `${base}.jpg`, { type: "image/jpeg", lastModified: Date.now() });
  } catch {
    return file;
  }
}

/** A copy of a FormData with every image file in it shrunk (other fields unchanged, same order). */
export async function shrinkFormDataImages(formData) {
  if (typeof FormData === "undefined" || !(formData instanceof FormData)) return formData;
  const out = new FormData();
  for (const [key, value] of formData.entries()) {
    if (value instanceof File && String(value.type || "").startsWith("image/")) {
      const small = await shrinkImage(value);
      out.append(key, small, small.name);
    } else {
      out.append(key, value);
    }
  }
  return out;
}
