//  @ts-check

import stylistic from '@stylistic/eslint-plugin'
import { tanstackConfig } from '@tanstack/eslint-config'
import security from 'eslint-plugin-security'

/**
 * Nazwy opisowe: zmienne, parametry i importy nie są skrótami słów
 * (e → event/error, x → entry, tx → transaction, vm → viewModel…). Jednoliterowe łapie id-length.
 */
const abbreviation = String.raw`/^_*(acc|arg|args|arr|brk|btn|cb|cfg|cls|cmd|cnt|csp|ctx|cur|db|def|deps|desc|doc|el|err|ev|fn|idx|iso|iv|lvl|mod|msg|nav|nl|num|obj|op|opts|ph|pos|pref|prev|qr|req|res|sel|sp|str|subs|tmp|tpl|tx|tz|ua|uid|val|vars|vm|ymd)$/`
const namingRules = [
  'VariableDeclarator > Identifier.id',
  ':function > Identifier.params',
  'AssignmentPattern > Identifier.left',
  'CatchClause > Identifier.param',
  'ObjectPattern > Property > Identifier.value',
  'ArrayPattern > Identifier',
  'RestElement > Identifier',
  'ImportNamespaceSpecifier > Identifier.local',
  'ImportDefaultSpecifier > Identifier.local',
].map((declaration) => ({
  selector: `${declaration}[name=${abbreviation}]`,
  message:
    'Use a descriptive name instead of an abbreviation (event, error, transaction, viewModel, response…).',
}))

/** Zasady kodu (src i testy): opisowe nazwy, nazwane typy parametrów, bez IIFE. */
/** Błędy API rozpoznajemy po ErrorCode, a nie po liczbach (patrz src/shared/domain/error-code.ts). */
const httpStatusComparison = {
  selector:
    'BinaryExpression:matches([left.name=/status/i], [left.property.name=/status/i], [right.name=/status/i], [right.property.name=/status/i]) > Literal[value>=400][value<=599]',
  message:
    'Do not compare HTTP error statuses: use ErrorCode (e.g. `failure.code === ErrorCode.Unauthorized`).',
}

const codeRules = [
  ...namingRules,
  httpStatusComparison,
  {
    selector:
      ':function > :matches(Identifier, ObjectPattern, ArrayPattern).params > TSTypeAnnotation > TSTypeLiteral',
    message:
      'Define an interface (e.g. `interface FooProps`) for the parameter and destructure it, instead of an inline object type.',
  },
  {
    selector:
      ':function > AssignmentPattern.params > .left > TSTypeAnnotation > TSTypeLiteral',
    message:
      'Define an interface for the parameter and destructure it, instead of an inline object type.',
  },
  {
    selector:
      'CallExpression > :matches(ArrowFunctionExpression, FunctionExpression).callee',
    message:
      'Do not use IIFEs: extract a named function (or a component) and call it.',
  },
  {
    selector: 'JSXAttribute[name.name="dangerouslySetInnerHTML"]',
    message:
      'Avoid dangerouslySetInnerHTML (XSS). If the HTML is fully ours, disable this line with a comment saying why it is safe.',
  },
]

const testCall = 'CallExpression[callee.name=/^(it|test)$/]'
const testModifierCall =
  'CallExpression[callee.object.name=/^(it|test)$/][callee.property.name=/^(skip|only|fixme|fail)$/]'
const eachCall =
  ':matches(CallExpression[callee.callee.property.name="each"], CallExpression[callee.callee.name="testEach"])'
const notShould = '[value=/^(?!Should )/]'
const titleMessage = 'Test titles start with "Should …".'
const loops =
  ':matches(ForStatement, ForOfStatement, ForInStatement, WhileStatement, DoWhileStatement, CallExpression[callee.property.name="forEach"])'

