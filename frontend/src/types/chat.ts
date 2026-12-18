/**
 * 클라이언트-서버 WebSocket 메시지 타입.
 * backend/schemas.py 와 1:1로 대응한다.
 */

export type ConnectionStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected'
  | 'error';

// ---- Server -> Client ----
export interface ChatMessageEvent {
  type: 'message';
  id: string;
  sender: string;
  content: string;
  timestamp: string; // ISO 8601 (UTC)
}

export interface SystemEvent {
  type: 'system';
  id: string;
  event: 'join' | 'leave';
  nickname: string;
  content: string;
  timestamp: string;
}

export interface UsersEvent {
  type: 'users';
  users: string[];
}

export type ServerErrorCode = 'EMPTY_MESSAGE' | 'MESSAGE_TOO_LONG' | 'INVALID_FORMAT' | 'RATE_LIMITED';

export interface ErrorEvent {
  type: 'error';
  code: ServerErrorCode;
  message: string;
}

export interface PongEvent {
  type: 'pong';
}

export type ServerEvent = ChatMessageEvent | SystemEvent | UsersEvent | ErrorEvent | PongEvent;

/** 화면에 시간순으로 표시되는 항목 */
export type TimelineItem = ChatMessageEvent | SystemEvent;

// ---- Client -> Server ----
export type ClientEvent = { type: 'message'; content: string } | { type: 'ping' };

// ---- Close codes ----
export const CloseCode = {
  NORMAL: 1000,
  DUPLICATE_NICKNAME: 4001,
  INVALID_NICKNAME: 4002,
  SESSION_REPLACED: 4003,
} as const;

/** 재접속해도 해결되지 않는 종료 사유 */
export type FatalReason = 'duplicate_nickname' | 'invalid_nickname' | 'session_replaced';
