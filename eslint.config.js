import js from '@eslint/js'
import hooks from 'eslint-plugin-react-hooks'
import globals from 'globals'
import ts from 'typescript-eslint'

export default ts.config(
  { ignores: ['dist', 'playwright-report', 'test-results', 'node_modules'] },
  js.configs.recommended,
  ts.configs.recommendedTypeChecked,
  { languageOptions: { globals: globals.browser, parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } } },
  { files: ['src/**/*.{ts,tsx}'], ...hooks.configs.flat.recommended },
  { rules: { '@typescript-eslint/no-unused-vars': ['error', { varsIgnorePattern: '^_', argsIgnorePattern: '^_' }] } },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/**/*.test.*'],
    rules: {
      // El servidor simulado no puede llegar a producción.
      'no-restricted-imports': ['error', { patterns: ['**/e2e/**', '**/pruebas/**'] }],
      // Las fechas del hotel salen de la API, nunca del reloj del navegador.
      'no-restricted-syntax': ['error', { selector: "NewExpression[callee.name='Date'][arguments.length=0]", message: 'No uses el reloj del navegador: «hoy» viene de la API.' }],
      'no-restricted-properties': ['error', { object: 'Date', property: 'now', message: 'No uses el reloj del navegador: «hoy» viene de la API.' }],
    },
  },
  // Playwright exige desestructurar los fixtures aunque no se use ninguno.
  { files: ['e2e/**/*.ts'], rules: { 'no-empty-pattern': 'off' } },
  { files: ['**/*.js'], ...ts.configs.disableTypeChecked },
)
