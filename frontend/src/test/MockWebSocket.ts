/**
 * 테스트용 가짜 WebSocket.
 * 생성된 인스턴스를 모두 기록해 "몇 번 연결했는지", "무엇을 보냈는지"를 검증하고
 * 서버 쪽 동작(open, 메시지 수신, close code)을 테스트에서 직접 일으킨다.
 */
export class MockWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  static instances: MockWebSocket[] = [];

  readonly url: string;
  readyState = MockWebSocket.CONNECTING;
  sent: string[] = [];
  closedByClient: { code?: number } | null = null;

  onopen: ((e: Event) => void) | null = null;
  onmessage: ((e: MessageEvent) => void) | null = null;
  onclose: ((e: CloseEvent) => void) | null = null;
  onerror: ((e: Event) => void) | null = null;

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
  }

  send(data: string) {
    if (this.readyState !== MockWebSocket.OPEN) throw new Error('InvalidStateError: not open');
    this.sent.push(data);
  }

  close(code?: number) {
    if (this.readyState === MockWebSocket.CLOSED) return;
    this.closedByClient = { code };
    this.readyState = MockWebSocket.CLOSED;
    this.onclose?.({ code: code ?? 1005 } as CloseEvent);
  }

  // ---- 서버 측 동작 시뮬레이션 ----
  serverOpen() {
    this.readyState = MockWebSocket.OPEN;
    this.onopen?.(new Event('open'));
  }

  serverSend(data: unknown) {
    this.onmessage?.({ data: typeof data === 'string' ? data : JSON.stringify(data) } as MessageEvent);
  }

  serverClose(code = 1006) {
    this.readyState = MockWebSocket.CLOSED;
    if (code === 1006) this.onerror?.(new Event('error'));
    this.onclose?.({ code } as CloseEvent);
  }

  sentJson() {
    return this.sent.map((s) => JSON.parse(s));
  }

  static reset() {
    MockWebSocket.instances = [];
  }

  static latest() {
    return MockWebSocket.instances[MockWebSocket.instances.length - 1];
  }

  /** 아직 닫히지 않은 연결 */
  static active() {
    return MockWebSocket.instances.filter((ws) => ws.readyState !== MockWebSocket.CLOSED);
  }
}
