interface Props {
  users: string[];
  me: string;
}

export function UserList({ users, me }: Props) {
  // 나를 맨 위에 표시
  const sorted = [...users].sort((a, b) => (a === me ? -1 : b === me ? 1 : 0));

  return (
    <section aria-labelledby="user-list-title" className="flex min-h-0 flex-col">
      <h2 id="user-list-title" className="px-4 pb-2 pt-4 text-xs font-semibold uppercase tracking-wide text-gray-500">
        접속자 <span className="text-indigo-600">{users.length}</span>명
      </h2>
      <ul className="min-h-0 flex-1 overflow-y-auto px-2 pb-3" aria-label="현재 접속자">
        {sorted.map((user) => (
          <li key={user} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-gray-800">
            <span
              aria-hidden="true"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-xs font-semibold text-indigo-700"
            >
              {user.slice(0, 1).toUpperCase()}
            </span>
            <span className="truncate">{user}</span>
            {user === me && <span className="rounded bg-gray-100 px-1.5 text-xs text-gray-600">나</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}
