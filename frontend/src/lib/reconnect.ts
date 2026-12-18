export interface BackoffOptions {
  baseMs?: number;
  maxMs?: number;
  /** 0~1 난수. 테스트에서 고정값을 주입한다. */
  random?: () => number;
}

/**
 * 지수 백오프 + 지터.
 * attempt 0 -> ~1s, 1 -> ~2s, 2 -> ~4s ... 최대 maxMs.
 * 서버 재시작 시 모든 클라이언트가 같은 순간에 몰리지 않도록 50~100% 범위로 흔든다.
 */
export function getReconnectDelay(attempt: number, { baseMs = 1000, maxMs = 10000, random = Math.random }: BackoffOptions = {}) {
  const exp = Math.min(maxMs, baseMs * 2 ** attempt);
  return Math.round(exp * (0.5 + random() * 0.5));
}
