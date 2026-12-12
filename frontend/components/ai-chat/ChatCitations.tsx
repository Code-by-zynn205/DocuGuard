import Link from 'next/link';
import { ArrowUpRight, FileText } from 'lucide-react';
import { citationHref, citationMatchesDocument } from '@/lib/chat-documents';
import type { Document } from '@/types';
import type { ChatCitation } from '@/types/ai-chat';

export const citationAnchor = (messageId: string, chunkId: string) => `citation-${messageId}-${chunkId}`;

interface Props {
  messageId: string;
  citations: ChatCitation[];
  document?: Document;
  documents?: Document[];
}

export function ChatCitations({ messageId, citations, document, documents }: Props) {
  if (!citations.length) return null;

  return (
    <section aria-label="Nguồn trích dẫn" className="mt-4 border-t border-border-subtle pt-3">
      <h3 className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-300">Nguồn trích dẫn</h3>
      <ul className="space-y-2">
        {citations.map((citation) => {
          const { chunkId, documentId, versionNumber, startLine, endLine } = citation;
          const source =
            document?._id === documentId
              ? document
              : documents?.find(({ _id }) => _id === documentId);
          const displayTitle = citation.documentTitle ?? source?.title;
          const changed = source && !citationMatchesDocument(citation, source);
          return (
            <li key={chunkId} id={citationAnchor(messageId, chunkId)}
              className="scroll-mt-3 rounded-lg border border-border-subtle bg-surface p-3 text-xs target:border-cyber-accent">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <FileText className="size-3.5 text-cyber-accent" aria-hidden />
                <span className="font-mono font-semibold text-cyber-accent">[{chunkId}]</span>
                {displayTitle && <span className="break-words font-semibold">{displayTitle}</span>}
                <span className="text-slate-500 dark:text-slate-400">
                  Phiên bản {versionNumber}{startLine !== undefined && ` · dòng ${startLine}${endLine && endLine !== startLine ? `–${endLine}` : ''}`}
                </span>
              </div>
              <p className="mt-2 whitespace-pre-wrap break-words leading-relaxed text-slate-700 dark:text-slate-300">{citation.excerpt}</p>
              {changed && <p className="mt-2 text-amber-800 dark:text-amber-300">Tài liệu đã thay đổi. Đây là trích đoạn từ phiên bản {versionNumber}.</p>}
              <Link href={citationHref(citation)} prefetch={false} target="_blank" rel="noopener"
                className="mt-2 inline-flex items-center gap-1 font-semibold text-cyber-accent hover:underline">
                {changed ? 'Mở phiên bản hiện tại' : 'Mở tài liệu'}<ArrowUpRight className="size-3.5" aria-hidden />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
