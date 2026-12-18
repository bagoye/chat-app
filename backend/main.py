import logging
from uuid import uuid4

from fastapi import FastAPI, Query, WebSocket, WebSocketDisconnect
from pydantic import ValidationError

from config import Settings, is_valid_nickname, load_settings
from manager import ConnectionManager, RegisterResult, _close_quietly
from rate_limit import SlidingWindowRateLimiter
from schemas import (
    CLOSE_DUPLICATE_NICKNAME,
    CLOSE_INVALID_NICKNAME,
    CLOSE_SESSION_REPLACED,
    ChatMessageEvent,
    ClientPing,
    ErrorEvent,
    PongEvent,
    UsersEvent,
    client_event_adapter,
)

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("chat")


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or load_settings()
    manager = ConnectionManager(send_timeout_seconds=settings.send_timeout_seconds)

    app = FastAPI(title="Bagoye Chat API")
    app.state.manager = manager
    app.state.settings = settings

    @app.get("/")
    @app.get("/health")
    def health_check():
        return {"status": "ok"}

    @app.websocket("/ws/{nickname}")
    async def websocket_endpoint(
        websocket: WebSocket,
        nickname: str,
        session: str = Query(default="", max_length=64),
    ):
        # 1) Origin 검증: 허용되지 않으면 accept 전에 거절(HTTP 403)
        if not settings.is_origin_allowed(websocket.headers.get("origin")):
            logger.warning("rejected origin: %s", websocket.headers.get("origin"))
            await websocket.close(code=1008)
            return

        # 2) accept 후 close 해야 브라우저가 close code(4001 등)를 받을 수 있다.
        await websocket.accept()
        nickname = nickname.strip()
        if not is_valid_nickname(nickname):
            await websocket.close(code=CLOSE_INVALID_NICKNAME, reason="invalid nickname")
            return

        session_id = session or uuid4().hex
        result, replaced = manager.register(nickname, session_id, websocket)
        if result is RegisterResult.DUPLICATE:
            await websocket.close(code=CLOSE_DUPLICATE_NICKNAME, reason="duplicate nickname")
            return

        if result is RegisterResult.REPLACED and replaced is not None:
            # 재접속: 다른 사용자에게 퇴장/입장을 반복 알리지 않고 목록만 동기화
            await _close_quietly(replaced, CLOSE_SESSION_REPLACED)
            await manager.send(websocket, UsersEvent(users=manager.nicknames))
        else:
            await manager.announce_join(nickname)

        limiter = SlidingWindowRateLimiter(settings.rate_limit_count, settings.rate_limit_window_seconds)
        try:
            while True:
                message = await websocket.receive()
                if message["type"] == "websocket.disconnect":
                    break
                text = message.get("text")
                await _handle_text(websocket, nickname, text, limiter)
        except WebSocketDisconnect:
            pass
        except Exception:
            logger.exception("unexpected error for %s", nickname)
        finally:
            # 어떤 이유로 끝나든 접속자 목록을 정리한다.
            if manager.unregister(nickname, websocket):
                await manager.announce_leave(nickname)

    async def _handle_text(
        websocket: WebSocket, nickname: str, text: str | None, limiter: SlidingWindowRateLimiter
    ) -> None:
        async def error(code, msg):
            await manager.send(websocket, ErrorEvent(code=code, message=msg))

        if text is None:  # 바이너리 프레임
            return await error("INVALID_FORMAT", "텍스트(JSON) 메시지만 지원합니다.")
        if len(text) > settings.max_frame_length:
            return await error("MESSAGE_TOO_LONG", f"메시지는 {settings.max_message_length}자 이하로 입력해 주세요.")
        try:
            event = client_event_adapter.validate_json(text)
        except ValidationError:
            return await error("INVALID_FORMAT", "잘못된 메시지 형식입니다.")

        if isinstance(event, ClientPing):
            return await manager.send(websocket, PongEvent())

        if not limiter.allow():
            return await error("RATE_LIMITED", "메시지를 너무 빠르게 보내고 있습니다. 잠시 후 다시 시도해 주세요.")

        content = event.content.strip()
        if not content:
            return await error("EMPTY_MESSAGE", "빈 메시지는 보낼 수 없습니다.")
        if len(content) > settings.max_message_length:
            return await error("MESSAGE_TOO_LONG", f"메시지는 {settings.max_message_length}자 이하로 입력해 주세요.")

        await manager.broadcast(ChatMessageEvent(sender=nickname, content=content))

    return app


app = create_app()
