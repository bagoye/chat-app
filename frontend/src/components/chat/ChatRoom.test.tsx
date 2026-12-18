import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MockWebSocket } from '@/test/MockWebSocket';

import { ChatRoom } from './ChatRoom';

const ws = () => MockWebSocket.latest();
const ts = '2026-01-01T03:05:00Z';

const renderRoom = (props: Partial<React.ComponentProps<typeof ChatRoom>> = {}) => {
  const onLeave = vi.fn();
  const onRejected = vi.fn();
  render(
    <ChatRoom
      nickname="alice"
      wsBaseUrl="ws://test"
      onLeave={onLeave}
      onRejected={onRejected}
      socketOptions={{ getDelay: () => 1000 }}
      {...props}
    />,
  );
  return { onLeave, onRejected };
};

beforeEach(() => {
  vi.useFakeTimers();
  MockWebSocket.reset();
  vi.stubGlobal('WebSocket', MockWebSocket);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('ChatRoom', () => {
  it('연결 상태에 따라 전송 버튼이 활성화된다', () => {
    renderRoom();
    const input = screen.getByLabelText('메시지 입력');
    fireEvent.change(input, { target: { value: '안녕' } });

    expect(screen.getByRole('status')).toHaveTextContent('연결 중');
    expect(screen.getByRole('button', { name: '전송' })).toBeDisabled();

    act(() => ws().serverOpen());
    expect(screen.getByRole('status')).toHaveTextContent('연결됨');
    expect(screen.getByRole('button', { name: '전송' })).toBeEnabled();
  });

  it('메시지를 보내고, 수신한 메시지를 내 것/남의 것으로 구분해 표시한다', () => {
    renderRoom();
    act(() => ws().serverOpen());

    fireEvent.change(screen.getByLabelText('메시지 입력'), { target: { value: '안녕 bob' } });
    fireEvent.click(screen.getByRole('button', { name: '전송' }));
    expect(ws().sentJson()).toEqual([{ type: 'message', content: '안녕 bob' }]);

    act(() => {
      ws().serverSend({ type: 'system', id: 's1', event: 'join', nickname: 'bob', content: 'bob님이 입장했습니다.', timestamp: ts });
      ws().serverSend({ type: 'message', id: 'm1', sender: 'alice', content: '안녕 bob', timestamp: ts });
      ws().serverSend({ type: 'message', id: 'm2', sender: 'bob', content: '<b>hi</b>', timestamp: ts });
    });

    const log = screen.getByRole('log', { name: '채팅 메시지' });
    expect(within(log).getByText('bob님이 입장했습니다.')).toBeInTheDocument();
    const mine = within(log).getByText('안녕 bob').closest('li')!;
    const theirs = within(log).getByText('<b>hi</b>').closest('li')!; // HTML 로 해석되지 않음
    expect(mine).toHaveAttribute('data-mine', 'true');
    expect(within(mine).getByText('내 메시지')).toBeInTheDocument();
    expect(theirs).toHaveAttribute('data-mine', 'false');
    expect(within(theirs).getByText('bob')).toBeInTheDocument();
    expect(within(theirs).getByText(/\d{2}:\d{2}/)).toHaveAttribute('dateTime', ts);
  });

  it('접속자 목록과 접속자 수를 표시한다', () => {
    renderRoom();
    act(() => ws().serverOpen());
    act(() => ws().serverSend({ type: 'users', users: ['bob', 'alice'] }));

    const list = screen.getAllByRole('list', { name: '현재 접속자' })[0];
    expect(within(list).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Aalice나', 'Bbob']);
    expect(screen.getByRole('button', { name: /접속자 목록/ })).toHaveTextContent('2');
  });

  it('모바일 접속자 목록 버튼은 aria-expanded 로 상태를 알린다', () => {
    renderRoom();
    const toggle = screen.getByRole('button', { name: /접속자 목록/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(document.getElementById('mobile-user-list')).toBeInTheDocument();
  });

  it('연결이 끊기면 재연결 안내를, 최종 실패 시 다시 연결 버튼을 보여준다', () => {
    renderRoom({ socketOptions: { getDelay: () => 1000, maxReconnectAttempts: 1 } });
    act(() => ws().serverOpen());

    act(() => ws().serverClose(1006));
    expect(screen.getByText(/다시 연결하는 중입니다/)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('재연결 중');

    act(() => vi.advanceTimersByTime(1000));
    act(() => ws().serverClose(1006));
    expect(screen.getByRole('alert')).toHaveTextContent('서버에 연결할 수 없습니다');

    const before = MockWebSocket.instances.length;
    fireEvent.click(screen.getByRole('button', { name: '다시 연결' }));
    expect(MockWebSocket.instances).toHaveLength(before + 1);
  });

  it('중복 닉네임이면 onRejected 로 사유를 전달한다', () => {
    const { onRejected } = renderRoom();
    act(() => ws().serverOpen());
    act(() => ws().serverClose(4001));
    expect(onRejected).toHaveBeenCalledWith('이미 사용 중인 닉네임입니다. 다른 닉네임을 입력해 주세요.');
  });

  it('서버 오류(속도 제한)를 알림으로 보여주고 잠시 후 숨긴다', () => {
    renderRoom();
    act(() => ws().serverOpen());
    act(() => ws().serverSend({ type: 'error', code: 'RATE_LIMITED', message: '메시지를 너무 빠르게 보내고 있습니다.' }));
    expect(screen.getByRole('alert')).toHaveTextContent('너무 빠르게');
    act(() => vi.advanceTimersByTime(4000));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('나가기 버튼은 onLeave 를 호출한다', () => {
    const { onLeave } = renderRoom();
    fireEvent.click(screen.getByRole('button', { name: /나가기/ }));
    expect(onLeave).toHaveBeenCalled();
  });
});
