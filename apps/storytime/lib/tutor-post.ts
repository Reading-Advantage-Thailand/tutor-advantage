// The launch form contains a short code. Completion JSON carries two IDs, a week and a part.
const maxTutorPostBytes = 2048;

/** Limit the bytes consumed even when the browser sends a streamed body without Content-Length. */
export async function readTutorPost(request: Request, mediaType: string): Promise<
  { text: string } | { status: 400 | 413 | 415 }
> {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== mediaType) {
    return { status: 415 };
  }
  if (Number(request.headers.get("content-length")) > maxTutorPostBytes) return { status: 413 };
  if (!request.body) return { status: 400 };

  const reader = request.body.getReader();
  const bytes = new Uint8Array(maxTutorPostBytes);
  let offset = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return { text: new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, offset)) };
      if (offset + value.byteLength > bytes.length) {
        void reader.cancel().catch(() => {});
        return { status: 413 };
      }
      bytes.set(value, offset);
      offset += value.byteLength;
    }
  } catch {
    return { status: 400 };
  } finally {
    reader.releaseLock();
  }
}
