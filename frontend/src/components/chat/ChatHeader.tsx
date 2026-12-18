import { LogOut, MessageCircle, Users } from 'lucide-react';

import type { ConnectionStatus as Status } from '@/types/chat';

import { ConnectionStatus } from './ConnectionStatus';

interface Props {
  nickname: string;
  status: Status;
  reconnectAttempt: number;
  maxAttempts: number;
  userCount: number;
  isUserListOpen: boolean;
  onToggleUserList: () => void;
  onLeave: () => void;
}

export function ChatHeader({
  nickname,
  status,
  reconnectAttempt,
  maxAttempts,
  userCount,
  isUserListOpen,
  onToggleUserList,
  onLeave,
}: Props) {
  return (
    <header className="flex shrink-0 items-center justify-between gap-2 border-b border-gray-200 bg-white px-3 py-2.5 sm:px-4">
      <div className="flex min-w-0 items-center gap-2">
        <MessageCircle aria-hidden="true" className="h-5 w-5 shrink-0 text-indigo-600" />
        <div className="min-w-0">
          <h1 className="truncate text-base font-semibold text-gray-900">Bagoye Chat</h1>
          <p className="truncate text-xs text-gray-500">{nickname}(으)로 참여 중</p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        <ConnectionStatus status={status} reconnectAttempt={reconnectAttempt} maxAttempts={maxAttempts} />
        {/* 모바일 전용: 접속자 목록 열기 */}
        <button
          type="button"
          onClick={onToggleUserList}
          aria-expanded={isUserListOpen}
          aria-controls="mobile-user-list"
          className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-sm text-gray-700 hover:bg-gray-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600 md:hidden"
        >
          <Users aria-hidden="true" className="h-4 w-4" />
          <span className="sr-only">접속자 목록 </span>
          <span>{userCount}</span>
        </button>
        <button
          type="button"
          onClick={onLeave}
          className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-sm text-gray-700 hover:bg-gray-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
        >
          <LogOut aria-hidden="true" className="h-4 w-4" />
          <span className="hidden sm:inline">나가기</span>
          <span className="sr-only sm:hidden">채팅방 나가기</span>
        </button>
      </div>
    </header>
  );
}
