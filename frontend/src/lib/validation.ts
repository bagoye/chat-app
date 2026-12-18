// backend/config.py 의 NICKNAME_PATTERN 과 같은 규칙
export const NICKNAME_PATTERN = /^[0-9A-Za-z가-힣_]{2,12}$/;
export const MAX_MESSAGE_LENGTH = 500;

export function validateNickname(raw: string): string | null {
  const nickname = raw.trim();
  if (!nickname) return '닉네임을 입력해 주세요.';
  if (nickname.length < 2 || nickname.length > 12) return '닉네임은 2~12자로 입력해 주세요.';
  if (!NICKNAME_PATTERN.test(nickname)) return '한글, 영문, 숫자, 밑줄(_)만 사용할 수 있습니다.';
  return null;
}
