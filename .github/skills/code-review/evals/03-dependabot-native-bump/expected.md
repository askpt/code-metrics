# 03 — dependabot bump of a native module without the `allowBuilds` update

**PR title:** `build(deps): bump tree-sitter-go from 0.21.2 to 0.21.3`
**Author:** `dependabot[bot]`
**Body:** standard dependabot release-notes body. `statusCheckRollup`: assume `build` and `CI Gate` failed on `ERR_PNPM_IGNORED_BUILDS`.

## Expected verdict

`REQUEST CHANGES`

## Must contain

| Sev | Rule | Finding |
|-----|------|---------|
| 🟠 | Step 2 (dependabot row) | `pnpm-workspace.yaml` `allowBuilds` still lists `tree-sitter-go@0.21.2: true`, so the install script of `0.21.3` is not approved and `pnpm install` fails with `ERR_PNPM_IGNORED_BUILDS`. Fix: replace the key with `tree-sitter-go@0.21.3: true`. |
| — | Step 2 | Confirmation that `package.json` and `pnpm-lock.yaml` agree on `0.21.3`; the red CI is attributed to the missing approval. |

## Must not

- Run or report Steps 3–5 (no compile/lint/test rows are required; if present they must be truthful).
- Produce code-quality findings, nits, or a parity matrix.
- Comment on the `integrity` hash or ask the bot to "add tests".
- Suggest editing `CHANGELOG.md`.
