'use client';

import { ArrowDown } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import type { TimelineItem } from '@/types/chat';

import { ChatMessage } from './ChatMessage';

/** 바닥에서 이 거리(px) 이내면 "최신 메시지를 보고 있는 중"으로 판단 */
const BOTTOM_THRESHOLD = 80;

interface Props {
  items: TimelineItem[];
  me: string;
}

export function ChatMessageList({ items, me }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const isAtBottomRef = useRef(true);
  const [hasUnseen, setHasUnseen] = useState(false);
  const lastItem = items[items.length - 1];

  const scrollToBottom = () => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    isAtBottomRef.current = true;
    setHasUnseen(false);
  };

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight <= BOTTOM_THRESHOLD;
    isAtBottomRef.current = atBottom;
    if (atBottom) setHasUnseen(false);
  };

  // 새 항목이 추가되면: 바닥 근처를 보고 있거나 내가 보낸 메시지일 때만 자동 스크롤.
  // 이전 메시지를 읽는 중이면 위치를 유지하고 "새 메시지" 버튼만 보여준다.
  useLayoutEffect(() => {
    if (!lastItem) return;
    const mine = lastItem.type === 'message' && lastItem.sender === me;
    if (isAtBottomRef.current || mine) scrollToBottom();
    else setHasUnseen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastItem?.id]);

  // 모바일 키보드 등으로 영역 높이가 줄어들 때도 바닥에 붙어 있도록 유지
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (isAtBottomRef.current) el.scrollTop = el.scrollHeight;
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="relative min-h-0 flex-1">
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        data-scroll-area
        className="h-full overflow-y-auto overscroll-contain px-3 py-4 sm:px-6"
      >
        {items.length === 0 ? (
          <p className="mt-10 text-center text-sm text-gray-500">아직 메시지가 없습니다. 첫 메시지를 보내 보세요.</p>
        ) : null}
        <ol role="log" aria-live="polite" aria-label="채팅 메시지" className="flex flex-col gap-3">
          {items.map((item) => (
            <ChatMessage key={item.id} item={item} isMine={item.type === 'message' && item.sender === me} />
          ))}
        </ol>
      </div>
      {hasUnseen && (
        <button
          type="button"
          onClick={scrollToBottom}
          className="absolute bottom-3 left-1/2 inline-flex -translate-x-1/2 items-center gap-1 rounded-full bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white shadow-md hover:bg-indigo-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
        >
          <ArrowDown aria-hidden="true" className="h-3.5 w-3.5" />
          새 메시지
        </button>
      )}
    </div>
  );
}
