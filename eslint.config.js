import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

// Counts <Foo /> and <foo.Bar /> as a use of Foo, which plain no-unused-vars misses.
const jsxUses = {
  rules: {
    mark: {
      create: (context) => ({
        JSXOpeningElement(node) {
          let name = node.name
          while (name.type === 'JSXMemberExpression') name = name.object
          if (name.type === 'JSXIdentifier') context.sourceCode.markVariableAsUsed(name.name, node)
        },
      }),
    },
  },
}

export default defineConfig([
  globalIgnores(['dist', 'test-results', 'playwright-report']),
  {
    files: ['src/**/*.{js,jsx}'],
    extends: [js.configs.recommended, reactHooks.configs.flat.recommended, reactRefresh.configs.vite],
    plugins: { jsx: jsxUses },
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    rules: { 'jsx/mark': 'error' },
  },
  {
    files: ['*.config.js', 'scripts/**/*.js', 'tests/**/*.js'],
    extends: [js.configs.recommended],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: { ...globals.node, ...globals.browser } },
  },
])
