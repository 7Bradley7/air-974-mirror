Promise safety probe: one floating promise and one misused promise.

```bash
npx biome lint --config-path=probe/promises.biome.json probe/promises.ts
npx eslint -c probe/eslint.config.js probe/promises.ts
```

Both report 2 errors.