/** Zasady testów: tytuły od „Should”, przypadki przez it.each / testEach, bez pętli z asercjami. */
const testRules = [
  // Testy sprawdzają surowe odpowiedzi HTTP, więc mogą porównywać statusy.
  ...codeRules.filter((rule) => rule !== httpStatusComparison),
  ...[testCall, testModifierCall, eachCall].flatMap((call) => [
    {
      selector: `${call} > Literal.arguments:first-child${notShould}`,
      message: titleMessage,
    },
    {
      selector: `${call} > TemplateLiteral.arguments:first-child > TemplateElement.quasis:first-child[value.raw=/^(?!Should )/]`,
      message: titleMessage,
    },
  ]),
  {
    selector: `${loops} :matches(${testCall}, ${testModifierCall})`,
    message:
      'Do not generate tests in a loop: use it.each (Vitest) or testEach (Playwright).',
  },
  {
    selector: `${loops} CallExpression[callee.name="expect"]`,
    message:
      'Do not assert in a loop: use it.each, or collect results and assert once.',
  },
]

/**
 * Wzorce niebezpieczne niezależnie od kontekstu (eslint-plugin-security). Bez reguł opartych
 * na heurystyce (detect-object-injection, detect-unsafe-regex, detect-non-literal-regexp,
 * detect-non-literal-fs-filename): przy TypeScripcie dają głównie fałszywe alarmy, a te
 * przypadki dokładniej sprawdza CodeQL w CI (js/redos, js/polynomial-redos, js/regex-injection).
 */
const securityRules = {
  'security/detect-bidi-characters': 'error',
  'security/detect-buffer-noassert': 'error',
  'security/detect-child-process': 'error',
  'security/detect-disable-mustache-escape': 'error',
  'security/detect-eval-with-expression': 'error',
  'security/detect-new-buffer': 'error',
  'security/detect-no-csrf-before-method-override': 'error',
  'security/detect-non-literal-require': 'error',
  'security/detect-pseudoRandomBytes': 'error',
  'no-eval': 'error',
  'no-implied-eval': 'error',
  'no-new-func': 'error',
  'no-script-url': 'error',
}

/**
 * Warstwy funkcji (src/features/<nazwa>): views → controllers → data / domain.
 * Widok tylko wyświetla; wywołania API i mutacje są w kontrolerach (use-*.ts),
 * a reguły biznesowe w domain/ (czyste funkcje, bez Reacta i sieci).
 */
const serverOnly = {
  regex: String.raw`(^#/server/|\.server$)`,
  message:
    'Server-only code (Drizzle, Hono, secrets) must not reach the browser bundle.',
}
const viewImports = [
  serverOnly,
  {
    regex: String.raw`/data/api$`,
    message:
      'Views do not call the API: use a controller (controllers/use-*.ts).',
  },
  {
    regex: String.raw`^#/shared/data/mutations$`,
    importNames: ['useDataMutation'],
    message:
      'Views do not run mutations: use a controller (controllers/use-*.ts).',
  },
]
const domainImports = [
  serverOnly,
  {
    regex: String.raw`^(react|react-dom|sonner|@tanstack/.*|#/lib/api-client|#/components/.*)$|/(controllers|views)/|/data/(?!dto$)`,
    message: 'Domain code is pure: no React, no network, no views.',
  },
]

/**
 * Warunek ifa to jedna nazwana wartość (`if (isExpired)`, `if (!user)`, `if (draft.dirty)`);
 * porównania, wywołania i złożenia trafiają najpierw do stałej o opisowej nazwie.
 */
const descriptiveIfCondition = {
  meta: {
    type: 'suggestion',
    messages: {
      named:
        'Put the if condition in a descriptively named const first, e.g. `const isExpired = …; if (isExpired)`.',
    },
    schema: [],
  },
  create(context) {
    /** @param {any} node */
    const isNamed = (node) => {
      switch (node.type) {
        case 'Identifier':
        case 'ThisExpression':
          return true
        case 'MemberExpression':
          return !node.computed && isNamed(node.object)
        case 'ChainExpression':
        case 'TSNonNullExpression':
          return isNamed(node.expression)
        case 'UnaryExpression':
          return node.operator === '!' && isNamed(node.argument)
        default:
          return false
      }
    }
    return {
      /** @param {any} node */
      IfStatement(node) {
        if (!isNamed(node.test))
          context.report({ node: node.test, messageId: 'named' })
      },
    }
  },
}

