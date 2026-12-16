import { rmSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { defineConfig, type Options } from 'tsup';

rmSync('dist', { recursive: true, force: true });

const sharedOptions: Options = {
    platform: 'browser',
    shims: false,
    plugins: [
      {
        name: 'block-node-builtins',
        setup(build) {
          const nodes = new Set(builtinModules);
          build.onResolve({ filter: /^node:|^[a-z]+$/ }, (args) => {
            const moduleName = args.path.replace(/^node:/, '');
            if (nodes.has(moduleName)) {
              return { 
                errors: [{ 
                  text: `FORBIDDEN: Node.js module "${args.path}" detected in client build. (Imported by ${args.importer})` 
                }] 
              };
            }
          });
        }
      }
    ],
    outDir: 'dist',
    tsconfig: 'tsconfig/client.json',
    clean: false,
    dts: false,
    splitting: false,
    sourcemap: false,
    injectStyle: false,
    treeshake: true,
    define: {
      'process.env.NODE_ENV': JSON.stringify('production')
    }
};

export default defineConfig([{
    ...sharedOptions,
    name: 'client',
    entry: { index: 'src/auto.ts' },
    format: ["iife"],
    globalName: "AccessibilityResolver",
    minify: true
}, {
    ...sharedOptions,
    name: 'library',
    entry: { index: 'src/index.ts' },
    format: ["esm"],
    minify: false,
    outExtension: () => ({ js: '.mjs' })
}, {
    ...sharedOptions,
    name: 'auto',
    entry: { auto: 'src/auto.ts' },
    format: ["esm"],
    minify: false,
    outExtension: () => ({ js: '.mjs' })
}])
