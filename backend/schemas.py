"""클라이언트-서버 간 WebSocket 메시지 스키마.

프론트엔드 src/types/chat.ts 와 1:1로 대응한다.
"""

from datetime import datetime, timezone
from typing import Annotated, Literal, Union
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field, TypeAdapter

# ---- close codes (4000~4999: 애플리케이션 정의 영역) ----
CLOSE_DUPLICATE_NICKNAME = 4001
CLOSE_INVALID_NICKNAME = 4002
CLOSE_SESSION_REPLACED = 4003  # 같은 세션의 새 연결이 기존 연결을 대체함

ErrorCode = Literal["EMPTY_MESSAGE", "MESSAGE_TOO_LONG", "INVALID_FORMAT", "RATE_LIMITED"]


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _id() -> str:
    return uuid4().hex


# ---- Client -> Server ----
class ClientMessage(BaseModel):
    model_config = ConfigDict(extra="forbid")
    type: Literal["message"]
    content: str


class ClientPing(BaseModel):
    model_config = ConfigDict(extra="forbid")
    type: Literal["ping"]


ClientEvent = Annotated[Union[ClientMessage, ClientPing], Field(discriminator="type")]
client_event_adapter: TypeAdapter[ClientEvent] = TypeAdapter(ClientEvent)


# ---- Server -> Client ----
class ChatMessageEvent(BaseModel):
    type: Literal["message"] = "message"
    id: str = Field(default_factory=_id)
    sender: str
    content: str
    timestamp: str = Field(default_factory=_now)


class SystemEvent(BaseModel):
    type: Literal["system"] = "system"
    id: str = Field(default_factory=_id)
    event: Literal["join", "leave"]
    nickname: str
    content: str
    timestamp: str = Field(default_factory=_now)


class UsersEvent(BaseModel):
    type: Literal["users"] = "users"
    users: list[str]


class ErrorEvent(BaseModel):
    type: Literal["error"] = "error"
    code: ErrorCode
    message: str


class PongEvent(BaseModel):
    type: Literal["pong"] = "pong"


ServerEvent = Union[ChatMessageEvent, SystemEvent, UsersEvent, ErrorEvent, PongEvent]
