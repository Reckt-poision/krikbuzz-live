import { defineConfig } from "@playwright/test";

export default defineConfig({ testDir: "./test/browser", workers: 1, retries: 0,
    timeout: 30000, reporter: "list", use: { headless: true, trace: "retain-on-failure" } });
