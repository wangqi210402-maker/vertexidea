/** @type {import('eslint').Linter.Config} */
module.exports = {
  root: true,
  extends: [require.resolve('@vertexidea/config/eslint/react')],
  parser: '@typescript-eslint/parser',
  parserOptions: {
    ecmaVersion: 'latest',
    sourceType: 'module',
    ecmaFeatures: { jsx: true },
  },
  ignorePatterns: ['dist/', 'node_modules/', '*.css', '*.d.ts'],
  overrides: [
    {
      // MSW bootstrap may import @vertexidea/mock/browser only — never store.
      files: ['src/mocks/**/*.{ts,tsx}'],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            paths: [
              {
                name: '@vertexidea/shared/algo/server',
                message:
                  'apps/web must not import @vertexidea/shared/algo/server — use HTTP /api/v0 instead.',
              },
            ],
            patterns: [
              {
                group: ['@vertexidea/shared/algo/server/*'],
                message:
                  'apps/web must not import @vertexidea/shared/algo/server — use HTTP /api/v0 instead.',
              },
              {
                group: ['@vertexidea/mock/store', '@vertexidea/mock/store/*'],
                message:
                  'Do not import mock store — call /api/v0; MSW bootstrap may use @vertexidea/mock/browser only.',
              },
            ],
          },
        ],
      },
    },
  ],
}
