// Jest runs only the unit tests. The Playwright end-to-end tests live in tests/e2e.
module.exports = {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/tests/unit/**/*.test.js'],
};
