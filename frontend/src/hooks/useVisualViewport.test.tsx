import { act, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ChatRoom } from '@/components/chat/ChatRoom';
import { MockWebSocket } from '@/test/MockWebSocket';

import { useVisualViewport } from './useVisualViewport';

/** 모바일 브라우저의 visualViewport 흉내 */
class FakeVisualViewport extends EventTarget {
  height = 800;
  offsetTop = 0;
  scale = 1;

  /** iOS Safari: 키보드가 열리면 보이는 높이가 줄고(resize), 이어서 페이지가 위로 밀린다(scroll) */
  openKeyboard() {
    act(() => {
      this.height = 450;
      this.dispatchEvent(new Event('resize'));
    });
    act(() => {
      this.offsetTop = 350;
      this.dispatchEvent(new Event('scroll'));
    });
  }
}

let vv: FakeVisualViewport;

beforeEach(() => {
  vv = new FakeVisualViewport();
  Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true });
});

afterEach(() => {
  Object.defineProperty(window, 'visualViewport', { value: undefined, configurable: true });
});

describe('useVisualViewport', () => {
  it('키보드가 열리면 줄어든 높이와 밀린 위치를 모두 반영한다', () => {
    const { result } = renderHook(() => useVisualViewport());
    expect(result.current).toEqual({ height: 800, offsetTop: 0 });

    vv.openKeyboard();
    expect(result.current).toEqual({ height: 450, offsetTop: 350 });
  });

  it('확대(핀치 줌) 중에는 레이아웃을 건드리지 않는다', () => {
    const { result } = renderHook(() => useVisualViewport());
    act(() => {
      vv.scale = 2;
      vv.height = 400;
      vv.dispatchEvent(new Event('resize'));
    });
    expect(result.current).toBeNull();
  });

  it('언마운트하면 이벤트 리스너를 제거한다', () => {
    const remove = vi.spyOn(vv, 'removeEventListener');
    const { unmount } = renderHook(() => useVisualViewport());
    unmount();
    expect(remove.mock.calls.map((c) => c[0]).sort()).toEqual(['resize', 'scroll']);
  });
});

describe('ChatRoom + 모바일 키보드', () => {
  beforeEach(() => {
    MockWebSocket.reset();
    vi.stubGlobal('WebSocket', MockWebSocket);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('채팅 화면이 보이는 영역에 정확히 겹친다 (헤더가 위로 밀려 가려지지 않음)', () => {
    render(<ChatRoom nickname="alice" wsBaseUrl="ws://test" onLeave={vi.fn()} onRejected={vi.fn()} />);
    vv.openKeyboard();

    const room = screen.getByTestId('chat-room');
    expect(room).toHaveStyle({ position: 'fixed', top: '350px', height: '450px' });
  });
});
