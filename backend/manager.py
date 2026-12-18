"""메모리 기반 단일 서버 접속자 관리."""

import asyncio
import logging
from dataclasses import dataclass
from enum import Enum

from fastapi import WebSocket

from schemas import ServerEvent, SystemEvent, UsersEvent

logger = logging.getLogger(__name__)


@dataclass
class Client:
    nickname: str
    session_id: str
    websocket: WebSocket


class RegisterResult(Enum):
    JOINED = "joined"
    REPLACED = "replaced"  # 같은 세션의 재접속: 기존 연결을 새 연결로 교체
    DUPLICATE = "duplicate"


class ConnectionManager:
    def __init__(self, send_timeout_seconds: float = 5.0):
        # nickname -> Client (dict 삽입 순서 = 입장 순서)
        self._clients: dict[str, Client] = {}
        self._send_timeout = send_timeout_seconds

    def __len__(self) -> int:
        return len(self._clients)

    @property
    def nicknames(self) -> list[str]:
        return list(self._clients)

    def register(
        self, nickname: str, session_id: str, websocket: WebSocket
    ) -> tuple[RegisterResult, WebSocket | None]:
        """중복 검사와 등록을 한 번에 수행한다.

        이 메서드에는 await 가 없으므로 이벤트 루프에서 원자적으로 실행된다.
        따라서 같은 닉네임으로 동시에 접속해도 하나만 JOINED 가 된다.
        """
        existing = self._clients.get(nickname)
        if existing is None:
            self._clients[nickname] = Client(nickname, session_id, websocket)
            return RegisterResult.JOINED, None
        if existing.session_id == session_id:
            self._clients[nickname] = Client(nickname, session_id, websocket)
            return RegisterResult.REPLACED, existing.websocket
        return RegisterResult.DUPLICATE, None

    def unregister(self, nickname: str, websocket: WebSocket) -> bool:
        """현재 등록된 연결이 websocket 과 같을 때만 제거한다.

        교체된 옛 연결의 종료 처리가 새 연결을 지우지 않도록 하기 위함.
        """
        client = self._clients.get(nickname)
        if client is None or client.websocket is not websocket:
            return False
        del self._clients[nickname]
        return True

    async def send(self, websocket: WebSocket, event: ServerEvent) -> bool:
        return await self._send_text(websocket, event.model_dump_json())

    async def _send_text(self, websocket: WebSocket, payload: str) -> bool:
        try:
            await asyncio.wait_for(websocket.send_text(payload), self._send_timeout)
            return True
        except Exception:  # 끊어진 연결, 타임아웃 등
            return False

    async def broadcast(self, event: ServerEvent) -> None:
        # 스냅샷을 순회한다. 전송(await) 도중 다른 코루틴이 입장/퇴장해
        # dict 가 바뀌어도 RuntimeError 가 나지 않는다.
        targets = list(self._clients.values())
        payload = event.model_dump_json()
        results = await asyncio.gather(*(self._send_text(c.websocket, payload) for c in targets))

        removed: list[str] = []
        for client, ok in zip(targets, results):
            if not ok and self.unregister(client.nickname, client.websocket):
                logger.info("send failed, removing %s", client.nickname)
                removed.append(client.nickname)
                await _close_quietly(client.websocket)

        for nickname in removed:
            await self.announce_leave(nickname)

    async def announce_join(self, nickname: str) -> None:
        await self.broadcast(SystemEvent(event="join", nickname=nickname, content=f"{nickname}님이 입장했습니다."))
        await self.broadcast(UsersEvent(users=self.nicknames))

    async def announce_leave(self, nickname: str) -> None:
        await self.broadcast(SystemEvent(event="leave", nickname=nickname, content=f"{nickname}님이 퇴장했습니다."))
        await self.broadcast(UsersEvent(users=self.nicknames))


async def _close_quietly(websocket: WebSocket, code: int = 1000) -> None:
    try:
        await websocket.close(code=code)
    except Exception:
        pass
