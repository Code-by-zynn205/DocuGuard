import { Types } from 'mongoose';
import { AnswerBuilder } from './answer-builder.js';

describe('AnswerBuilder', () => {
  it('accepts only known source IDs, including citations split across SSE chunks', () => {
    const source = {
      documentId: new Types.ObjectId(),
      versionNumber: 2,
      fileHash: 'hash',
      chunkId: 'S1',
      excerpt: 'Nội dung nguồn',
      startLine: 1,
      endLine: 2,
      text: 'Nội dung nguồn đầy đủ',
    };
    const answer = new AnswerBuilder([source]);

    expect(answer.append('Có căn cứ [')).toBe('Có căn cứ ');
    expect(answer.append('s1] [S999')).toBe('[S1] ');
    expect(answer.append('] và [S1].')).toBe(' và [S1].');
    expect(answer.finish()).toEqual({
      content: 'Có căn cứ [S1]  và [S1].',
      tail: '',
      citations: [
        expect.objectContaining({
          chunkId: 'S1',
          documentId: source.documentId,
          versionNumber: 2,
        }),
      ],
    });
    expect(answer.finish().citations[0]).not.toHaveProperty('text');
  });
});
