// eslint-disable-next-line no-restricted-syntax -- open state and the saved transcript
'use client';

/**
 * The whole chat surface: launcher and lazy popup. Rendered once in the root
 * layout, so it is on every page and outlives client navigations.
 *
 * The chat opens only when the visitor clicks the launcher.
 */
import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { loadMessages } from '@/lib/chat/storage';
import type { ChatMessage } from '@/lib/chat/types';
import { ChatLauncher } from './ChatLauncher';

// Calling this on hover warms the same chunk next/dynamic will render.
const loadPopup = () => import('./ChatbotPopup');
const ChatbotPopup = dynamic(loadPopup, { ssr: false });

export function ChatDock() {
  const [chatOpen, setChatOpen] = useState(false);
  // Held here, not in the popup, so the transcript survives closing it.
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  // localStorage is read after mount, so the server render never differs.
  useEffect(() => {
    setMessages(loadMessages());
  }, []);

  return chatOpen ? (
    <ChatbotPopup messages={messages} setMessages={setMessages} onClose={() => setChatOpen(false)} />
  ) : (
    <ChatLauncher onOpen={() => setChatOpen(true)} onPreload={loadPopup} />
  );
}
