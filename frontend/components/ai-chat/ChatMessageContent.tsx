'use client';

import { useMemo, useRef, useState, type ComponentProps } from 'react';
import { Copy } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { PhrasingContent, Root } from 'mdast';
import { Button } from '@/components/ui/Button';
import { citationAnchor } from './ChatCitations';

function remarkCitations(messageId: string, validIds: Set<string>) {
  return () => (tree: Root) => {
    function rewrite(parent: { type: string; children?: unknown[] }) {
      if (parent.type === 'link' || parent.type === 'linkReference') return;
      const children = parent.children as (PhrasingContent & { children?: unknown[] })[] | undefined;
      if (!children) return;
      parent.children = children.flatMap((child): PhrasingContent[] => {
        if (child.type !== 'text') {
          rewrite(child);
          return [child];
        }
        const parts: PhrasingContent[] = [];
        let lastIndex = 0;
        for (const match of child.value.matchAll(/\[(S\d+)\]/g)) {
          if (match.index === undefined || !validIds.has(match[1])) continue;
          if (match.index > lastIndex) parts.push({ type: 'text', value: child.value.slice(lastIndex, match.index) });
          parts.push({
            type: 'link',
            url: `#${citationAnchor(messageId, match[1])}`,
            children: [{ type: 'text', value: match[0] }],
          });
          lastIndex = match.index + match[0].length;
        }
        if (!parts.length) return [child];
        if (lastIndex < child.value.length) parts.push({ type: 'text', value: child.value.slice(lastIndex) });
        return parts;
      });
    }
    rewrite(tree);
  };
}

function CodeBlock({ children }: ComponentProps<'pre'>) {
  const [copyStatus, setCopyStatus] = useState('Sao chép');
  const code = useRef<HTMLPreElement>(null);
  return (
    <div className="overflow-hidden rounded-lg border border-border-strong bg-surface-muted text-ink">
      <div className="flex justify-end border-b border-border-subtle bg-surface-subtle px-2 py-1">
        <Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-ink-secondary hover:bg-surface-hover hover:text-ink"
          leftIcon={<Copy className="size-3.5" />} onClick={async () => {
            try {
              await navigator.clipboard.writeText(code.current?.textContent ?? '');
              setCopyStatus('Đã sao chép');
            } catch {
              setCopyStatus('Không thể sao chép');
            }
          }}>{copyStatus}</Button>
      </div>
      <pre ref={code} className="overflow-x-auto p-3 font-mono text-xs leading-relaxed text-ink">{children}</pre>
    </div>
  );
}

const markdownComponents: ComponentProps<typeof ReactMarkdown>['components'] = {
  pre: CodeBlock,
  img: () => null,
  a: ({ href, children }) => {
    const isCitation = href?.startsWith('#citation-');
    return <a href={href} target={isCitation ? undefined : '_blank'}
      rel={isCitation ? undefined : 'noopener noreferrer'}
      className={`font-semibold text-brand-text hover:underline ${isCitation ? 'font-mono text-xs' : 'underline underline-offset-2'}`}>
      {children}
    </a>;
  },
  table: ({ children }) => <div className="overflow-x-auto"><table className="w-full border-collapse text-left">{children}</table></div>,
};

export function ChatMessageContent({ messageId, content, citationIds }: {
  messageId: string;
  content: string;
  citationIds: string[];
}) {
  const citationPlugin = useMemo(() => remarkCitations(messageId, new Set(citationIds)), [messageId, citationIds]);
  return (
    <div className="space-y-3 break-words [&_blockquote]:border-l-2 [&_blockquote]:border-border-subtle [&_blockquote]:pl-3 [&_h1]:text-lg [&_h1]:font-semibold [&_h2]:text-base [&_h2]:font-semibold [&_h3]:font-semibold [&_li]:my-0.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_p>code]:rounded [&_p>code]:bg-surface-muted [&_p>code]:px-1 [&_td]:border [&_td]:border-border-subtle [&_td]:p-2 [&_th]:border [&_th]:border-border-subtle [&_th]:p-2 [&_ul]:list-disc [&_ul]:pl-5">
      <ReactMarkdown skipHtml remarkPlugins={[remarkGfm, citationPlugin]} components={markdownComponents}>{content}</ReactMarkdown>
    </div>
  );
}
