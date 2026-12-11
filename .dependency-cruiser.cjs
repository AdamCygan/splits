// @ts-check
/**
 * Granice zależności w kodzie (dependency-cruiser). ESLint pilnuje pojedynczych importów,
 * a tu sprawdzamy całe ścieżki: także to, co trafia do przeglądarki pośrednio, przez
 * kilka plików. Uruchamianie: `pnpm deps` (CI robi to razem z lintem).
 *
 * Warstwy funkcji (src/features/<nazwa>): views → controllers → data / domain.
 * domain/ to czyste reguły biznesowe; shared/, lib/ i components/ są wspólne i nie znają
 * żadnej funkcji z features/.
 */

/** Kod serwera: baza, Hono, sekrety. */
const serverCode = String.raw`^src/(server/|server\.ts$|routes/api/)|\.server\.tsx?$`

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'error',
      comment:
        'Moduły nie zależą od siebie w kółko: kolejność ładowania i testy stają się nieprzewidywalne. Wydziel wspólną część do osobnego pliku.',
      // routeTree.gen.ts generuje TanStack Router: rejestruje router, który z niego korzysta.
      from: { pathNot: String.raw`^src/routeTree\.gen\.ts$` },
      to: {
        circular: true,
        dependencyTypesNot: ['type-only'],
        viaOnly: { pathNot: String.raw`^src/routeTree\.gen\.ts$` },
      },
    },
    {
      name: 'server-code-stays-on-server',
      severity: 'error',
      comment:
        'Kod przeglądarki nie może sięgać (nawet pośrednio) po kod serwera: Drizzle, Hono i sekrety nie trafiają do paczki klienta.',
      // routeTree.gen.ts tylko rejestruje trasy API; ich kod dzieli od klienta TanStack Start.
      from: {
        path: '^src/',
        pathNot: [serverCode, String.raw`^src/routeTree\.gen\.ts$`],
      },
      to: {
        path: serverCode,
        dependencyTypesNot: ['type-only'],
      },
    },
    {
      name: 'shared-does-not-know-features',
      severity: 'error',
      comment:
        'shared/, lib/ i components/ są wspólne dla wszystkich funkcji, więc nie importują niczego z features/. Wyjątek: components/layout, czyli powłoka aplikacji, która składa ekran z funkcji (menu konta, paleta poleceń).',
      from: {
        path: '^src/(shared|lib|components)/',
        pathNot: '^src/components/layout/',
      },
      to: { path: '^src/features/', dependencyTypesNot: ['type-only'] },
    },
    {
      name: 'domain-is-pure',
      severity: 'error',
      comment:
        'domain/ to czyste funkcje: bez Reacta, sieci, widoków i kontrolerów (z data/ wolno brać tylko typy DTO).',
      from: { path: '^src/(features/[^/]+|shared)/domain/' },
      to: {
        path: [
          '/(controllers|views)/',
          String.raw`/data/(?!dto\.ts$)`,
          '^src/components/',
          String.raw`^src/lib/api-client\.ts$`,
          '(^|/)node_modules/(react|react-dom|sonner|@tanstack)/',
        ],
        dependencyTypesNot: ['type-only'],
      },
    },
    {
      name: 'views-do-not-call-the-api',
      severity: 'error',
      comment:
        'Widok tylko wyświetla: wywołania API są w kontrolerach (controllers/use-*.ts).',
      from: { path: '^src/features/[^/]+/views/' },
      to: { path: String.raw`/data/client/api\.ts$` },
    },
    {
      name: 'data-server-files-are-server-only',
      severity: 'error',
      comment:
        'data/server/ to kod serwera (baza, Stripe, sesje): każdy plik ma końcówkę .server.ts.',
      from: {
        path: String.raw`^src/features/[^/]+/data/server/(?!.*\.server\.ts$)`,
      },
      to: {},
    },
    {
      name: 'data-client-does-not-import-data-server',
      severity: 'error',
      comment:
        'data/client/ (API, zapytania, klucze TanStack Query) trafia do przeglądarki: nie sięga do data/server/.',
      from: { path: '^src/features/[^/]+/data/client/' },
      to: { path: '/data/server/' },
    },
    {
      name: 'controllers-do-not-query-the-database',
      severity: 'error',
      comment:
        'Trasy API (controllers/*.server.ts) nie piszą zapytań: baza i transakcje są w data/server/*.server.ts.',
      from: {
        path: String.raw`^src/features/[^/]+/controllers/.*\.server\.ts$`,
      },
      to: { path: ['^src/server/db/', '(^|/)node_modules/drizzle-orm/'] },
    },
    {
      name: 'app-does-not-import-tests',
      severity: 'error',
      comment: 'Kod aplikacji nie zależy od testów.',
      from: { path: '^src/' },
      to: { path: '^tests/' },
    },
    {
      name: 'not-to-unresolvable',
      severity: 'error',
      comment: 'Import wskazuje na plik albo pakiet, którego nie ma.',
      from: {},
      to: { couldNotResolve: true },
    },
    {
      name: 'not-to-undeclared-package',
      severity: 'error',
      comment:
        'Pakiet jest używany, ale nie ma go w package.json (działa tylko przypadkiem, jako zależność innej paczki).',
      from: {},
      to: {
        dependencyTypes: [
          'npm-no-pkg',
          'npm-unknown',
          'unknown',
          'undetermined',
        ],
      },
    },
    {
      name: 'app-not-to-dev-dependency',
      severity: 'error',
      comment:
        'Kod aplikacji nie importuje pakietów z devDependencies: na produkcji ich nie ma.',
      from: { path: '^src/', pathNot: String.raw`\.d\.ts$` },
      to: {
        dependencyTypes: ['npm-dev'],
        dependencyTypesNot: ['type-only'],
        pathNot: '(^|/)node_modules/@types/',
      },
    },
    {
      name: 'no-orphans',
      severity: 'warn',
      comment:
        'Plik, którego nic nie importuje: martwy kod albo zapomniany import. Usuń go albo podłącz.',
      from: {
        orphan: true,
        pathNot: [
          String.raw`(^|/)\.[^/]+\.(js|cjs|mjs|ts|json)$`,
          String.raw`\.d\.ts$`,
          String.raw`(^|/)tsconfig\.json$`,
          String.raw`^src/routes/`,
          String.raw`^src/(router\.tsx|server\.ts|routeTree\.gen\.ts)$`,
          // Uruchamiane przez konfigurację testów, nie przez import.
          String.raw`^tests/e2e/reset-db\.mjs$`,
          String.raw`^tests/api/global-setup\.ts$`,
        ],
      },
      to: {},
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: String.raw`^(\.output|drizzle|test-results)/` },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      mainFields: ['module', 'main', 'types', 'typings'],
    },
    skipAnalysisNotInRules: true,
    reporterOptions: {
      text: { highlightFocused: true },
    },
  },
}
