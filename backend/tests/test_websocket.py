"""실제 WebSocket 핸드셰이크를 거치는 통합 테스트 (FastAPI TestClient)."""

import json

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from config import Settings
from main import create_app
from tests.conftest import connect, receive_until


def test_health(client):
    assert client.get("/health").json() == {"status": "ok"}


def test_connect_receives_own_join_and_user_list(client):
    with connect(client, "alice") as ws:
        joined = receive_until(ws, "system")
        assert joined["event"] == "join" and joined["nickname"] == "alice"
        assert receive_until(ws, "users")["users"] == ["alice"]


def test_duplicate_nickname_is_rejected_with_4001(client):
    with connect(client, "alice", session="a") as alice:
        receive_until(alice, "users")
        with connect(client, "alice", session="other") as dup:
            with pytest.raises(WebSocketDisconnect) as exc:
                dup.receive_json()
            assert exc.value.code == 4001
        # 기존 사용자는 영향을 받지 않는다
        alice.send_text(json.dumps({"type": "ping"}))
        assert receive_until(alice, "pong") == {"type": "pong"}


@pytest.mark.parametrize("nickname", ["a", "x" * 13, "bad name", "<script>"])
def test_invalid_nickname_is_rejected_with_4002(client, nickname):
    with connect(client, nickname) as ws:
        with pytest.raises(WebSocketDisconnect) as exc:
            ws.receive_json()
        assert exc.value.code == 4002


def test_disallowed_origin_is_rejected_before_accept(client):
    with pytest.raises(WebSocketDisconnect) as exc:
        with connect(client, "alice", origin="https://evil.example.com"):
            pass
    assert exc.value.code == 1008


def test_missing_origin_is_rejected(client):
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect("/ws/alice"):
            pass


def test_origin_regex_allows_preview_domains():
    settings = Settings(allowed_origins=(), allowed_origin_regex=r"https://chat-[a-z0-9-]+\.vercel\.app")
    assert settings.is_origin_allowed("https://chat-git-feat-bagoye.vercel.app")
    assert not settings.is_origin_allowed("https://chat-x.vercel.app.evil.com")


def test_message_is_delivered_to_both_users(client):
    with connect(client, "alice") as alice, connect(client, "bob") as bob:
        receive_until(alice, "system", event="join", nickname="bob")
        receive_until(bob, "users")

        alice.send_text(json.dumps({"type": "message", "content": "  안녕 bob  "}))
        for ws in (alice, bob):
            msg = receive_until(ws, "message")
            assert msg["sender"] == "alice"
            assert msg["content"] == "안녕 bob"  # 앞뒤 공백 제거
            assert msg["id"] and msg["timestamp"]

        bob.send_text(json.dumps({"type": "message", "content": "hi alice"}))
        assert receive_until(alice, "message")["sender"] == "bob"


def test_leave_notifies_others_and_cleans_user_list(client):
    with connect(client, "alice") as alice:
        receive_until(alice, "users", users=["alice"])
        with connect(client, "bob") as bob:
            receive_until(alice, "users", users=["alice", "bob"])
            receive_until(bob, "users")
            # 브라우저처럼 close 프레임을 먼저 보낸다. (TestClient 는 with 블록 종료 시
            # 앱 태스크를 즉시 취소하므로, 블록 안에서 퇴장 처리를 기다린다)
            bob.close(1000)
            left = receive_until(alice, "system", event="leave")
            assert left["nickname"] == "bob"
            assert receive_until(alice, "users")["users"] == ["alice"]
        assert client.app.state.manager.nicknames == ["alice"]


def test_nickname_can_be_reused_after_leave(client):
    with connect(client, "alice", session="1") as ws:
        receive_until(ws, "users")
    with connect(client, "alice", session="2") as ws:
        assert receive_until(ws, "users")["users"] == ["alice"]


def test_same_session_reconnect_replaces_old_connection(client):
    with connect(client, "bob") as bob:
        receive_until(bob, "users")
        with connect(client, "alice", session="s1") as old:
            receive_until(bob, "users", users=["bob", "alice"])
            receive_until(old, "users")
            with connect(client, "alice", session="s1") as new:
                assert receive_until(new, "users")["users"] == ["bob", "alice"]
                with pytest.raises(WebSocketDisconnect) as exc:
                    receive_until(old, "never")
                assert exc.value.code == 4003
                # 옛 연결의 종료 처리가 새 연결을 지우면 안 된다
                new.send_text(json.dumps({"type": "message", "content": "still here"}))
                assert receive_until(bob, "message")["content"] == "still here"
                assert client.app.state.manager.nicknames == ["bob", "alice"]


@pytest.mark.parametrize(
    "payload, code",
    [
        ("not json", "INVALID_FORMAT"),
        (json.dumps({"type": "unknown"}), "INVALID_FORMAT"),
        (json.dumps({"type": "message"}), "INVALID_FORMAT"),
        (json.dumps({"type": "message", "content": 123}), "INVALID_FORMAT"),
        (json.dumps({"type": "message", "content": "hi", "sender": "admin"}), "INVALID_FORMAT"),
        (json.dumps({"type": "message", "content": "   "}), "EMPTY_MESSAGE"),
        (json.dumps({"type": "message", "content": "가" * 501}), "MESSAGE_TOO_LONG"),
        ("x" * 5000, "MESSAGE_TOO_LONG"),
    ],
)
def test_invalid_messages_return_error_and_keep_connection(client, payload, code):
    with connect(client, "alice") as alice, connect(client, "bob") as bob:
        receive_until(bob, "users")
        alice.send_text(payload)
        assert receive_until(alice, "error")["code"] == code
        # 연결은 유지되고 정상 메시지는 계속 전달된다
        alice.send_text(json.dumps({"type": "message", "content": "ok"}))
        assert receive_until(bob, "message")["content"] == "ok"


def test_binary_frame_is_rejected(client):
    with connect(client, "alice") as ws:
        ws.send_bytes(b"\x00\x01")
        assert receive_until(ws, "error")["code"] == "INVALID_FORMAT"


def test_message_at_max_length_is_allowed(client):
    with connect(client, "alice") as ws:
        ws.send_text(json.dumps({"type": "message", "content": "가" * 500}))
        assert len(receive_until(ws, "message")["content"]) == 500


def test_rate_limit(client):  # fixture: 60초에 3회
    with connect(client, "alice") as ws:
        for i in range(3):
            ws.send_text(json.dumps({"type": "message", "content": str(i)}))
            receive_until(ws, "message", content=str(i))
        ws.send_text(json.dumps({"type": "message", "content": "spam"}))
        assert receive_until(ws, "error")["code"] == "RATE_LIMITED"
        # ping 은 제한 대상이 아니다
        ws.send_text(json.dumps({"type": "ping"}))
        assert receive_until(ws, "pong")


def test_korean_nickname_in_url(client):
    with connect(client, "%EB%B0%94%EA%B3%A0%EC%98%88") as ws:  # 바고예
        assert receive_until(ws, "users")["users"] == ["바고예"]
