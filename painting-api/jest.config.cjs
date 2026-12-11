// Jest runs the unit tests and the integration tests. The Playwright end-to-end tests live in tests/e2e.
module.exports = {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/tests/unit/**/*.test.js',
    '<rootDir>/tests/integration/**/*.test.js'],
};
