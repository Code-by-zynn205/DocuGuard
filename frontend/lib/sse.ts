interface SseFrame {
  name: string;
  data: string;
}

export async function* readSse(body: ReadableStream<Uint8Array>): AsyncGenerator<SseFrame> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let name = 'message';
  let data: string[] = [];
  let ended = false;

  try {
    while (!ended) {
      const chunk = await reader.read();
      ended = chunk.done;
      buffer += decoder.decode(chunk.value, { stream: !ended });
      const newline = /\r\n|\n|\r/g;
      let consumed = 0;

      for (const match of buffer.matchAll(newline)) {
        if (!ended && match[0] === '\r' && match.index === buffer.length - 1) break;
        const line = buffer.slice(consumed, match.index);
        consumed = match.index + match[0].length;

        if (!line) {
          if (data.length) yield { name, data: data.join('\n') };
          name = 'message';
          data = [];
          continue;
        }

        const colon = line.indexOf(':');
        const field = colon < 0 ? line : line.slice(0, colon);
        const value = colon < 0 ? '' : line.slice(colon + 1).replace(/^ /, '');
        if (field === 'event') name = value;
        if (field === 'data') data.push(value);
      }

      buffer = buffer.slice(consumed);
    }
  } finally {
    try {
      if (!ended) await reader.cancel();
    } catch {
      // The transport can already be closed by an abort or a read error.
    } finally {
      reader.releaseLock();
    }
  }
}
