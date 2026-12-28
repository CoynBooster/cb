/** Incremental NDJSON stream parser that tolerates arbitrary network chunk boundaries. */
export function createNdjsonParser<T>(onEvent: (event: T) => void): { push: (chunk: string) => void; end: () => void } {
  let buffer = "";
  const consume = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      onEvent(JSON.parse(trimmed) as T);
    } catch {
      // Ignore malformed stream lines rather than fabricating progress ticks.
    }
  };
  return {
    push(chunk: string) {
      buffer += chunk;
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) consume(line);
    },
    end() {
      if (buffer.trim()) consume(buffer);
      buffer = "";
    },
  };
}
