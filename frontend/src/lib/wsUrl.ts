interface PageLocation {
  protocol: string;
  hostname: string;
}

/**
 * 백엔드 WebSocket 기본 주소를 결정한다.
 * - 환경변수가 있으면 사용하고, 없으면 현재 호스트의 8000 포트 (로컬/같은 LAN 모바일 테스트용)
 * - HTTPS 페이지에서 ws:// 는 Mixed Content 로 차단되므로 wss:// 로 올린다.
 */
export function resolveWsBaseUrl(envUrl: string | undefined, location: PageLocation): string {
  const secure = location.protocol === 'https:';
  let url = envUrl?.trim() || `${secure ? 'wss' : 'ws'}://${location.hostname}:8000`;
  url = url.replace(/\/+$/, '');
  if (secure && url.startsWith('ws://')) url = `wss://${url.slice('ws://'.length)}`;
  return url;
}

export function buildSocketUrl(baseUrl: string, nickname: string, sessionId: string): string {
  return `${baseUrl}/ws/${encodeURIComponent(nickname)}?session=${encodeURIComponent(sessionId)}`;
}

export function createSessionId(): string {
  // crypto.randomUUID 는 보안 컨텍스트(HTTPS/localhost)에서만 동작한다.
  // LAN IP(http://192.168...)로 모바일 테스트할 때를 위해 대체 구현을 둔다.
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' && globalThis.isSecureContext) {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}
