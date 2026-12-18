'use client';

import { useEffect, type RefObject } from 'react';

/** 이 속성이 붙은 요소 안에서만 터치 스크롤을 허용한다. */
export const SCROLL_AREA_ATTR = 'data-scroll-area';

/**
 * 모바일 키보드가 열려도 채팅 화면이 "실제로 보이는 영역"에 붙어 있도록 한다.
 *
 * iOS Safari 는 키보드가 열리면 레이아웃 높이를 줄이지 않고 페이지를 위로 밀어(offsetTop)
 * 입력창을 보여준다. 키보드가 열린 동안에는 사용자가 페이지 자체를 끌 수도 있다.
 *
 * 1) visualViewport 의 높이·위치를 React 렌더링 없이 DOM 에 바로 반영한다.
 *    (상태로 관리하면 한두 프레임 늦게 따라가며 "올라갔다 툭 내려오는" 현상이 생긴다)
 * 2) 스크롤 영역 밖에서의 터치 이동을 막아 페이지가 끌려 움직이지 않게 한다.
 *
 * 확대(핀치 줌) 중에는 보정을 해제해 확대 기능을 방해하지 않는다.
 */
export function useVisualViewport(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    const vv = window.visualViewport;
    if (!el || !vv) return;

    const apply = () => {
      if (Math.abs(vv.scale - 1) > 0.01) {
        el.style.removeProperty('height');
        el.style.removeProperty('transform');
        return;
      }
      el.style.height = `${vv.height}px`;
      el.style.transform = vv.offsetTop > 0 ? `translate3d(0, ${vv.offsetTop}px, 0)` : '';
    };

    const preventPagePan = (e: TouchEvent) => {
      if (e.touches.length > 1) return; // 두 손가락(확대)은 허용
      const target = e.target as Element | null;
      if (target?.closest(`[${SCROLL_AREA_ATTR}]`)) return;
      e.preventDefault();
    };

    apply();
    vv.addEventListener('resize', apply);
    vv.addEventListener('scroll', apply);
    el.addEventListener('touchmove', preventPagePan, { passive: false });
    return () => {
      vv.removeEventListener('resize', apply);
      vv.removeEventListener('scroll', apply);
      el.removeEventListener('touchmove', preventPagePan);
      el.style.removeProperty('height');
      el.style.removeProperty('transform');
    };
  }, [ref]);
}
