import { memo } from 'react';

import { formatTime } from '@/lib/time';
import type { TimelineItem } from '@/types/chat';

interface Props {
  item: TimelineItem;
  isMine: boolean;
}

function ChatMessageBase({ item, isMine }: Props) {
  if (item.type === 'system') {
    return (
      <li className="flex justify-center py-1">
        <p className="rounded-full bg-gray-100 px-3 py-1 text-xs text-gray-600">{item.content}</p>
      </li>
    );
  }

  const time = formatTime(item.timestamp);
  return (
    <li className={`flex flex-col gap-1 ${isMine ? 'items-end' : 'items-start'}`} data-mine={isMine}>
      {isMine ? (
        <span className="sr-only">내 메시지</span>
      ) : (
        <span className="px-1 text-xs font-medium text-gray-600">{item.sender}</span>
      )}
      <div className={`flex max-w-[85%] items-end gap-1.5 sm:max-w-[70%] ${isMine ? 'flex-row-reverse' : ''}`}>
        {/* React 는 텍스트를 이스케이프하므로 사용자 입력이 HTML 로 해석되지 않는다. */}
        <p
          className={`whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-sm leading-relaxed ${
            isMine ? 'rounded-br-sm bg-indigo-600 text-white' : 'rounded-bl-sm border border-gray-200 bg-white text-gray-900'
          }`}
        >
          {item.content}
        </p>
        <time dateTime={item.timestamp} className="shrink-0 text-[11px] text-gray-500">
          {time}
        </time>
      </div>
    </li>
  );
}

// 새 메시지가 올 때 기존 메시지들이 다시 렌더링되지 않도록 memo 처리
export const ChatMessage = memo(ChatMessageBase);
