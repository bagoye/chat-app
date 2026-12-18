import type { ConnectionStatus, FatalReason, ServerErrorCode, ServerEvent, TimelineItem } from '@/types/chat';

/** 메모리 사용을 제한하기 위해 화면에 유지하는 최대 항목 수 */
export const MAX_TIMELINE_ITEMS = 300;

export interface ChatState {
  status: ConnectionStatus;
  timeline: TimelineItem[];
  users: string[];
  /** 현재 재접속 시도 횟수 (1부터) */
  reconnectAttempt: number;
  fatal: FatalReason | null;
  /** 서버가 보낸 일시적 오류 (속도 제한 등) */
  notice: { code: ServerErrorCode; message: string } | null;
}

export const initialChatState: ChatState = {
  status: 'idle',
  timeline: [],
  users: [],
  reconnectAttempt: 0,
  fatal: null,
  notice: null,
};

export type ChatAction =
  | { type: 'connecting'; attempt: number }
  | { type: 'open' }
  | { type: 'reconnect_scheduled'; attempt: number }
  | { type: 'gave_up' }
  | { type: 'fatal'; reason: FatalReason }
  | { type: 'server_event'; event: ServerEvent }
  | { type: 'dismiss_notice' };

export function chatReducer(state: ChatState, action: ChatAction): ChatState {
  switch (action.type) {
    case 'connecting':
      return {
        ...state,
        status: action.attempt > 0 ? 'reconnecting' : 'connecting',
        reconnectAttempt: action.attempt,
        fatal: null,
      };
    case 'open':
      return { ...state, status: 'connected', reconnectAttempt: 0, fatal: null };
    case 'reconnect_scheduled':
      return { ...state, status: 'reconnecting', reconnectAttempt: action.attempt };
    case 'gave_up':
      return { ...state, status: 'disconnected' };
    case 'fatal':
      return { ...state, status: 'error', fatal: action.reason };
    case 'dismiss_notice':
      return { ...state, notice: null };
    case 'server_event':
      return applyServerEvent(state, action.event);
  }
}

function applyServerEvent(state: ChatState, event: ServerEvent): ChatState {
  switch (event.type) {
    case 'message':
    case 'system': {
      // 같은 id 가 다시 오면 무시 (중복 렌더링 방지)
      if (state.timeline.some((item) => item.id === event.id)) return state;
      const timeline = [...state.timeline, event];
      return { ...state, timeline: timeline.slice(-MAX_TIMELINE_ITEMS) };
    }
    case 'users':
      return { ...state, users: event.users };
    case 'error':
      return { ...state, notice: { code: event.code, message: event.message } };
    case 'pong':
      return state;
  }
}
