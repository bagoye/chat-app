import { describe, expect, it } from 'vitest';

import { chatReducer, initialChatState, MAX_TIMELINE_ITEMS } from './chatReducer';
import { fatalReasonFromCloseCode, parseServerEvent } from './protocol';
import { getReconnectDelay } from './reconnect';
import { validateNickname } from './validation';
import { buildSocketUrl, resolveWsBaseUrl } from './wsUrl';

describe('validateNickname', () => {
  it.each(['바고예', 'alice', 'user_01', 'ab', '가나다라마바사아자차카타'])('허용: %s', (name) => {
    expect(validateNickname(name)).toBeNull();
  });

  it.each([
    ['', '닉네임을 입력해 주세요.'],
    ['   ', '닉네임을 입력해 주세요.'],
    ['a', '닉네임은 2~12자로 입력해 주세요.'],
    ['abcdefghijklm', '닉네임은 2~12자로 입력해 주세요.'],
    ['bad name', '한글, 영문, 숫자, 밑줄(_)만 사용할 수 있습니다.'],
    ['<b>hi</b>', '한글, 영문, 숫자, 밑줄(_)만 사용할 수 있습니다.'],
  ])('거부: "%s"', (name, message) => {
    expect(validateNickname(name)).toBe(message);
  });
});

describe('getReconnectDelay', () => {
  const fixed = (r: number) => ({ random: () => r });

  it('시도할수록 지수적으로 늘어난다', () => {
    expect([0, 1, 2, 3].map((a) => getReconnectDelay(a, fixed(1)))).toEqual([1000, 2000, 4000, 8000]);
  });

  it('최대값을 넘지 않는다', () => {
    expect(getReconnectDelay(10, fixed(1))).toBe(10000);
  });

  it('지터는 50~100% 범위', () => {
    expect(getReconnectDelay(2, fixed(0))).toBe(2000);
    expect(getReconnectDelay(2, fixed(0.5))).toBe(3000);
  });
});

describe('resolveWsBaseUrl', () => {
  const http = { protocol: 'http:', hostname: '192.168.0.10' };
  const https = { protocol: 'https:', hostname: 'chat.vercel.app' };

  it('환경변수가 없으면 현재 호스트의 8000 포트', () => {
    expect(resolveWsBaseUrl(undefined, http)).toBe('ws://192.168.0.10:8000');
  });

  it('끝의 슬래시를 제거한다', () => {
    expect(resolveWsBaseUrl('wss://api.example.com/', https)).toBe('wss://api.example.com');
  });

  it('HTTPS 페이지에서는 ws:// 를 wss:// 로 올린다 (Mixed Content 방지)', () => {
    expect(resolveWsBaseUrl('ws://api.example.com', https)).toBe('wss://api.example.com');
  });

  it('닉네임을 URL 인코딩한다', () => {
    expect(buildSocketUrl('ws://h', '바고예', 's 1')).toBe('ws://h/ws/%EB%B0%94%EA%B3%A0%EC%98%88?session=s%201');
  });
});

describe('parseServerEvent', () => {
  it('정상 메시지를 파싱한다', () => {
    const msg = { type: 'message', id: '1', sender: 'a', content: 'hi', timestamp: '2026-01-01T00:00:00Z' };
    expect(parseServerEvent(JSON.stringify(msg))).toEqual(msg);
  });

  it.each([
    'not json',
    'null',
    JSON.stringify({ type: 'unknown' }),
    JSON.stringify({ type: 'message', id: '1', sender: 'a' }),
    JSON.stringify({ type: 'users', users: ['a', 1] }),
    JSON.stringify({ type: 'system', id: '1', event: 'kick', nickname: 'a', content: '', timestamp: '' }),
  ])('잘못된 데이터는 null: %s', (raw) => {
    expect(parseServerEvent(raw)).toBeNull();
  });

  it('close code 를 치명적 사유로 변환한다', () => {
    expect(fatalReasonFromCloseCode(4001)).toBe('duplicate_nickname');
    expect(fatalReasonFromCloseCode(1006)).toBeNull();
    expect(fatalReasonFromCloseCode(1000)).toBeNull();
  });
});

describe('chatReducer', () => {
  const message = (id: string) =>
    ({ type: 'message', id, sender: 'a', content: id, timestamp: '2026-01-01T00:00:00Z' }) as const;

  it('같은 id 의 메시지는 한 번만 추가한다', () => {
    let state = chatReducer(initialChatState, { type: 'server_event', event: message('1') });
    state = chatReducer(state, { type: 'server_event', event: message('1') });
    expect(state.timeline).toHaveLength(1);
  });

  it(`최근 ${MAX_TIMELINE_ITEMS}개만 유지한다`, () => {
    let state = initialChatState;
    for (let i = 0; i < MAX_TIMELINE_ITEMS + 5; i++) {
      state = chatReducer(state, { type: 'server_event', event: message(String(i)) });
    }
    expect(state.timeline).toHaveLength(MAX_TIMELINE_ITEMS);
    expect(state.timeline[0].id).toBe('5');
  });

  it('users 이벤트는 목록을 교체한다 (서버가 기준)', () => {
    let state = chatReducer(initialChatState, { type: 'server_event', event: { type: 'users', users: ['a', 'b'] } });
    state = chatReducer(state, { type: 'server_event', event: { type: 'users', users: ['a'] } });
    expect(state.users).toEqual(['a']);
  });

  it('연결 상태 전이', () => {
    let s = chatReducer(initialChatState, { type: 'connecting', attempt: 0 });
    expect(s.status).toBe('connecting');
    s = chatReducer(s, { type: 'reconnect_scheduled', attempt: 1 });
    expect(s.status).toBe('reconnecting');
    s = chatReducer(s, { type: 'connecting', attempt: 1 });
    expect(s.status).toBe('reconnecting');
    s = chatReducer(s, { type: 'open' });
    expect(s).toMatchObject({ status: 'connected', reconnectAttempt: 0 });
  });
});
