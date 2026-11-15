import { defineConfig } from '@playwright/test';

export default defineConfig({
    testDir: './scripts',
    testMatch: '**/*.spec.mjs',
    outputDir: './.cache/test-results',
    workers: 1,
    use: {
        baseURL: 'http://127.0.0.1:8787',
        channel: 'chrome',
        screenshot: 'only-on-failure',
        trace: 'retain-on-failure'
    },
    projects: [
        { name: 'desktop', use: { viewport: { width: 1440, height: 1000 } } },
        { name: 'tablet', use: { viewport: { width: 768, height: 1024 }, hasTouch: true } },
        { name: 'mobile', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
        { name: 'narrow-mobile', use: { viewport: { width: 320, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } }
    ]
});
