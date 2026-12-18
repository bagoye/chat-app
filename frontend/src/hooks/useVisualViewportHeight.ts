'use client';

import { useEffect, useState } from 'react';

/**
 * 모바일 키보드가 올라오면 visualViewport 높이가 줄어든다.
 * 채팅 화면 높이를 여기에 맞춰 입력창이 키보드에 가려지지 않게 한다.
 * (visualViewport 미지원 브라우저는 CSS 100dvh 로 대체)
 */
export function useVisualViewportHeight(): number | null {
  const [height, setHeight] = useState<number | null>(null);

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => setHeight(vv.height);
    update();
    vv.addEventListener('resize', update);
    return () => vv.removeEventListener('resize', update);
  }, []);

  return height;
}
