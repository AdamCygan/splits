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
      ':matches(TSTypeAliasDeclaration > TSUnionType, TSTypeAliasDeclaration) > TSLiteralType > Literal[raw=/^[\'"]/]',
    message:
      "Use a string enum (`enum Plan { Free = 'free', … }`) instead of a string-literal union type; compare and pass `Plan.Free`, and build zod/pgEnum lists from the enum.",
  },
  {
    selector:
      'TSTypeAliasDeclaration TSIndexedAccessType:has(TSTypeQuery) > TSTypeOperator, TSTypeAliasDeclaration > TSIndexedAccessType[indexType.literal.value="number"]:has(TSTypeQuery)',
    message:
      'Do not derive a union from an `as const` array (`(typeof LIST)[number]`): declare an enum and use `Object.values(Enum)` for the list.',
  },
  {
    selector: 'SwitchStatement',
    message:
      'Use an enum-keyed registry instead of switch: `const handlers: Record<State, Handler | Component | value> = { [State.A]: … }` and look the state up.',
  },
  {
    selector:
      ':matches(TSPropertySignature > TSTypeAnnotation, TSPropertySignature > TSTypeAnnotation > TSUnionType, CallExpression > TSTypeParameterInstantiation, CallExpression > TSTypeParameterInstantiation > TSUnionType) > TSLiteralType[literal.raw=/^[\'"][^/]/]',
    message:
      'Use an enum member instead of a string literal type (e.g. `status: ConfirmEmailStatus.Failed`, `useState<EditTarget | null>`).',
  },
  {
    selector:
      ':function :matches(TSInterfaceDeclaration, TSTypeAliasDeclaration)',
    message:
      'Declare interfaces and types at the top of the file, not inside a function or component.',
  },
  {
    selector: 'TSTypeLiteral',
    message:
      'Name the object type: declare an interface at the top of the file (or in a shared dto/types file when several files use it) instead of an inline `{ … }` type.',
  },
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
    regex: String.raw`/data/client/api$`,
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
 * Warunki mają nazwy: warunek ifa, pętli, ternary i `{warunek && <X />}` w JSX to jedna nazwana
 * wartość (`isExpired`, `!user`, `draft.dirty`). Porównania, wywołania i złożenia (&&, ||) trafiają
 * najpierw do stałej o opisowej nazwie. Ternary stoi tylko jako wartość stałej lub przypisania,
 * a złożony warunek logiczny tylko w stałej albo jako wynik nazwanej funkcji (predykatu).
 */
