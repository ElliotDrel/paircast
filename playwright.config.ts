import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  timeout: 90000,
  expect: { timeout: 8500 },
  use: {
    baseURL: process.env.BASE_URL || "http://127.0.0.1:3267",
    channel: process.env.PLAYWRIGHT_CHANNEL,
    viewport: { width: 360, height: 640 },
    hasTouch: true,
    isMobile: true,
  },
  webServer: process.env.BASE_URL
    ? undefined
    : {
        command: "npm run start -- -H 127.0.0.1 -p 3267",
        url: "http://127.0.0.1:3267",
        reuseExistingServer: true,
      },
});
