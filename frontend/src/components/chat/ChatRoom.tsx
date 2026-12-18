'use client';

import { RefreshCw, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { useChatSocket, type ChatSocketOptions } from '@/hooks/useChatSocket';
import { useVisualViewport } from '@/hooks/useVisualViewport';
import { FATAL_MESSAGES } from '@/lib/protocol';
import { createSessionId, resolveWsBaseUrl } from '@/lib/wsUrl';

import { ChatHeader } from './ChatHeader';
import { ChatInput } from './ChatInput';
import { ChatMessageList } from './ChatMessageList';
import { UserList } from './UserList';

const MAX_RECONNECT_ATTEMPTS = 5;
const NOTICE_DURATION_MS = 4000;

interface Props {
  nickname: string;
  onLeave: () => void;
  /** 중복 닉네임 등으로 입장이 거절되었을 때 */
  onRejected: (message: string) => void;
  /** 테스트용 주입 */
  wsBaseUrl?: string;
  socketOptions?: ChatSocketOptions;
}

export function ChatRoom({ nickname, onLeave, onRejected, wsBaseUrl, socketOptions }: Props) {
  // ChatRoom 은 사용자가 입장한 뒤에만 클라이언트에서 렌더링되므로 window 접근이 안전하다.
  const [baseUrl] = useState(() => wsBaseUrl ?? resolveWsBaseUrl(process.env.NEXT_PUBLIC_WS_URL, window.location));
  // 재접속 시 서버가 "같은 사용자"임을 알 수 있게 하는 탭 단위 식별자
  const [sessionId] = useState(createSessionId);
  const [isUserListOpen, setUserListOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  useVisualViewport(rootRef);

  const chat = useChatSocket({
    baseUrl,
    nickname,
    sessionId,
    options: { maxReconnectAttempts: MAX_RECONNECT_ATTEMPTS, ...socketOptions },
  });
  const { status, fatal, notice, dismissNotice } = chat;

  // 중복/잘못된 닉네임은 입장 화면으로 돌려보낸다.
  useEffect(() => {
    if (fatal === 'duplicate_nickname' || fatal === 'invalid_nickname') onRejected(FATAL_MESSAGES[fatal]);
  }, [fatal, onRejected]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(dismissNotice, NOTICE_DURATION_MS);
    return () => clearTimeout(timer);
  }, [notice, dismissNotice]);

  return (
    <div
      ref={rootRef}
      data-testid="chat-room"
      // 높이·위치는 useVisualViewport 가 보이는 영역에 맞춰 직접 갱신한다. (미지원 브라우저는 100dvh)
      className="fixed inset-x-0 top-0 flex h-dvh flex-col overflow-hidden bg-gray-50 will-change-transform"
    >
      <ChatHeader
        nickname={nickname}
        status={status}
        reconnectAttempt={chat.reconnectAttempt}
        maxAttempts={MAX_RECONNECT_ATTEMPTS}
        userCount={chat.users.length}
        isUserListOpen={isUserListOpen}
        onToggleUserList={() => setUserListOpen((v) => !v)}
        onLeave={onLeave}
      />

      {status === 'reconnecting' && (
        <p className="shrink-0 border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800">
          서버와의 연결이 끊어져 다시 연결하는 중입니다… ({chat.reconnectAttempt}/{MAX_RECONNECT_ATTEMPTS})
        </p>
      )}
      {(status === 'disconnected' || fatal === 'session_replaced') && (
        <div
          role="alert"
          className="flex shrink-0 items-center justify-between gap-3 border-b border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800"
        >
          <span>{fatal ? FATAL_MESSAGES[fatal] : '서버에 연결할 수 없습니다. 네트워크 상태를 확인해 주세요.'}</span>
          <button
            type="button"
            onClick={chat.reconnect}
            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-red-300 bg-white px-2.5 py-1 text-xs font-medium text-red-800 hover:bg-red-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-600"
          >
            <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
            다시 연결
          </button>
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-60 shrink-0 border-r border-gray-200 bg-white md:flex md:flex-col">
          <UserList users={chat.users} me={nickname} />
        </aside>

        <main className="flex min-w-0 flex-1 flex-col">
          {isUserListOpen && (
            <div id="mobile-user-list" data-scroll-area className="max-h-56 shrink-0 overflow-y-auto overscroll-contain border-b border-gray-200 bg-white md:hidden">
              <UserList users={chat.users} me={nickname} />
            </div>
          )}

          <ChatMessageList items={chat.timeline} me={nickname} />

          {notice && (
            <div
              role="alert"
              className="mx-3 mb-2 flex shrink-0 items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 sm:mx-6"
            >
              <span>{notice.message}</span>
              <button
                type="button"
                onClick={dismissNotice}
                className="rounded p-0.5 hover:bg-red-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-600"
              >
                <X aria-hidden="true" className="h-4 w-4" />
                <span className="sr-only">알림 닫기</span>
              </button>
            </div>
          )}

          <ChatInput canSend={status === 'connected'} onSend={chat.sendMessage} />
        </main>
      </div>
    </div>
  );
}
