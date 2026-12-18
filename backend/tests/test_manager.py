"""통합 테스트로 재현하기 어려운 경쟁 상태를 가짜 WebSocket 으로 검증한다."""

import asyncio
import json

from manager import ConnectionManager, RegisterResult
from rate_limit import SlidingWindowRateLimiter
from schemas import ChatMessageEvent


class FakeWebSocket:
    def __init__(self, fail: bool = False, on_send=None):
        self.sent: list[dict] = []
        self.closed_with: int | None = None
        self._fail = fail
        self._on_send = on_send

    async def send_text(self, text: str):
        if self._on_send:
            await self._on_send()
        if self._fail:
            raise RuntimeError("connection lost")
        self.sent.append(json.loads(text))

    async def close(self, code: int = 1000):
        self.closed_with = code


def test_register_is_atomic_for_same_nickname():
    m = ConnectionManager()
    a, b = FakeWebSocket(), FakeWebSocket()
    assert m.register("alice", "s1", a)[0] is RegisterResult.JOINED
    assert m.register("alice", "s2", b)[0] is RegisterResult.DUPLICATE
    assert m.nicknames == ["alice"]


def test_concurrent_join_with_same_nickname_only_one_wins():
    """여러 코루틴이 동시에 같은 닉네임으로 등록을 시도해도 하나만 성공한다."""
    m = ConnectionManager()

    async def join(i):
        await asyncio.sleep(0)  # 다른 코루틴과 교차 실행되도록 양보
        return m.register("alice", f"s{i}", FakeWebSocket())[0]

    async def run():
        return await asyncio.gather(*(join(i) for i in range(10)))

    results = asyncio.run(run())
    assert results.count(RegisterResult.JOINED) == 1
    assert results.count(RegisterResult.DUPLICATE) == 9


def test_unregister_ignores_stale_websocket():
    m = ConnectionManager()
    old, new = FakeWebSocket(), FakeWebSocket()
    m.register("alice", "s1", old)
    result, replaced = m.register("alice", "s1", new)
    assert result is RegisterResult.REPLACED and replaced is old
    assert m.unregister("alice", old) is False  # 옛 연결 정리가 새 연결을 지우지 않음
    assert m.nicknames == ["alice"]
    assert m.unregister("alice", new) is True


def test_failed_send_removes_client_and_announces_leave():
    m = ConnectionManager()
    alice, broken = FakeWebSocket(), FakeWebSocket(fail=True)
    m.register("alice", "s1", alice)
    m.register("bob", "s2", broken)

    asyncio.run(m.broadcast(ChatMessageEvent(sender="alice", content="hi")))

    assert m.nicknames == ["alice"]
    assert broken.closed_with == 1000
    types = [(e["type"], e.get("event")) for e in alice.sent]
    assert types == [("message", None), ("system", "leave"), ("users", None)]
    assert alice.sent[-1]["users"] == ["alice"]


def test_user_list_change_during_broadcast_does_not_crash():
    """전송(await) 도중 다른 사용자가 입장/퇴장해도 RuntimeError 가 나지 않는다."""
    m = ConnectionManager()
    late = FakeWebSocket()

    async def mutate():
        m.register("carol", "s3", late)
        m.unregister("bob", bob)

    alice = FakeWebSocket(on_send=mutate)
    bob = FakeWebSocket()
    m.register("alice", "s1", alice)
    m.register("bob", "s2", bob)

    asyncio.run(m.broadcast(ChatMessageEvent(sender="alice", content="hi")))
    assert set(m.nicknames) == {"alice", "carol"}


def test_slow_client_does_not_block_others():
    m = ConnectionManager(send_timeout_seconds=0.05)

    async def hang():
        await asyncio.sleep(10)

    slow, fast = FakeWebSocket(on_send=hang), FakeWebSocket()
    m.register("slow", "s1", slow)
    m.register("fast", "s2", fast)

    asyncio.run(asyncio.wait_for(m.broadcast(ChatMessageEvent(sender="fast", content="hi")), 2))
    assert fast.sent[0]["content"] == "hi"
    assert m.nicknames == ["fast"]


def test_rate_limiter_sliding_window():
    now = [0.0]
    limiter = SlidingWindowRateLimiter(2, 1.0, clock=lambda: now[0])
    assert limiter.allow() and limiter.allow()
    assert not limiter.allow()
    now[0] = 1.0
    assert limiter.allow()
