import { CloseCode, type FatalReason, type ServerEvent } from '@/types/chat';

const isString = (v: unknown): v is string => typeof v === 'string';

/** 서버 데이터도 신뢰하지 않고 형식을 확인한다. 잘못된 데이터는 null. */
export function parseServerEvent(raw: unknown): ServerEvent | null {
  if (!isString(raw)) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null) return null;
  const d = data as Record<string, unknown>;

  switch (d.type) {
    case 'message':
      return isString(d.id) && isString(d.sender) && isString(d.content) && isString(d.timestamp)
        ? (d as unknown as ServerEvent)
        : null;
    case 'system':
      return isString(d.id) &&
        (d.event === 'join' || d.event === 'leave') &&
        isString(d.nickname) &&
        isString(d.content) &&
        isString(d.timestamp)
        ? (d as unknown as ServerEvent)
        : null;
    case 'users':
      return Array.isArray(d.users) && d.users.every(isString) ? (d as unknown as ServerEvent) : null;
    case 'error':
      return isString(d.code) && isString(d.message) ? (d as unknown as ServerEvent) : null;
    case 'pong':
      return { type: 'pong' };
    default:
      return null;
  }
}

export function fatalReasonFromCloseCode(code: number): FatalReason | null {
  switch (code) {
    case CloseCode.DUPLICATE_NICKNAME:
      return 'duplicate_nickname';
    case CloseCode.INVALID_NICKNAME:
      return 'invalid_nickname';
    case CloseCode.SESSION_REPLACED:
      return 'session_replaced';
    default:
      return null;
  }
}

export const FATAL_MESSAGES: Record<FatalReason, string> = {
  duplicate_nickname: '이미 사용 중인 닉네임입니다. 다른 닉네임을 입력해 주세요.',
  invalid_nickname: '사용할 수 없는 닉네임입니다.',
  session_replaced: '같은 세션의 다른 연결이 생겨 이 연결이 종료되었습니다.',
};
