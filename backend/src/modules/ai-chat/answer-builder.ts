import type { ChatCitation } from '../../database/schemas/chat-message.schema.js';
import type { DocumentExcerpt } from './document-context.service.js';

export class AnswerBuilder {
  private readonly excerpts = new Map<string, DocumentExcerpt>();
  private readonly cited = new Set<string>();
  private pending = '';
  private content = '';

  constructor(excerpts: DocumentExcerpt[]) {
    for (const excerpt of excerpts) this.excerpts.set(excerpt.chunkId, excerpt);
  }

  append(chunk: string) {
    const text = this.pending + chunk;
    this.pending = '';
    const bracket = text.lastIndexOf('[');
    if (bracket !== -1 && /^\[(?:S\d*)?$/i.test(text.slice(bracket))) {
      this.pending = text.slice(bracket);
    }
    return this.consume(this.pending ? text.slice(0, bracket) : text);
  }

  finish() {
    const tail = this.pending === '[' ? this.consume(this.pending) : '';
    this.pending = '';
    const citations: ChatCitation[] = [];
    for (const id of this.cited) {
      const { text: _text, ...citation } = this.excerpts.get(id)!;
      citations.push(citation);
    }
    return { content: this.content.trim(), citations, tail };
  }

  private consume(text: string) {
    const delta = text.replace(/\[(S\d+)\]/gi, (_match, id: string) => {
      const normalized = id.toUpperCase();
      if (!this.excerpts.has(normalized)) return '';
      this.cited.add(normalized);
      return `[${normalized}]`;
    });
    this.content += delta;
    return delta;
  }
}
