'use client';

import { MessageCircle } from 'lucide-react';
import { useState, type FormEvent } from 'react';

import { validateNickname } from '@/lib/validation';

interface Props {
  defaultNickname?: string;
  /** 서버가 거절한 이유 (예: 중복 닉네임) */
  serverError?: string | null;
  onSubmit: (nickname: string) => void;
}

export function NicknameForm({ defaultNickname = '', serverError, onSubmit }: Props) {
  const [nickname, setNickname] = useState(defaultNickname);
  const [submitted, setSubmitted] = useState(false);
  const [showServerError, setShowServerError] = useState(Boolean(serverError));

  // 한 번 제출을 시도한 뒤부터 입력할 때마다 즉시 검사한다.
  const clientError = submitted ? validateNickname(nickname) : null;
  const error = clientError ?? (showServerError ? serverError : null);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (validateNickname(nickname)) return;
    onSubmit(nickname.trim());
  };

  return (
    <main className="flex min-h-dvh items-center justify-center bg-gray-50 px-4">
      <div className="w-full max-w-sm rounded-2xl border border-gray-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="mb-6 flex flex-col items-center text-center">
          <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50">
            <MessageCircle aria-hidden="true" className="h-6 w-6 text-indigo-600" />
          </span>
          <h1 className="text-xl font-semibold text-gray-900">Bagoye Chat</h1>
          <p className="mt-1 text-sm text-gray-600">닉네임을 정하고 실시간 채팅방에 참여하세요.</p>
        </div>

        <form onSubmit={handleSubmit} noValidate>
          <label htmlFor="nickname" className="mb-1.5 block text-sm font-medium text-gray-800">
            닉네임
          </label>
          <input
            id="nickname"
            name="nickname"
            value={nickname}
            onChange={(e) => {
              setNickname(e.target.value);
              setShowServerError(false);
            }}
            autoComplete="off"
            autoFocus
            maxLength={20}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'nickname-error' : 'nickname-hint'}
            className={`w-full rounded-xl border bg-white px-3.5 py-2.5 text-base text-gray-900 focus:outline-none focus:ring-2 sm:text-sm ${
              error
                ? 'border-red-500 focus:ring-red-500/30'
                : 'border-gray-300 focus:border-indigo-500 focus:ring-indigo-500/30'
            }`}
          />
          {error ? (
            <p id="nickname-error" role="alert" className="mt-1.5 text-sm text-red-700">
              {error}
            </p>
          ) : (
            <p id="nickname-hint" className="mt-1.5 text-xs text-gray-500">
              2~12자, 한글·영문·숫자·밑줄(_)
            </p>
          )}
          <button
            type="submit"
            className="mt-5 w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
          >
            채팅방 입장
          </button>
        </form>
      </div>
    </main>
  );
}
