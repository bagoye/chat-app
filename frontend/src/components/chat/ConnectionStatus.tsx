import type { ConnectionStatus as Status } from '@/types/chat';

const STATUS_META: Record<Status, { label: string; dot: string; text: string }> = {
  idle: { label: '대기 중', dot: 'bg-gray-400', text: 'text-gray-600' },
  connecting: { label: '연결 중', dot: 'bg-amber-500 animate-pulse', text: 'text-amber-700' },
  connected: { label: '연결됨', dot: 'bg-emerald-500', text: 'text-emerald-700' },
  reconnecting: { label: '재연결 중', dot: 'bg-amber-500 animate-pulse', text: 'text-amber-700' },
  disconnected: { label: '연결 끊김', dot: 'bg-red-500', text: 'text-red-700' },
  error: { label: '연결 오류', dot: 'bg-red-500', text: 'text-red-700' },
};

interface Props {
  status: Status;
  reconnectAttempt?: number;
  maxAttempts?: number;
}

export function ConnectionStatus({ status, reconnectAttempt = 0, maxAttempts }: Props) {
  const meta = STATUS_META[status];
  const detail = status === 'reconnecting' && reconnectAttempt > 0 && maxAttempts ? ` (${reconnectAttempt}/${maxAttempts})` : '';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`inline-flex items-center gap-1.5 rounded-full border border-gray-200 bg-white px-2.5 py-1 text-xs font-medium ${meta.text}`}
    >
      <span aria-hidden="true" className={`h-2 w-2 rounded-full ${meta.dot}`} />
      <span>
        <span className="sr-only">연결 상태: </span>
        {meta.label}
        {detail}
      </span>
    </div>
  );
}
