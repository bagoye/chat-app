import { expect, test, type Browser, type Page } from '@playwright/test';

/** 테스트끼리 같은 서버를 공유하므로 닉네임이 겹치지 않게 한다. (최대 12자) */
const uniqueName = (prefix: string) => `${prefix}${Math.random().toString(36).slice(2, 7)}`;

async function join(browser: Browser, nickname: string): Promise<Page> {
  // 독립된 브라우저 컨텍스트 = 쿠키/스토리지가 분리된 별개의 사용자
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto('/');
  await page.getByLabel('닉네임').fill(nickname);
  await page.getByRole('button', { name: '채팅방 입장' }).click();
  await expect(page.getByRole('status')).toHaveText(/연결됨/);
  return page;
}

const log = (page: Page) => page.getByRole('log', { name: '채팅 메시지' });
const userList = (page: Page) => page.locator('aside').getByRole('list', { name: '현재 접속자' });

test('두 사용자가 입장해 메시지를 주고받고, 한 명이 나가면 상대에게 반영된다', async ({ browser }) => {
  const alice = uniqueName('a');
  const bob = uniqueName('b');

  // 1. 사용자 A 입장
  const pageA = await join(browser, alice);
  await expect(log(pageA)).toContainText(`${alice}님이 입장했습니다.`);

  // 2. 사용자 B 입장 -> A 에게 입장 알림과 접속자 목록 반영
  const pageB = await join(browser, bob);
  await expect(log(pageA)).toContainText(`${bob}님이 입장했습니다.`);
  await expect(userList(pageA)).toContainText(bob);
  await expect(userList(pageB)).toContainText(alice);

  // 3. 양방향 메시지
  await pageA.getByLabel('메시지 입력').fill('안녕하세요 B!');
  await pageA.getByLabel('메시지 입력').press('Enter');
  await expect(log(pageB).getByText('안녕하세요 B!')).toBeVisible();
  await expect(log(pageA).locator('li[data-mine="true"]')).toContainText('안녕하세요 B!');
  await expect(log(pageB).locator('li[data-mine="false"]')).toContainText(alice);

  await pageB.getByLabel('메시지 입력').fill('반가워요 A');
  await pageB.getByRole('button', { name: '전송' }).click();
  await expect(log(pageA).getByText('반가워요 A')).toBeVisible();

  // 4. 사용자 B 퇴장
  await pageB.getByRole('button', { name: /나가기/ }).click();
  await expect(pageB.getByLabel('닉네임')).toBeVisible();

  // 5. A 에게 퇴장 알림, 접속자 목록에서 B 제거
  await expect(log(pageA)).toContainText(`${bob}님이 퇴장했습니다.`);
  await expect(userList(pageA)).not.toContainText(bob);
  await expect(userList(pageA)).toContainText(alice);
});

test('브라우저 탭을 그냥 닫아도 상대에게 퇴장이 반영된다', async ({ browser }) => {
  const alice = uniqueName('a');
  const bob = uniqueName('b');
  const pageA = await join(browser, alice);
  const pageB = await join(browser, bob);
  await expect(userList(pageA)).toContainText(bob);

  await pageB.context().close();

  await expect(log(pageA)).toContainText(`${bob}님이 퇴장했습니다.`);
  await expect(userList(pageA)).not.toContainText(bob);
});

test('이미 사용 중인 닉네임은 입장할 수 없다', async ({ browser }) => {
  const name = uniqueName('c');
  await join(browser, name);

  const page = await (await browser.newContext()).newPage();
  await page.goto('/');
  await page.getByLabel('닉네임').fill(name);
  await page.getByRole('button', { name: '채팅방 입장' }).click();

  // Next.js 라우트 안내 요소도 role=alert 이므로 오류 문구 요소로 범위를 좁힌다
  await expect(page.locator('#nickname-error')).toHaveText(/이미 사용 중인 닉네임/);
  await expect(page.locator('#nickname-error')).toHaveAttribute('role', 'alert');
  await expect(page.getByLabel('닉네임')).toHaveValue(name);
});

test('모바일에서는 채팅 영역 중심으로 표시하고 접속자 목록은 버튼으로 연다 @mobile', async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile-chromium', '모바일 뷰포트 전용');
  const context = await browser.newContext({ ...testInfo.project.use });
  const page = await context.newPage();
  const name = uniqueName('m');
  await page.goto('/');
  await page.getByLabel('닉네임').fill(name);
  await page.getByRole('button', { name: '채팅방 입장' }).click();
  await expect(page.getByRole('status')).toHaveText(/연결됨/);

  await expect(page.locator('aside')).toBeHidden();
  const toggle = page.getByRole('button', { name: /접속자 목록/ });
  await toggle.click();
  await expect(page.locator('#mobile-user-list')).toContainText(name);

  // 입력창이 화면 안에 있다
  const box = await page.getByLabel('메시지 입력').boundingBox();
  const viewport = page.viewportSize()!;
  expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height);
});
