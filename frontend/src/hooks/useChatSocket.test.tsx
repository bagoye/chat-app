import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MockWebSocket } from '@/test/MockWebSocket';

import { useChatSocket, type ChatSocketOptions } from './useChatSocket';

const options: ChatSocketOptions = {
  maxReconnectAttempts: 3,
  getDelay: (attempt) => 1000 * 2 ** attempt, // 지터 없이 결정적으로
  heartbeatIntervalMs: 25_000,
  heartbeatTimeoutMs: 10_000,
};

const render = (reactStrictMode = false) =>
  renderHook(() => useChatSocket({ baseUrl: 'ws://test', nickname: 'alice', sessionId: 's1', options }), {
    reactStrictMode,
  });

const ws = () => MockWebSocket.latest();
const openLatest = () => act(() => ws().serverOpen());

beforeEach(() => {
  vi.useFakeTimers();
  MockWebSocket.reset();
  vi.stubGlobal('WebSocket', MockWebSocket);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('useChatSocket: 연결', () => {
  it('connecting -> connected, 닉네임과 세션을 URL 에 담는다', () => {
    const { result } = render();
    expect(result.current.status).toBe('connecting');
    expect(ws().url).toBe('ws://test/ws/alice?session=s1');

    openLatest();
    expect(result.current.status).toBe('connected');
  });

  it('React Strict Mode 에서도 열린 연결은 하나뿐이다', () => {
    render(true);
    // Strict Mode 는 effect 를 mount -> cleanup -> mount 로 두 번 실행한다.
    expect(MockWebSocket.instances).toHaveLength(2);
    expect(MockWebSocket.instances[0].closedByClient).toEqual({ code: 1000 });
    expect(MockWebSocket.active()).toHaveLength(1);
  });

  it('부모가 다시 렌더링되어도 새 연결을 만들지 않는다', () => {
    const { rerender } = render();
    openLatest();
    rerender();
    rerender();
    expect(MockWebSocket.instances).toHaveLength(1);
  });

  it('수신한 메시지와 접속자 목록을 상태에 반영한다', () => {
    const { result } = render();
    openLatest();
    act(() => {
      ws().serverSend({ type: 'users', users: ['alice', 'bob'] });
      ws().serverSend({ type: 'message', id: 'm1', sender: 'bob', content: 'hi', timestamp: '2026-01-01T00:00:00Z' });
      ws().serverSend('broken json');
    });
    expect(result.current.users).toEqual(['alice', 'bob']);
    expect(result.current.timeline.map((m) => m.id)).toEqual(['m1']);
  });
});

describe('useChatSocket: 전송', () => {
  it('연결 전에는 전송하지 않는다', () => {
    const { result } = render();
    let sent = true;
    act(() => {
      sent = result.current.sendMessage('hi');
    });
    expect(sent).toBe(false);
    expect(ws().sent).toHaveLength(0);
  });

  it('연결 후 공백을 제거한 JSON 메시지를 보낸다', () => {
    const { result } = render();
    openLatest();
    act(() => {
      expect(result.current.sendMessage('  hi  ')).toBe(true);
      expect(result.current.sendMessage('   ')).toBe(false);
    });
    expect(ws().sentJson()).toEqual([{ type: 'message', content: 'hi' }]);
  });
});

describe('useChatSocket: 재접속', () => {
  it('비정상 종료 시 지수 백오프로 재접속한다', () => {
    const { result } = render();
    openLatest();

    act(() => ws().serverClose(1006));
    expect(result.current.status).toBe('reconnecting');
    expect(result.current.reconnectAttempt).toBe(1);

    act(() => vi.advanceTimersByTime(999));
    expect(MockWebSocket.instances).toHaveLength(1); // 아직 대기 중
    act(() => vi.advanceTimersByTime(1));
    expect(MockWebSocket.instances).toHaveLength(2);

    act(() => ws().serverClose(1006)); // 두 번째 시도 실패 -> 2초 대기
    act(() => vi.advanceTimersByTime(1999));
    expect(MockWebSocket.instances).toHaveLength(2);
    act(() => vi.advanceTimersByTime(1));
    expect(MockWebSocket.instances).toHaveLength(3);

    openLatest();
    expect(result.current).toMatchObject({ status: 'connected', reconnectAttempt: 0 });
  });

  it('최대 횟수를 넘으면 disconnected 가 되고, 수동 재시도할 수 있다', () => {
    const { result } = render();
    act(() => ws().serverClose(1006)); // 최초 연결 실패
    for (let i = 0; i < 3; i++) {
      act(() => vi.runOnlyPendingTimers());
      act(() => ws().serverClose(1006));
    }
    expect(result.current.status).toBe('disconnected');
    const count = MockWebSocket.instances.length;
    act(() => vi.advanceTimersByTime(60_000));
    expect(MockWebSocket.instances).toHaveLength(count); // 더 이상 자동 재접속 없음

    act(() => result.current.reconnect());
    expect(MockWebSocket.instances).toHaveLength(count + 1);
    expect(result.current.status).toBe('connecting');
  });

  it('중복 닉네임(4001)은 재접속하지 않고 error 상태가 된다', () => {
    const { result } = render();
    openLatest(); // 서버는 accept 후 close 하므로 open 이 먼저 온다
    act(() => ws().serverClose(4001));
    expect(result.current).toMatchObject({ status: 'error', fatal: 'duplicate_nickname' });

    act(() => vi.advanceTimersByTime(60_000));
    act(() => window.dispatchEvent(new Event('online')));
    expect(MockWebSocket.instances).toHaveLength(1);
  });

  it('네트워크가 복구되면(online) 대기 없이 바로 재접속한다', () => {
    render();
    openLatest();
    act(() => ws().serverClose(1006));
    act(() => window.dispatchEvent(new Event('online')));
    expect(MockWebSocket.instances).toHaveLength(2);
    // 예약되어 있던 재접속 타이머는 취소되어 중복 연결이 생기지 않는다
    act(() => vi.advanceTimersByTime(10_000));
    expect(MockWebSocket.instances).toHaveLength(2);
  });

  it('pong 이 오지 않으면 끊긴 연결로 보고 재접속한다', () => {
    const { result } = render();
    openLatest();
    act(() => vi.advanceTimersByTime(25_000));
    expect(ws().sentJson()).toEqual([{ type: 'ping' }]);

    act(() => vi.advanceTimersByTime(10_000));
    expect(result.current.status).toBe('reconnecting');
    expect(MockWebSocket.instances[0].readyState).toBe(MockWebSocket.CLOSED);
  });

  it('pong 을 받으면 연결을 유지한다', () => {
    const { result } = render();
    openLatest();
    act(() => vi.advanceTimersByTime(25_000));
    act(() => ws().serverSend({ type: 'pong' }));
    act(() => vi.advanceTimersByTime(20_000));
    expect(result.current.status).toBe('connected');
  });
});

describe('useChatSocket: 정리', () => {
  it('언마운트하면 연결을 닫고, 이후 재접속하지 않는다', () => {
    const { unmount } = render();
    openLatest();
    const socket = ws();
    unmount();

    expect(socket.closedByClient).toEqual({ code: 1000 });
    expect(socket.onmessage).toBeNull();
    act(() => vi.advanceTimersByTime(60_000));
    act(() => window.dispatchEvent(new Event('online')));
    expect(MockWebSocket.instances).toHaveLength(1);
  });

  it('재접속 대기 중에 언마운트하면 예약된 재접속도 취소된다', () => {
    const { unmount } = render();
    openLatest();
    act(() => ws().serverClose(1006));
    unmount();
    act(() => vi.advanceTimersByTime(60_000));
    expect(MockWebSocket.instances).toHaveLength(1);
  });
});
