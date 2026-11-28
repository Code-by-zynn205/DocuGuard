import { AiChatWorkspace } from '@/components/ai-chat/AiChatWorkspace';
import { isDocumentId } from '@/lib/chat-documents';

export const metadata = { title: 'Chat AI | DocuGuard' };

export default async function AiChatPage({ searchParams }: { searchParams: Promise<{ documentId?: string | string[] }> }) {
  const { documentId } = await searchParams;
  const selectedDocumentId = isDocumentId(documentId) ? documentId : undefined;

  return <AiChatWorkspace key={selectedDocumentId ?? 'general'} initialDocumentId={selectedDocumentId} />;
}
