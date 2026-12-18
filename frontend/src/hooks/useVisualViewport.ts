'use client';

import { useEffect, useState } from 'react';

export interface ViewportBox {
  height: number;
  offsetTop: number;
}

/**
 * 모바일 키보드가 올라왔을 때 "실제로 보이는 영역"을 추적한다.
 *
 * iOS Safari 는 키보드가 열리면 레이아웃 높이를 줄이지 않고 페이지를 위로 밀어(offsetTop)
 * 입력창을 보여준다. 높이만 맞추면 화면 위쪽(헤더·메시지)이 밀려 올라가 가려지므로
 * 높이와 위치를 함께 반환해 채팅 화면이 보이는 영역에 정확히 겹치도록 한다.
 *
 * 확대(핀치 줌) 중에는 null 을 반환해 레이아웃을 건드리지 않는다.
 */
export function useVisualViewport(): ViewportBox | null {
  const [box, setBox] = useState<ViewportBox | null>(null);

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;

    const update = () => {
      if (Math.abs(vv.scale - 1) > 0.01) {
        setBox(null);
        return;
      }
      // 이벤트 시점의 값을 바로 읽는다 (updater 안에서 읽으면 렌더 시점 값이 된다)
      const next = { height: vv.height, offsetTop: vv.offsetTop };
      setBox((prev) => (prev && prev.height === next.height && prev.offsetTop === next.offsetTop ? prev : next));
    };

    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, []);

  return box;
}
