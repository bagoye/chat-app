import { act, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ChatRoom } from '@/components/chat/ChatRoom';
import { MockWebSocket } from '@/test/MockWebSocket';

import { SCROLL_AREA_ATTR, useVisualViewport } from './useVisualViewport';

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

  closeKeyboard() {
    act(() => {
      this.height = 800;
      this.offsetTop = 0;
      this.dispatchEvent(new Event('resize'));
    });
  }
}

function Harness() {
  const ref = useRef<HTMLDivElement>(null);
  useVisualViewport(ref);
  return (
    <div ref={ref} data-testid="root">
      <header data-testid="header">header</header>
      <div {...{ [SCROLL_AREA_ATTR]: '' }}>
        <p data-testid="message">message</p>
      </div>
    </div>
  );
}

/** 취소 가능한 touchmove 이벤트를 보내고, 기본 동작이 막혔는지 반환 */
function touchMove(target: Element, fingers = 1): boolean {
  const event = new Event('touchmove', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'touches', { value: Array.from({ length: fingers }) });
  target.dispatchEvent(event);
  return event.defaultPrevented;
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
  it('키보드가 열리면 보이는 영역의 높이와 밀린 위치를 요소에 바로 반영한다', () => {
    render(<Harness />);
    const root = screen.getByTestId('root');
    expect(root.style.height).toBe('800px');
    expect(root.style.transform).toBe('');

    vv.openKeyboard();
    expect(root.style.height).toBe('450px');
    expect(root.style.transform).toBe('translate3d(0, 350px, 0)');

    vv.closeKeyboard();
    expect(root.style.height).toBe('800px');
    expect(root.style.transform).toBe('');
  });

  it('확대(핀치 줌) 중에는 보정을 해제한다', () => {
    render(<Harness />);
    act(() => {
      vv.scale = 2;
      vv.height = 400;
      vv.dispatchEvent(new Event('resize'));
    });
    const root = screen.getByTestId('root');
    expect(root.style.height).toBe('');
    expect(root.style.transform).toBe('');
  });

  it('스크롤 영역 밖에서는 페이지가 끌려 움직이지 않게 막고, 메시지 목록 안에서는 스크롤을 허용한다', () => {
    render(<Harness />);
    expect(touchMove(screen.getByTestId('header'))).toBe(true);
    expect(touchMove(screen.getByTestId('message'))).toBe(false);
    expect(touchMove(screen.getByTestId('header'), 2)).toBe(false); // 두 손가락 확대는 허용
  });

  it('언마운트하면 리스너와 스타일을 정리한다', () => {
    const remove = vi.spyOn(vv, 'removeEventListener');
    const { unmount } = render(<Harness />);
    const root = screen.getByTestId('root');
    unmount();
    expect(remove.mock.calls.map((c) => c[0]).sort()).toEqual(['resize', 'scroll']);
    expect(root.style.height).toBe('');
    expect(touchMove(root)).toBe(false);
  });
});

describe('ChatRoom + 모바일 키보드', () => {
  beforeEach(() => {
    MockWebSocket.reset();
    vi.stubGlobal('WebSocket', MockWebSocket);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('채팅 화면이 보이는 영역에 겹치고, 메시지 목록은 스크롤 영역으로 표시된다', () => {
    render(<ChatRoom nickname="alice" wsBaseUrl="ws://test" onLeave={vi.fn()} onRejected={vi.fn()} />);
    vv.openKeyboard();

    const room = screen.getByTestId('chat-room');
    expect(room.style.height).toBe('450px');
    expect(room.style.transform).toBe('translate3d(0, 350px, 0)');

    const log = screen.getByRole('log', { name: '채팅 메시지' });
    expect(log.closest(`[${SCROLL_AREA_ATTR}]`)).not.toBeNull();
    expect(touchMove(screen.getByRole('banner'))).toBe(true); // 헤더를 끌어도 페이지가 움직이지 않음
  });
});
