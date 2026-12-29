---
applyTo: "package.json,README.md,src/configuration.ts"
---

# Extension settings

- Every `codeMetrics.*` setting must have the same name, type and default in three places: `contributes.configuration` in `package.json`, `src/configuration.ts`, and the "Extension Settings" list in `README.md`. Flag a change that misses one.
- Users get the default from `package.json`. `DEFAULT_CONFIG` in `src/configuration.ts` is only a fallback, so a default changed only there has no effect.
- `src/configuration.ts` must validate what `package.json` restricts. For example, `minimum: 1` needs a check for a positive number.
- README format: `` - `codeMetrics.<name>`: <description> (default: `<value>`) ``
