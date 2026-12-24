import * as zlib from 'node:zlib';

function decodePdfLiteralString(raw: string): string {
  const bytes: number[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch !== '\\') {
      bytes.push(raw.charCodeAt(i) & 0xff);
      continue;
    }

    const next = raw[i + 1];
    if (next === undefined) break;
    if (next === 'n') {
      bytes.push(10);
      i += 1;
    } else if (next === 'r') {
      bytes.push(13);
      i += 1;
    } else if (next === 't') {
      bytes.push(9);
      i += 1;
    } else if (/[0-7]/.test(next)) {
      const oct = raw.slice(i + 1, i + 4).match(/^[0-7]{1,3}/)?.[0] ?? next;
      bytes.push(parseInt(oct, 8) & 0xff);
      i += oct.length;
    } else {
      bytes.push(next.charCodeAt(0) & 0xff);
      i += 1;
    }
  }

  const buf = Buffer.from(bytes);
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    let out = '';
    for (let i = 2; i + 1 < buf.length; i += 2) {
      out += String.fromCharCode((buf[i] << 8) | buf[i + 1]);
    }
    return out;
  }
  return buf.toString('utf8');
}

function decodePdfHexString(hex: string): string {
  const clean = hex.replace(/\s+/g, '');
  if (clean.length < 2) return '';
  const padded = clean.length % 2 === 1 ? `${clean}0` : clean;
  const buf = Buffer.from(padded, 'hex');
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    let out = '';
    for (let i = 2; i + 1 < buf.length; i += 2) {
      out += String.fromCharCode((buf[i] << 8) | buf[i + 1]);
    }
    return out;
  }
  return buf.toString('latin1');
}

function collectOperatorsText(source: string, chunks: string[]): void {
  const tjMatches = source.matchAll(/\((?:\\.|[^\\()])*\)\s*(?:Tj|'|")/g);
  for (const m of tjMatches) {
    const inner = m[0].slice(1, m[0].lastIndexOf(')'));
    const decoded = decodePdfLiteralString(inner).trim();
    if (decoded) chunks.push(decoded);
  }

  const tjArrayMatches = source.matchAll(/\[([\s\S]{1,4000}?)\]\s*TJ/g);
  for (const m of tjArrayMatches) {
    const parts: string[] = [];
    const tokens = m[1].matchAll(/\((?:\\.|[^\\()])*\)|<([0-9a-fA-F\s]+)>/g);
    for (const token of tokens) {
      if (token[0].startsWith('(')) {
        parts.push(decodePdfLiteralString(token[0].slice(1, -1)));
      } else if (token[1]) {
        parts.push(decodePdfHexString(token[1]));
      }
    }
    const joined = parts.join('').trim();
    if (joined) chunks.push(joined);
  }
}

/**
 * Trích xuất văn bản thuần từ Buffer PDF (hỗ trợ cả stream nén FlateDecode bằng Node zlib)
 * mà không cần cài thêm thư viện ngoài.
 */
export function extractTextFromPdfBuffer(buffer: Buffer, maxInflatedBytes?: number): string {
  if (!buffer || buffer.length === 0) {
    return '';
  }

  const head = buffer.subarray(0, 1024).toString('latin1');
  if (!head.includes('%PDF-')) {
    return buffer
      .toString('utf8')
      .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  const rawLatin1 = buffer.toString('latin1');
  const chunks: string[] = [];

  const streamRegex = /stream\r?\n([\s\S]*?)\r?\n?endstream/g;
  let remainingBytes = maxInflatedBytes;
  let outsideStreamStart = 0;
  let match: RegExpExecArray | null;
  while ((match = streamRegex.exec(rawLatin1)) !== null) {
    collectOperatorsText(rawLatin1.slice(outsideStreamStart, match.index), chunks);
    outsideStreamStart = streamRegex.lastIndex;
    const streamHeader = rawLatin1.slice(Math.max(0, match.index - 220), match.index);
    const streamContentStart = match.index + match[0].indexOf(match[1]);
    const streamSlice = buffer.subarray(
      streamContentStart,
      streamContentStart + match[1].length,
    );

    let decodedStream = '';
    if (streamHeader.includes('/FlateDecode')) {
      if (remainingBytes !== undefined && remainingBytes <= 0) continue;
      const options = remainingBytes === undefined ? undefined : { maxOutputLength: remainingBytes };
      try {
        decodedStream = zlib.inflateSync(streamSlice, options).toString('latin1');
      } catch {
        try {
          decodedStream = zlib.inflateRawSync(streamSlice, options).toString('latin1');
        } catch {
          decodedStream = '';
        }
      }
      if (remainingBytes !== undefined) remainingBytes -= decodedStream.length;
    } else {
      decodedStream = match[1];
    }

    if (decodedStream) {
      collectOperatorsText(decodedStream, chunks);
    }
  }
  collectOperatorsText(rawLatin1.slice(outsideStreamStart), chunks);

  return chunks
    .join(' ')
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
