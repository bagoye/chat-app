import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MockWebSocket } from '@/test/MockWebSocket';

import HomePage from './page';

beforeEach(() => {
  MockWebSocket.reset();
  vi.stubGlobal('WebSocket', MockWebSocket);
});
afterEach(() => vi.unstubAllGlobals());

describe('HomePage 흐름', () => {
  it('입장 -> 중복 닉네임 거절 -> 입장 화면으로 돌아가 오류 표시', async () => {
    const user = userEvent.setup();
    render(<HomePage />);

    await user.type(screen.getByLabelText('닉네임'), 'alice{Enter}');
    expect(screen.getByLabelText('메시지 입력')).toBeInTheDocument();
    expect(MockWebSocket.latest().url).toMatch(/\/ws\/alice\?session=/);

    act(() => MockWebSocket.latest().serverOpen());
    act(() => MockWebSocket.latest().serverClose(4001));

    expect(screen.getByRole('alert')).toHaveTextContent('이미 사용 중인 닉네임');
    expect(screen.getByLabelText('닉네임')).toHaveValue('alice');
  });

  it('나가기를 누르면 연결을 닫고 입장 화면으로 돌아간다', async () => {
    const user = userEvent.setup();
    render(<HomePage />);
    await user.type(screen.getByLabelText('닉네임'), 'alice{Enter}');
    act(() => MockWebSocket.latest().serverOpen());
    const socket = MockWebSocket.latest();

    await user.click(screen.getByRole('button', { name: /나가기/ }));
    expect(socket.closedByClient).toEqual({ code: 1000 });
    expect(screen.getByLabelText('닉네임')).toBeInTheDocument();
    expect(MockWebSocket.active()).toHaveLength(0);
  });
});