/**
 * Czytelność bloków: każdy if, else i pętla ma klamry, a instrukcje są pogrupowane
 * pustymi liniami — deklaracje osobno, bloki (if, pętle, try, switch) oddzielone od reszty,
 * pusta linia przed return. Stała z nazwanym warunkiem zostaje przyklejona do swojego ifa.
 */
const declarations = ['const', 'let', 'var']
const blockRules = {
  curly: ['error', 'all'],
  '@stylistic/padding-line-between-statements': [
    'error',
    { blankLine: 'always', prev: '*', next: 'return' },
    { blankLine: 'always', prev: declarations, next: '*' },
    { blankLine: 'any', prev: declarations, next: declarations },
    { blankLine: 'always', prev: '*', next: 'block-like' },
    { blankLine: 'always', prev: 'block-like', next: '*' },
    { blankLine: 'any', prev: declarations, next: 'if' },
    { blankLine: 'always', prev: 'directive', next: '*' },
    { blankLine: 'any', prev: 'directive', next: 'directive' },
    { blankLine: 'any', prev: '*', next: ['case', 'default'] },
  ],
}

export default [
  ...tanstackConfig,
  {
    plugins: { security },
    rules: securityRules,
  },
  {
    plugins: { '@stylistic': stylistic },
    rules: blockRules,
  },
  {
    plugins: {
      local: { rules: { 'descriptive-if-condition': descriptiveIfCondition } },
    },
    rules: { 'local/descriptive-if-condition': 'error' },
  },
  {
    rules: {
      'import/no-cycle': 'off',
      'import/order': 'off',
      'sort-imports': 'off',
      '@typescript-eslint/array-type': 'off',
      '@typescript-eslint/require-await': 'off',
      'pnpm/json-enforce-catalog': 'off',
      '@typescript-eslint/consistent-type-definitions': ['error', 'interface'],
      'no-restricted-syntax': ['error', ...codeRules],
      'id-length': ['error', { min: 2, properties: 'never' }],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: [
      'src/server/**',
      'src/**/*.server.ts',
      'src/server.ts',
      'src/routes/api/**',
    ],
    rules: { 'no-restricted-imports': ['error', { patterns: [serverOnly] }] },
  },
  {
    files: ['src/features/*/views/**'],
    rules: {
      'no-restricted-imports': ['error', { patterns: viewImports }],
      'no-restricted-syntax': [
        'error',
        ...codeRules,
        {
          selector: 'ImportSpecifier[imported.name="useMutation"]',
          message:
            'Views do not run mutations: use a controller (controllers/use-*.ts).',
        },
      ],
    },
  },
  {
    // Trasy (controllers/*.server.ts) nie piszą zapytań: baza i transakcje są w data/.
    files: ['src/features/*/controllers/**/*.server.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: String.raw`^(drizzle-orm|#/server/db/.*)$`,
              message:
                'Controllers do not query the database: add a function in data/*.server.ts.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/features/*/domain/**', 'src/shared/domain/**'],
    rules: { 'no-restricted-imports': ['error', { patterns: domainImports }] },
  },
  {
    files: ['tests/**/*.test.ts', 'tests/**/*.spec.ts'],
    rules: {
      'no-restricted-syntax': ['error', ...testRules],
      // Testy celowo wysyłają adresy javascript:, żeby sprawdzić, że aplikacja je odrzuca.
      'no-script-url': 'off',
    },
  },
  {
    ignores: [
      'eslint.config.js',
      '.dependency-cruiser.cjs',
      'prettier.config.js',
      '.output/**',
      'drizzle/**',
      'test-results/**',
      'tests/e2e/reset-db.mjs',
    ],
  },
]
