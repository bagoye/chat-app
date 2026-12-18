import pytest
from fastapi.testclient import TestClient

from config import Settings
from main import create_app

ORIGIN = "http://localhost:3000"


@pytest.fixture
def settings() -> Settings:
    return Settings(allowed_origins=(ORIGIN,), rate_limit_count=3, rate_limit_window_seconds=60)


@pytest.fixture
def client(settings):
    # with 블록: 모든 WebSocket 세션이 같은 이벤트 루프를 공유하도록 한다.
    with TestClient(create_app(settings)) as c:
        yield c


def connect(client: TestClient, nickname: str, session: str | None = None, origin: str = ORIGIN):
    url = f"/ws/{nickname}" + (f"?session={session}" if session else "")
    return client.websocket_connect(url, headers={"origin": origin})


def receive_until(ws, type_: str, **match) -> dict:
    """원하는 type(과 필드 값)의 메시지가 올 때까지 읽는다."""
    for _ in range(20):
        data = ws.receive_json()
        if data["type"] == type_ and all(data.get(k) == v for k, v in match.items()):
            return data
    raise AssertionError(f"did not receive {type_} {match}")