const descriptiveConditions = {
  meta: {
    type: 'suggestion',
    messages: {
      named:
        'Put the condition in a descriptively named const first, e.g. `const isExpired = …; if (isExpired)`.',
      ternary:
        'Assign the ternary to a descriptively named const (`const label = isPro ? … : …`) and use the const here.',
      logical:
        'Put the combined condition in a descriptively named const (`const canSave = isValid && !isPending`) and use the const here.',
    },
    schema: [],
  },
  create(context) {
    const services = context.sourceCode.parserServices
    const checker = services?.program?.getTypeChecker()
    /** @param {any} node */
    const isNamed = (node) => {
      switch (node.type) {
        case 'Identifier':
        case 'ThisExpression':
          return true
        case 'MetaProperty':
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
    /** @param {any} node */
    const checkTest = (node) => {
      if (node && !isNamed(node)) {
        context.report({ node, messageId: 'named' })
      }
    }
    /** @param {any} node */
    const checkLoopTest = (node) => {
      if (node && node.type === 'LogicalExpression') {
        context.report({ node, messageId: 'named' })
      }
    }
    /** @param {any} node */
    const isBoolean = (node) => {
      if (!checker || !services.esTreeNodeToTSNodeMap) {
        return false
      }
      const type = checker.getTypeAtLocation(
        services.esTreeNodeToTSNodeMap.get(node),
      )
      const parts = type.isUnion() ? type.types : [type]

      return parts.every((part) => (part.flags & 528) !== 0) // Boolean | BooleanLiteral
    }
    /** @param {any} fn */
    const isNamedFunction = (fn) =>
      fn.type === 'FunctionDeclaration' ||
      (fn.parent &&
        [
          'VariableDeclarator',
          'Property',
          'MethodDefinition',
          'PropertyDefinition',
        ].includes(fn.parent.type))

    return {
      /** @param {any} node */
      IfStatement(node) {
        checkTest(node.test)
      },
      // Pętle liczą warunek przy każdym obrocie: wystarczy jedno porównanie, złożenie idzie do predykatu.
      /** @param {any} node */
      WhileStatement(node) {
        checkLoopTest(node.test)
      },
      /** @param {any} node */
      DoWhileStatement(node) {
        checkLoopTest(node.test)
      },
      /** @param {any} node */
      ForStatement(node) {
        checkLoopTest(node.test)
      },
      /** @param {any} node */
      ConditionalExpression(node) {
        checkTest(node.test)
        const parent = node.parent
        const isValue =
          (parent.type === 'VariableDeclarator' && parent.init === node) ||
          (parent.type === 'AssignmentExpression' && parent.right === node) ||
          parent.type === 'ConditionalExpression'
        if (!isValue) {
          context.report({ node, messageId: 'ternary' })
        }
      },
      /** @param {any} node */
      'JSXExpressionContainer > LogicalExpression[operator="&&"]'(node) {
        checkTest(node.left)
      },
      /** @param {any} node */
      LogicalExpression(node) {
        if (node.operator === '??') {
          return
        }
        const parent = node.parent
        const isPart =
          parent.type === 'LogicalExpression' ||
          (parent.type === 'UnaryExpression' && parent.operator === '!')
        const isNamedValue =
          (parent.type === 'VariableDeclarator' && parent.init === node) ||
          (parent.type === 'AssignmentExpression' && parent.right === node)
        const isPredicateResult =
          (parent.type === 'ReturnStatement' &&
            isNamedFunction(
              context.sourceCode
                .getAncestors(node)
                .findLast((ancestor) => ancestor.type.includes('Function')),
            )) ||
          (parent.type === 'ArrowFunctionExpression' &&
            parent.body === node &&
            isNamedFunction(parent))
        const isTest =
          ['IfStatement', 'ConditionalExpression'].includes(parent.type) &&
          parent.test === node
        const isRender =
          parent.type === 'JSXExpressionContainer' && node.operator === '&&'
        if (isPart || isNamedValue || isPredicateResult || isTest || isRender) {
          return
        }
        if (isBoolean(node)) {
          context.report({ node, messageId: 'logical' })
        }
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

/**
 * Funkcja dostaje parametry jako jeden obiekt: `interface FooProps` i destrukturyzacja
 * w sygnaturze (`function foo({ a, b }: FooProps)`). Wyjątki, w których sygnaturę narzuca
 * ktoś inny: funkcja przekazywana dalej jako wartość (callback, handler, `onClick={save}`),
 * type guard (`value is X` potrzebuje nazwanego parametru) i parametr resztowy.
 */
const destructuredParams = {
  meta: {
    type: 'suggestion',
    messages: {
      props:
        'Take one props object: declare `interface {{name}}Props`, name the parameter `props` (`(props: {{name}}Props)`) and destructure it in the first line (`const { a, b } = props`).',
      destructure:
        'Destructure props in the first line (`const { a, b } = props`) instead of reading `props.{{key}}`.',
      firstLine:
        'Destructure props in the first line of the body: `const { a, b } = props`.',
    },
    schema: [],
  },
  create(context) {
    /** @param {any} param */
    const isPropsIdentifier = (param) =>
      param.type === 'Identifier' &&
      param.name === 'props' &&
      Boolean(param.typeAnnotation)
    /** @param {any} param */
    const isPropsParam = (param) =>
      isPropsIdentifier(param) ||
      (param.type === 'AssignmentPattern' && isPropsIdentifier(param.left))
    /** @param {any} node */
    const checkBody = (node) => {
      const body = node.body
      if (body.type !== 'BlockStatement') {
        context.report({ node: body, messageId: 'firstLine' })

        return
      }
      const first = body.body[0]
      const destructuresFirst =
        first?.type === 'VariableDeclaration' &&
        first.declarations[0]?.id.type === 'ObjectPattern' &&
        first.declarations[0].init?.type === 'Identifier' &&
        first.declarations[0].init.name === 'props'
      if (!destructuresFirst) {
        context.report({ node: first ?? body, messageId: 'firstLine' })
      }
    }

    /** @param {any} declared @param {string} name */
    const isPassedAsValue = (declared, name) =>
      context.sourceCode
        .getDeclaredVariables(declared)
        .filter((variable) => variable.name === name)
        .some((variable) =>
          variable.references.some((reference) => {
            const parent = reference.identifier.parent
            const isCall =
              parent.type === 'CallExpression' &&
              parent.callee === reference.identifier
            const isTypeOrExport =
              parent.type === 'TSTypeQuery' || parent.type === 'ExportSpecifier'

            return !isCall && !isTypeOrExport
          }),
        )

    /** @param {any} node @param {any} declared @param {string} name */
    const check = (node, declared, name) => {
      const params = node.params
      const isTypeGuard =
        node.returnType?.typeAnnotation?.type === 'TSTypePredicate'
      const hasRest = params.some(
        (/** @type {any} */ param) => param.type === 'RestElement',
      )
      const isOk =
        params.length === 0 ||
        (params.length === 1 && isPropsParam(params[0])) ||
        isTypeGuard ||
        hasRest ||
        isPassedAsValue(declared, name)

      const usesPropsObject =
        params.length === 1 && isPropsParam(params[0]) && !isTypeGuard

      if (usesPropsObject) {
        checkBody(node)
      }

      if (!isOk) {
        const base = name.replace(/^use(?=[A-Z])/, '')

        context.report({
          node: params[0],
          messageId: 'props',
          data: { name: base.charAt(0).toUpperCase() + base.slice(1) },
        })
      }
    }

    return {
      /** @param {any} node */
      'MemberExpression[object.name="props"]'(node) {
        const fn = context.sourceCode
          .getAncestors(node)
          .findLast((/** @type {any} */ ancestor) =>
            ancestor.type.includes('Function'),
          )
        const ownsProps = fn?.params.some((/** @type {any} */ param) =>
          isPropsParam(param),
        )
        if (ownsProps) {
          context.report({
            node,
            messageId: 'destructure',
            data: { key: node.property.name ?? '…' },
          })
        }
      },
      /** @param {any} node */
      FunctionDeclaration(node) {
        if (node.id) {
          check(node, node, node.id.name)
        }
      },
      /** @param {any} node */
      VariableDeclarator(node) {
        const init = node.init
        const isNamedFunction =
          node.id.type === 'Identifier' &&
          init &&
          (init.type === 'ArrowFunctionExpression' ||
            init.type === 'FunctionExpression')

        if (isNamedFunction) {
          check(init, node, node.id.name)
        }
      },
    }
  },
}

/**
 * Obiekt zwracany przez return tylko wymienia nazwy: wyrażenia (warunki, wywołania,
 * funkcje, działania) trafiają wcześniej do stałych o opisowych nazwach.
 */
const simpleReturnObject = {
  meta: {
    type: 'suggestion',
    messages: {
      named:
        'Move this value to a named const above the return and return it by name (`const {{key}} = …; return { {{key}} }`).',
    },
    schema: [],
  },
  create(context) {
    /** @param {any} node @returns {boolean} */
    const isSimple = (node) => {
      switch (node.type) {
        case 'Identifier':
        case 'Literal':
        case 'ThisExpression':
        case 'ObjectExpression':
        case 'ArrayExpression':
          return true
        case 'TemplateLiteral':
          return node.expressions.length === 0
        case 'MemberExpression':
          return (
            isSimple(node.object) && (!node.computed || isSimple(node.property))
          )
        case 'ChainExpression':
        case 'TSNonNullExpression':
        case 'TSAsExpression':
        case 'TSSatisfiesExpression':
          return isSimple(node.expression)
        case 'UnaryExpression':
          return node.operator === '-' && node.argument.type === 'Literal'
        default:
          return false
      }
    }

    /** @param {any} node */
    const unwrap = (node) => {
      let current = node

      while (
        current &&
        (current.type === 'TSAsExpression' ||
          current.type === 'TSSatisfiesExpression')
      ) {
        const isAsConst =
          current.type === 'TSAsExpression' &&
          current.typeAnnotation.type === 'TSTypeReference' &&
          current.typeAnnotation.typeName.name === 'const'

        if (isAsConst) {
          return null
        }

        current = current.expression
      }

      return current
    }

    return {
      /** @param {any} node */
      ReturnStatement(node) {
        const object = unwrap(node.argument)
        const isObject = object?.type === 'ObjectExpression'

        if (!isObject) {
          return
        }

        for (const property of object.properties) {
          const isComplexProperty =
            property.type === 'Property' &&
            !property.method &&
            !isSimple(property.value)

          if (isComplexProperty) {
            const key = property.key.name ?? property.key.value

            context.report({
              node: property.value,
              messageId: 'named',
              data: { key },
            })
          }
        }
      },
    }
  },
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
      local: {
        rules: {
          'descriptive-conditions': descriptiveConditions,
          'destructured-params': destructuredParams,
          'simple-return-object': simpleReturnObject,
        },
      },
    },
    rules: {
      'local/descriptive-conditions': 'error',
      'local/destructured-params': 'error',
      // Funkcje w środku komponentu też biorą `props` i od razu je rozpakowują.
      'no-shadow': ['warn', { allow: ['props'] }],
      'local/simple-return-object': 'error',
      // Enum porównujemy tylko z członkiem enuma, nigdy z gołym napisem.
      '@typescript-eslint/no-unsafe-enum-comparison': 'error',
    },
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
