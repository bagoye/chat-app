'use client';

import { useCallback, useEffect, useReducer, useRef, useState } from 'react';

import { chatReducer, initialChatState } from '@/lib/chatReducer';
import { fatalReasonFromCloseCode, parseServerEvent } from '@/lib/protocol';
import { getReconnectDelay } from '@/lib/reconnect';
import { MAX_MESSAGE_LENGTH } from '@/lib/validation';
import { buildSocketUrl } from '@/lib/wsUrl';
import { CloseCode, type ClientEvent } from '@/types/chat';

export interface ChatSocketOptions {
  maxReconnectAttempts?: number;
  /** attempt(0부터) -> 대기 ms */
  getDelay?: (attempt: number) => number;
  heartbeatIntervalMs?: number;
  heartbeatTimeoutMs?: number;
}

const DEFAULT_OPTIONS: Required<ChatSocketOptions> = {
  maxReconnectAttempts: 5,
  getDelay: (attempt) => getReconnectDelay(attempt),
  heartbeatIntervalMs: 25_000,
  heartbeatTimeoutMs: 10_000,
};

interface UseChatSocketParams {
  baseUrl: string;
  nickname: string;
  sessionId: string;
  options?: ChatSocketOptions;
}

export function useChatSocket({ baseUrl, nickname, sessionId, options }: UseChatSocketParams) {
  const [state, dispatch] = useReducer(chatReducer, initialChatState);
  // 수동 재시도: 값이 바뀌면 effect 가 정리 후 다시 실행된다.
  const [connectKey, setConnectKey] = useState(0);
  const socketRef = useRef<WebSocket | null>(null);
  // 옵션 객체가 렌더마다 새로 만들어져도 재연결되지 않도록 ref 로 읽는다.
  const optionsRef = useRef({ ...DEFAULT_OPTIONS, ...options });
  optionsRef.current = { ...DEFAULT_OPTIONS, ...options };

  useEffect(() => {
    // 이 effect 실행에 속한 변수들. 정리(cleanup) 후에는 disposed=true 가 되어
    // 늦게 도착한 이벤트(이전 소켓의 onclose 등)가 상태를 바꾸지 못한다.
    let disposed = false;
    // 중복 닉네임 등 재시도해도 소용없는 종료 후에는 어떤 경로로도 재접속하지 않는다.
    let stopped = false;
    let socket: WebSocket | null = null;
    let attempt = 0;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    let heartbeatTimer: ReturnType<typeof setInterval> | undefined;
    let pongTimer: ReturnType<typeof setTimeout> | undefined;

    const clearTimers = () => {
      clearTimeout(reconnectTimer);
      clearInterval(heartbeatTimer);
      clearTimeout(pongTimer);
      reconnectTimer = heartbeatTimer = pongTimer = undefined;
    };

    const detach = (ws: WebSocket) => {
      ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null;
    };

    const handleClose = (ws: WebSocket, code: number) => {
      if (disposed || socket !== ws) return;
      clearTimers();
      socket = null;
      socketRef.current = null;

      const fatal = fatalReasonFromCloseCode(code);
      if (fatal) {
        stopped = true;
        dispatch({ type: 'fatal', reason: fatal });
        return;
      }
      const { maxReconnectAttempts, getDelay } = optionsRef.current;
      if (attempt >= maxReconnectAttempts) {
        dispatch({ type: 'gave_up' });
        return;
      }
      const delay = getDelay(attempt);
      attempt += 1;
      dispatch({ type: 'reconnect_scheduled', attempt });
      reconnectTimer = setTimeout(connect, delay);
    };

    const startHeartbeat = (ws: WebSocket) => {
      const { heartbeatIntervalMs, heartbeatTimeoutMs } = optionsRef.current;
      heartbeatTimer = setInterval(() => {
        if (ws.readyState !== WebSocket.OPEN) return;
        ws.send(JSON.stringify({ type: 'ping' } satisfies ClientEvent));
        if (pongTimer === undefined) {
          // 응답이 없으면 반쯤 끊긴(half-open) 연결로 보고 직접 끊고 재접속한다.
          pongTimer = setTimeout(() => {
            detach(ws);
            ws.close();
            handleClose(ws, 4000);
          }, heartbeatTimeoutMs);
        }
      }, heartbeatIntervalMs);
    };

    function connect() {
      if (disposed) return;
      clearTimers();
      dispatch({ type: 'connecting', attempt });

      const ws = new WebSocket(buildSocketUrl(baseUrl, nickname, sessionId));
      socket = ws;
      socketRef.current = ws;

      ws.onopen = () => {
        if (disposed || socket !== ws) return;
        attempt = 0;
        dispatch({ type: 'open' });
        startHeartbeat(ws);
      };
      ws.onmessage = (e: MessageEvent) => {
        if (disposed || socket !== ws) return;
        // 어떤 메시지든 받았다면 연결은 살아 있다.
        clearTimeout(pongTimer);
        pongTimer = undefined;
        const event = parseServerEvent(e.data);
        if (event && event.type !== 'pong') dispatch({ type: 'server_event', event });
      };
      // onerror 다음에는 항상 onclose 가 오므로 재접속 판단은 onclose 한 곳에서 한다.
      ws.onclose = (e: CloseEvent) => handleClose(ws, e.code);
    }

    // 네트워크가 복구되면 백오프 대기 없이 바로 다시 시도한다.
    const handleOnline = () => {
      if (disposed || stopped || socket !== null) return;
      attempt = 0;
      connect();
    };

    connect();
    window.addEventListener('online', handleOnline);

    return () => {
      disposed = true;
      clearTimers();
      window.removeEventListener('online', handleOnline);
      if (socket) {
        detach(socket);
        socket.close(CloseCode.NORMAL);
      }
      socket = null;
      socketRef.current = null;
    };
  }, [baseUrl, nickname, sessionId, connectKey]);

  /** 연결되어 있을 때만 전송한다. 전송 여부를 반환. */
  const sendMessage = useCallback((text: string): boolean => {
    const ws = socketRef.current;
    const content = text.trim();
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    if (!content || content.length > MAX_MESSAGE_LENGTH) return false;
    ws.send(JSON.stringify({ type: 'message', content } satisfies ClientEvent));
    return true;
  }, []);

  const reconnect = useCallback(() => setConnectKey((k) => k + 1), []);
  const dismissNotice = useCallback(() => dispatch({ type: 'dismiss_notice' }), []);

  return { ...state, sendMessage, reconnect, dismissNotice };
}
