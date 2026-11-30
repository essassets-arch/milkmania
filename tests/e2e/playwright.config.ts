import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

export function resolveChromiumExecutablePath(): string | undefined {
  const explicit = process.env.E2E_CHROMIUM_EXECUTABLE_PATH?.trim();
  if (explicit && existsSync(explicit)) {
    return explicit;
  }

  const localAppData = process.env.LOCALAPPDATA ?? '';
  const headed = process.env.HEADED === '1' || process.env.PWDEBUG === '1';

  const candidates = [
    ...(headed
      ? [
          join(localAppData, 'ms-playwright', 'chromium-1243', 'chrome-win64', 'chrome.exe'),
          join(
            localAppData,
            'ms-playwright',
            'chromium_headless_shell-1243',
            'chrome-headless-shell-win64',
            'chrome-headless-shell.exe',
          ),
        ]
      : [
          join(
            localAppData,
            'ms-playwright',
            'chromium_headless_shell-1243',
            'chrome-headless-shell-win64',
            'chrome-headless-shell.exe',
          ),
          join(localAppData, 'ms-playwright', 'chromium-1243', 'chrome-win64', 'chrome.exe'),
        ]),
    join(localAppData, 'ms-playwright', 'chromium-1228', 'chrome-win64', 'chrome.exe'),
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ];

  for (const candidate of candidates) {
    if (candidate && existsSync(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

const executablePath = resolveChromiumExecutablePath();
const chromiumUse = {
  ...devices['Desktop Chrome'],
  headless: process.env.HEADED !== '1',
  launchOptions: executablePath ? { executablePath } : undefined,
};

export default defineConfig({
  testDir: './specs',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 45_000,
  expect: {
    timeout: 10_000,
  },
  outputDir: './test-results',
  reporter: [
    ['list'],
    ['html', { outputFolder: './playwright-report', open: 'never' }],
    ['json', { outputFile: './test-results/results.json' }],
  ],
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  projects: [
    {
      name: 'tier1',
      testDir: './specs/tier1',
      use: chromiumUse,
    },
    {
      name: 'tier2',
      testDir: './specs/tier2',
      use: chromiumUse,
    },
    {
      name: 'tier3',
      testDir: './specs/tier3',
      use: chromiumUse,
    },
    {
      name: 'tier4',
      testDir: './specs/tier4',
      use: chromiumUse,
    },
    {
      name: 'tier5',
      testDir: './specs/tier5',
      use: chromiumUse,
    },
  ],
});
