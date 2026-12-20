// Bundle minimo por handler para mitigar cold start (SRV-BP-006): un artefacto
// liviano por funcion, tree-shaking, un solo .mjs por Lambda.
//
// El AWS SDK v3 se marca EXTERNAL: el runtime Node de Lambda (nodejs20.x+) ya lo
// provee, asi que bundlearlo solo infla el paquete y empeora el cold start. Si se
// despliega en un runtime que NO lo trae, se elimina de `external`. Powertools SI
// se bundlea (no viene en el runtime salvo layer).
import { build } from 'esbuild';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

// Directorios de handlers: `handlers/` (base) y `bian/` (perfil BIAN, opcional: si la
// carpeta no existe se omite). Cada handler se emite plano como dist/handlers/<nombre>.mjs
// (mismos nombres que antes; el handler BIAN queda como bian.handler.mjs).
const HANDLER_DIRS = [
  'src/infrastructure/entry-points/handlers',
  'src/infrastructure/entry-points/bian',
];
const entryPoints = Object.fromEntries(
  HANDLER_DIRS.filter((dir) => existsSync(dir)).flatMap((dir) =>
    readdirSync(dir)
      .filter((f) => f.endsWith('.handler.ts'))
      .map((f) => [f.replace(/\.ts$/, ''), join(dir, f)]),
  ),
);
await build({
  entryPoints,
  bundle: true,
  minify: true,
  sourcemap: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  outdir: 'dist/handlers',
  outExtension: { '.js': '.mjs' },
  // Provisto por el runtime de Lambda -> no bundlear (cold start SRV-BP-006).
  external: ['@aws-sdk/*'],
  banner: {
    // shim para __dirname/require en ESM si alguna dep lo requiere
    js: "import { createRequire as _cr } from 'module'; const require = _cr(import.meta.url);",
  },
  logLevel: 'info',
});

console.log(`esbuild: ${Object.keys(entryPoints).length} handlers empaquetados en dist/handlers`);
