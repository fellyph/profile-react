module.exports = {
  testEnvironment: 'jsdom',
  setupFiles: ['<rootDir>/setupTests.ts'],
  moduleNameMapper: {
    '\\.css$': '<rootDir>/__mocks__/styleMock.ts',
    '\\.(jpg|jpeg|png|gif|svg|mp4|webm)$': '<rootDir>/__mocks__/fileMock.ts'
  },
  testMatch: [
    '**/__tests__/**/*.ts',
    '**/__tests__/**/*.tsx',
    '**/*.test.ts',
    '**/*.test.tsx',
    '**/*.spec.ts',
    '**/*.spec.tsx'
  ],
  collectCoverageFrom: [
    'app/assets/js/**/*.ts',
    'app/assets/js/**/*.tsx',
    '!app/assets/js/main.ts',
    '!app/assets/js/index.tsx'
  ],
  coverageDirectory: 'coverage',
  coverageReporters: ['text', 'lcov', 'html'],
  coverageThreshold: {
    global: { branches: 80, functions: 90, lines: 90, statements: 90 }
  },
  verbose: true,
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'json', 'node']
};
