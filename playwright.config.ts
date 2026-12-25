import { defineConfig } from "@playwright/test";

const remote = process.env.TEST_URL;
// These two files fake every reply from Sarvam, but the app shows voice and uploads only with a key.
const needsKey = /(upload|voice)\.spec\.ts/;
/** Serves the production build without the credentials in .env.local, so tests spend nothing. */
const server = (port: number, key: string) => ({
  command: `npm run start -- --hostname 127.0.0.1 --port ${port}`,
  url: `http://localhost:${port}`,
  env: {
    SARVAM_API_KEY: key,
    DATABASE_URL: "",
    BOOKCOURT_PREVIEW_KEY: "",
  },
  // Another server on this port could have real credentials.
  reuseExistingServer: false,
  timeout: 90000,
});
export default defineConfig({
  testDir: "./tests/browser",
  use: {
    channel: process.env.PW_CHANNEL || "chrome",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  timeout: 60000,
  projects: [
    {
      name: "without-key",
      testIgnore: needsKey,
      use: { baseURL: remote || "http://localhost:3100" },
    },
    {
      name: "with-key",
      testMatch: needsKey,
      use: { baseURL: remote || "http://localhost:3101" },
    },
  ],
  webServer: remote ? undefined : [server(3100, ""), server(3101, "fixture")],
});
