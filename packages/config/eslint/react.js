/** @type {import('eslint').Linter.Config} */
module.exports = {
  extends: [require.resolve('./base.js')],
  env: {
    browser: true,
  },
  parserOptions: {
    ecmaFeatures: {
      jsx: true,
    },
  },
  settings: {
    react: {
      version: 'detect',
    },
  },
  rules: {
    // apps/web must not import server-authority algo
    'no-restricted-imports': [
      'error',
      {
        patterns: [
          {
            group: ['@vertexidea/shared/algo/server', '@vertexidea/shared/algo/server/*'],
            message:
              'apps/web must not import @vertexidea/shared/algo/server — use HTTP /api/v0 instead.',
          },
          {
            group: ['@vertexidea/mock', '@vertexidea/mock/*'],
            message:
              'apps/web must not import @vertexidea/mock store — call /api/v0 over HTTP.',
          },
        ],
      },
    ],
  },
};
