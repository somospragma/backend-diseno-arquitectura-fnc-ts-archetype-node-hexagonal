/**
 * Reglas de arquitectura DDD / hexagonal (ARQ-O-017, seccion 1.8) para dependency-cruiser.
 * Ejecutar: `pnpm lint:arch` (= depcruise src --config .dependency-cruiser.cjs).
 *
 * Las reglas 2, 3, 4 y 6 de ARQ-O-017 (value objects inmutables, raices sin setters ni
 * referencias a otras raices, repositorios sin entidades internas, entidades internas
 * privadas al agregado) inspeccionan el MODELO y viven en
 * `src/domain/architecture.test.ts` (jest); aqui van las reglas de DEPENDENCIAS.
 */
/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'error',
      comment: 'Dependencias circulares entre modulos.',
      from: {},
      to: { circular: true },
    },
    {
      name: 'domain-no-infrastructure',
      severity: 'error',
      comment: 'Regla 1: el dominio no depende de infraestructura ni de la capa application.',
      from: { path: '^src/domain' },
      to: { path: '^src/(infrastructure|application)' },
    },
    {
      name: 'domain-no-frameworks',
      severity: 'error',
      comment:
        'Regla 1: el dominio no importa paquetes de terceros (AWS SDK, zod, Powertools, ...).',
      from: { path: '^src/domain' },
      to: {
        dependencyTypes: [
          'npm',
          'npm-dev',
          'npm-optional',
          'npm-peer',
          'npm-bundled',
          'npm-no-pkg',
          'npm-unknown',
        ],
      },
    },
    {
      name: 'shared-kernel-independent',
      severity: 'error',
      comment: 'El shared kernel no depende de ningun contexto.',
      from: { path: '^src/domain/shared' },
      to: { path: '^src/domain/(?!shared/)[^/]+/' },
    },
    {
      name: 'contexts-independent',
      severity: 'error',
      comment:
        'Regla 5: los contextos (src/domain/<contexto>/) no dependen de otro contexto; solo de shared.',
      from: { path: '^src/domain/(?!shared/)([^/]+)/' },
      to: {
        path: '^src/domain/(?!shared/)([^/]+)/',
        pathNot: '^src/domain/$1/',
      },
    },
    {
      name: 'iso20022-isolated',
      severity: 'error',
      comment:
        'Perfil ISO 20022: solo lo usa su propio paquete o la composicion (application). Nunca el dominio ni otros adapters.',
      from: { pathNot: '^src/(infrastructure/driven-adapters/iso20022|application)/' },
      to: { path: '^src/infrastructure/driven-adapters/iso20022/' },
    },
    {
      name: 'bian-isolated',
      severity: 'error',
      comment:
        'Perfil BIAN: borrable. Solo lo usa su propio paquete o la composicion; el entry point REST no lo importa.',
      from: { pathNot: '^src/(infrastructure/entry-points/bian|application)/' },
      to: { path: '^src/infrastructure/entry-points/bian/' },
    },
    {
      name: 'driven-adapters-not-from-entry-points',
      severity: 'error',
      comment: 'Los entry points no importan adapters de salida: pasan por los casos de uso.',
      from: { path: '^src/infrastructure/entry-points' },
      to: { path: '^src/infrastructure/driven-adapters' },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    // Los tests (y utilidades de test) pueden importar libs de test (fast-check, yaml, ...).
    exclude: { path: '(\\.test\\.ts$|^src/test-support/)' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      extensions: ['.ts', '.js', '.mjs', '.json'],
      extensionAlias: { '.js': ['.ts', '.js'], '.mjs': ['.mts', '.mjs'] },
    },
    reporterOptions: { text: { highlightFocused: true } },
  },
};
