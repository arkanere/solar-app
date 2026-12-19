// Lets plain `node --test` import this app's TypeScript: resolves `@/` and
// imports with no file extension, which Next does for us at build time.
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';

const root = new URL('../', import.meta.url);

registerHooks({
  resolve(specifier, context, nextResolve) {
    const url = specifier.startsWith('@/')
      ? new URL(specifier.slice(2), root)
      : /^\.\.?\//.test(specifier) && context.parentURL
        ? new URL(specifier, context.parentURL)
        : null;
    if (url) {
      for (const suffix of ['.ts', '/index.ts']) {
        const file = new URL(url.href + suffix);
        if (existsSync(file)) return nextResolve(file.href, context);
      }
    }
    return nextResolve(specifier, context);
  }
});
