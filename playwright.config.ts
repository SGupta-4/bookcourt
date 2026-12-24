import { defineConfig } from "@playwright/test";
const baseURL = process.env.TEST_URL || "http://127.0.0.1:3100";
export default defineConfig({
  testDir: "./tests/browser",
  use: {
    baseURL,
    channel: process.env.PW_CHANNEL || "chrome",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  timeout: 60000,
  webServer: process.env.TEST_URL
    ? undefined
    : {
        command: "npm run dev -- --hostname 127.0.0.1 --port 3100",
        url: baseURL,
        reuseExistingServer: true,
        timeout: 90000,
      },
});
