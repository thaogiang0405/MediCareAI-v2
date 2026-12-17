import {
  getDocs, getDocsFromServer, orderBy, query, where,
  type CollectionReference, type DocumentData,
} from "firebase/firestore";

export const IMAGE_CHUNK_CHARS = 700 * 1024;
export const IMAGE_CHUNK_BATCH_SIZE = 8;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

export function imageChunkId(index: number) {
  return String(index).padStart(4, "0");
}

export function imageBase64Bytes(value: string) {
  const padding = value.endsWith("==") ? 2 : value.endsWith("=") ? 1 : 0;
  return Math.floor(value.length * 3 / 4) - padding;
}

export function splitImageBase64(value: string, maxBytes: number, maxChunks: number) {
  if (!value || value.length > Math.ceil(maxBytes / 3) * 4 || value.length % 4 !== 0 || !BASE64.test(value)) return null;
  const sizeBytes = imageBase64Bytes(value);
  if (sizeBytes < 1 || sizeBytes > maxBytes) return null;
  const count = Math.ceil(value.length / IMAGE_CHUNK_CHARS);
  if (count > maxChunks) return null;
  const chunks = Array.from({ length: count }, (_, index) =>
    value.slice(index * IMAGE_CHUNK_CHARS, (index + 1) * IMAGE_CHUNK_CHARS));
  return { sizeBytes, chunks };
}

export async function readImageChunks(
  source: CollectionReference,
  count: number,
  matchesImage: (data: DocumentData, index: number) => boolean,
  errorCode: string,
  fromServer = false,
) {
  const values: string[] = [];
  for (let start = 0; start < count; start += IMAGE_CHUNK_BATCH_SIZE) {
    const end = Math.min(count, start + IMAGE_CHUNK_BATCH_SIZE);
    const page = query(source, where("index", ">=", start), where("index", "<", end), orderBy("index", "asc"));
    const result = await (fromServer ? getDocsFromServer(page) : getDocs(page));
    if (result.size !== end - start) throw new Error(errorCode);
    result.docs.forEach((item, offset) => {
      const index = start + offset;
      const data = item.data();
      if (item.id !== imageChunkId(index) || data.index !== index || !matchesImage(data, index)
        || typeof data.base64 !== "string" || data.base64.length < 1 || data.base64.length > IMAGE_CHUNK_CHARS
        || data.base64.length % 4 !== 0 || (index < count - 1 && data.base64.length !== IMAGE_CHUNK_CHARS)) {
        throw new Error(errorCode);
      }
      values.push(data.base64);
    });
  }
  return values;
}

export function joinImageBase64(chunks: readonly string[], sizeBytes: number) {
  const base64 = chunks.join("");
  return base64.length % 4 === 0 && BASE64.test(base64) && imageBase64Bytes(base64) === sizeBytes ? base64 : null;
}
