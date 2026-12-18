import { defineConfig, devices } from '@playwright/test';

/**
 * E2E: 실제 FastAPI 서버 + Next.js 프로덕션 빌드를 띄워서 검증한다.
 * 개발 서버(3000/8000)와 겹치지 않도록 별도 포트를 사용한다.
 */
const FRONTEND_PORT = 3100;
const BACKEND_PORT = 8100;
const FRONTEND_URL = `http://localhost:${FRONTEND_PORT}`;
// 로컬은 backend/.venv, CI 는 시스템 python 을 사용
const PYTHON = process.env.BACKEND_PYTHON ?? '.venv/bin/python';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: FRONTEND_URL,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile-chromium', use: { ...devices['Pixel 7'] }, grep: /@mobile/ },
  ],
  webServer: [
    {
      command: `${PYTHON} -m uvicorn main:app --port ${BACKEND_PORT}`,
      cwd: '../backend',
      url: `http://localhost:${BACKEND_PORT}/health`,
      env: { ALLOWED_ORIGINS: FRONTEND_URL },
      reuseExistingServer: !process.env.CI,
    },
    {
      command: `npm run build && npm run start -- -p ${FRONTEND_PORT}`,
      url: FRONTEND_URL,
      env: { NEXT_PUBLIC_WS_URL: `ws://localhost:${BACKEND_PORT}` },
      timeout: 180_000,
      reuseExistingServer: !process.env.CI,
    },
  ],
});
