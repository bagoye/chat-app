'use client';

import { useCallback, useState } from 'react';

import { ChatRoom } from '@/components/chat/ChatRoom';
import { NicknameForm } from '@/components/NicknameForm';

export default function HomePage() {
  const [nickname, setNickname] = useState<string | null>(null);
  const [lastNickname, setLastNickname] = useState('');
  const [entryError, setEntryError] = useState<string | null>(null);

  const handleLeave = useCallback(() => setNickname(null), []);
  const handleRejected = useCallback((message: string) => {
    setEntryError(message);
    setNickname(null);
  }, []);

  if (!nickname) {
    return (
      <NicknameForm
        defaultNickname={lastNickname}
        serverError={entryError}
        onSubmit={(name) => {
          setEntryError(null);
          setLastNickname(name);
          setNickname(name);
        }}
      />
    );
  }

  // 채팅방을 나가면 ChatRoom 이 언마운트되면서 WebSocket 이 정리된다.
  return <ChatRoom nickname={nickname} onLeave={handleLeave} onRejected={handleRejected} />;
}
