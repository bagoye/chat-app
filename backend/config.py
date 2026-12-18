"""환경변수 기반 설정과 입력 검증 규칙."""

import os
import re
from dataclasses import dataclass

# 프론트엔드 src/lib/validation.ts 와 같은 규칙을 유지해야 한다.
NICKNAME_PATTERN = re.compile(r"^[0-9A-Za-z가-힣_]{2,12}$")


def is_valid_nickname(nickname: str) -> bool:
    return bool(NICKNAME_PATTERN.fullmatch(nickname))


def _split_csv(value: str) -> tuple[str, ...]:
    return tuple(item.strip().rstrip("/") for item in value.split(",") if item.strip())


@dataclass(frozen=True)
class Settings:
    # WebSocket은 CORS 대상이 아니므로 Origin 헤더를 직접 검증한다.
    allowed_origins: tuple[str, ...] = ("http://localhost:3000",)
    # Vercel Preview 처럼 주소가 바뀌는 환경을 위한 선택 옵션
    allowed_origin_regex: str | None = None
    max_message_length: int = 500
    # 메시지 형식 검사 전에 거르는 원본 프레임 크기 상한 (거대한 JSON 파싱 방지)
    max_frame_length: int = 4096
    rate_limit_count: int = 5
    rate_limit_window_seconds: float = 3.0
    send_timeout_seconds: float = 5.0

    def is_origin_allowed(self, origin: str | None) -> bool:
        if not origin:
            return False
        origin = origin.rstrip("/")
        if origin in self.allowed_origins:
            return True
        if self.allowed_origin_regex:
            return re.fullmatch(self.allowed_origin_regex, origin) is not None
        return False


def load_settings() -> Settings:
    return Settings(
        allowed_origins=_split_csv(os.getenv("ALLOWED_ORIGINS", "http://localhost:3000")),
        allowed_origin_regex=os.getenv("ALLOWED_ORIGIN_REGEX") or None,
    )
