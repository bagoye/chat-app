'use client';

import { SendHorizontal } from 'lucide-react';
import { useState, type FormEvent } from 'react';

import { MAX_MESSAGE_LENGTH } from '@/lib/validation';

interface Props {
  /** 연결되어 있을 때만 true */
  canSend: boolean;
  /** 실제로 전송되었으면 true 를 반환 */
  onSend: (content: string) => boolean;
}

export function ChatInput({ canSend, onSend }: Props) {
  const [value, setValue] = useState('');
  const trimmed = value.trim();
  const disabled = !canSend || trimmed.length === 0;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (disabled) return;
    // 전송에 실패하면(그 사이 연결이 끊긴 경우) 입력 내용을 지우지 않는다.
    if (onSend(trimmed)) setValue('');
  };

  const remaining = MAX_MESSAGE_LENGTH - value.length;

  return (
    <form
      onSubmit={handleSubmit}
      className="shrink-0 border-t border-gray-200 bg-white px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:px-6"
    >
      <div className="flex items-end gap-2">
        <label htmlFor="chat-input" className="sr-only">
          메시지 입력
        </label>
        <input
          id="chat-input"
          type="text"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          maxLength={MAX_MESSAGE_LENGTH}
          autoComplete="off"
          enterKeyHint="send"
          placeholder={canSend ? '메시지를 입력하세요' : '연결되면 메시지를 보낼 수 있습니다'}
          aria-describedby={remaining <= 50 ? 'chat-input-count' : undefined}
          // iOS 는 16px 미만 입력창에 포커스하면 화면을 확대하므로 text-base 사용
          className="min-w-0 flex-1 rounded-xl border border-gray-300 bg-gray-50 px-3.5 py-2.5 text-base text-gray-900 placeholder:text-gray-500 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30 sm:text-sm"
        />
        <button
          type="submit"
          disabled={disabled}
          // 버튼이 포커스를 가져가면 모바일 키보드가 닫힌다. 입력창 포커스를 유지해
          // 연속으로 메시지를 보낼 때 키보드가 닫혔다 열리지 않게 한다.
          onMouseDown={(e) => e.preventDefault()}
          className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-600"
        >
          <SendHorizontal aria-hidden="true" className="h-4 w-4" />
          <span>전송</span>
        </button>
      </div>
      {remaining <= 50 && (
        <p id="chat-input-count" className="mt-1 text-right text-xs text-gray-500">
          {remaining}자 남음
        </p>
      )}
    </form>
  );
}
