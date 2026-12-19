const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    // Config files run in Node
    files: ['*.config.js', 'babel.config.js', 'metro.config.js'],
    languageOptions: { globals: { __dirname: 'readonly', require: 'readonly', module: 'writable' } },
  },
  { ignores: ['dist/*', 'drizzle/*', 'spikes/*', 'docs/*', 'android/*', 'ios/*', '.expo/*'] },
  {
    // Forgotten await (e.g. File.copy in SDK 58) as an error; needs type information
    files: ['**/*.ts', '**/*.tsx'],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: __dirname } },
    rules: { '@typescript-eslint/no-floating-promises': 'error' },
  },
  {
    // Domain logic and parser run without a device: no platform or Node dependencies
    files: ['packages/*/src/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            'react',
            'react-*',
            'react-native',
            'react-native/*',
            'expo',
            'expo-*',
            '@expo/*',
            'node:*',
          ],
        },
      ],
    },
  },
  {
    // The UI only calls use cases
    files: ['app/**'],
    rules: {
      'no-restricted-imports': ['error', { patterns: ['@/infra/*', '**/src/infra/*'] }],
    },
  },
]);
