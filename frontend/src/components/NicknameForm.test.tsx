import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { NicknameForm } from './NicknameForm';

describe('NicknameForm', () => {
  it('유효하지 않은 닉네임이면 오류를 보여주고 입장하지 않는다', async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    render(<NicknameForm onSubmit={onSubmit} />);

    await user.type(screen.getByLabelText('닉네임'), 'a');
    await user.click(screen.getByRole('button', { name: '채팅방 입장' }));

    expect(screen.getByRole('alert')).toHaveTextContent('2~12자');
    expect(screen.getByLabelText('닉네임')).toHaveAttribute('aria-invalid', 'true');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('특수문자는 허용하지 않는다', async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    render(<NicknameForm onSubmit={onSubmit} />);

    await user.type(screen.getByLabelText('닉네임'), 'hi there!{Enter}');
    expect(screen.getByRole('alert')).toHaveTextContent('한글, 영문, 숫자');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('Enter 로 제출하면 앞뒤 공백을 제거한 닉네임으로 입장한다', async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    render(<NicknameForm onSubmit={onSubmit} />);

    await user.type(screen.getByLabelText('닉네임'), '  바고예  {Enter}');
    expect(onSubmit).toHaveBeenCalledWith('바고예');
  });

  it('서버 오류(중복 닉네임)를 보여주고, 입력을 수정하면 사라진다', async () => {
    const user = userEvent.setup();
    render(<NicknameForm defaultNickname="alice" serverError="이미 사용 중인 닉네임입니다." onSubmit={vi.fn()} />);

    expect(screen.getByRole('alert')).toHaveTextContent('이미 사용 중인 닉네임');
    expect(screen.getByLabelText('닉네임')).toHaveValue('alice');

    await user.type(screen.getByLabelText('닉네임'), '2');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
