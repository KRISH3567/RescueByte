import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 60000,
  retries: 0,
  use: {
    baseURL: "http://localhost:3000",
    headless: true,
    channel: "chrome",
    viewport: { width: 1280, height: 720 },
  },
  webServer: [
    {
      command: "..\\backend\\.venv\\Scripts\\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000",
      cwd: "../backend",
      url: "http://127.0.0.1:8000/api/v1/health",
      env: {
        AI_PROVIDER: "fallback",
        DEMO_MODE: "false",
        DATABASE_URL: "sqlite:///./data/e2e_clean.db",
      },
      reuseExistingServer: false,
      timeout: 30000,
    },
    {
      command: "npm run start",
      url: "http://localhost:3000/",
      reuseExistingServer: false,
      timeout: 30000,
    },
  ],
});
