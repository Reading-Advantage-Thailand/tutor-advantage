/** Bound encoded request bytes before buffering, including requests without a declared size. */
export async function readBoundedText(request: Request, limit: number): Promise<string | 400 | 413> {
  if (Number(request.headers.get("content-length")) > limit) return 413;
  if (!request.body) return 400;
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let text = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        void reader.cancel().catch(() => {});
        return 413;
      }
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } catch { return 400; }
  finally { reader.releaseLock(); }
}
