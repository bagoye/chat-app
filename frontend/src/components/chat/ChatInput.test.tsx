import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ChatInput } from './ChatInput';

const setup = (props: Partial<React.ComponentProps<typeof ChatInput>> = {}) => {
  const onSend = vi.fn(() => true);
  render(<ChatInput canSend onSend={onSend} {...props} />);
  return {
    onSend,
    input: screen.getByLabelText('메시지 입력'),
    button: screen.getByRole('button', { name: '전송' }),
    user: userEvent.setup(),
  };
};

describe('ChatInput', () => {
  it('입력이 비어 있으면 전송 버튼이 비활성화된다', async () => {
    const { button, input, user } = setup();
    expect(button).toBeDisabled();
    await user.type(input, '   ');
    expect(button).toBeDisabled();
  });

  it('연결되지 않았으면 내용이 있어도 전송할 수 없다', async () => {
    const { button, input, user, onSend } = setup({ canSend: false });
    await user.type(input, '안녕{Enter}');
    expect(button).toBeDisabled();
    expect(onSend).not.toHaveBeenCalled();
    expect(input).toHaveValue('안녕');
  });

  it('Enter 로 전송하고 입력창을 비운다', async () => {
    const { input, user, onSend } = setup();
    await user.type(input, '  안녕하세요  {Enter}');
    expect(onSend).toHaveBeenCalledWith('안녕하세요');
    expect(input).toHaveValue('');
    expect(input).toHaveFocus();
  });

  it('전송 버튼을 눌러도 입력창 포커스가 유지된다 (모바일 키보드가 닫히지 않음)', async () => {
    const { input, button, user, onSend } = setup();
    await user.type(input, '첫 메시지');
    await user.click(button);
    expect(onSend).toHaveBeenCalledWith('첫 메시지');
    expect(input).toHaveFocus();
  });

  it('전송에 실패하면 입력 내용을 유지한다', async () => {
    const { input, button, user } = setup({ onSend: vi.fn(() => false) });
    await user.type(input, '잃어버리면 안 되는 글');
    await user.click(button);
    expect(input).toHaveValue('잃어버리면 안 되는 글');
  });

  it('최대 길이에 가까워지면 남은 글자 수를 알려준다', async () => {
    const { input, user } = setup();
    await user.click(input);
    await user.paste('가'.repeat(460));
    expect(screen.getByText('40자 남음')).toBeInTheDocument();
    expect(input).toHaveAttribute('maxLength', '500');
  });
});
