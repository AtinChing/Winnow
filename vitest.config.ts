import { defineConfig } from 'vitest/config';

const coverage = {
  provider: 'v8' as const,
  reporter: ['text', 'json-summary', 'html'],
  reportsDirectory: 'coverage',
  include: ['src/**/*.ts'],
  exclude: [
    // These modules only bind browser globals to exported, covered controllers.
    'src/background/service-worker.ts',
    'src/content/content.ts',
    'src/popup/popup.ts',
    'src/options/options.ts'
  ],
  thresholds: {
    statements: 85,
    branches: 75,
    functions: 85,
    lines: 85
  }
};

export default defineConfig({
  test: {
    coverage,
    clearMocks: true,
    restoreMocks: true,
    unstubGlobals: true,
    projects: [
      {
        test: {
          name: 'unit',
          environment: 'node',
          include: ['tests/*.test.ts', 'tests/unit/**/*.test.ts'],
          exclude: ['tests/integration/**', 'tests/e2e/**']
        }
      },
      {
        test: {
          name: 'integration',
          environment: 'happy-dom',
          include: ['tests/integration/**/*.test.ts'],
          setupFiles: ['tests/helpers/dom-setup.ts']
        }
      }
    ]
  }
});
