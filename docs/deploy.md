# Deploy and CI

Two workflows. `.github/workflows/ci.yml` runs checks on every push and on PRs into `main`. `.github/workflows/pages.yml` deploys to GitHub Pages on every push to `main` or `dev`.

## Pipeline

- `ci.yml`: install, `lint`, `typecheck`, `format:check`, `test`, `build`. No deploy.
- `pages.yml`: checks out both `main` and `dev`, runs the same checks on each, builds them and deploys them together. If either fails, nothing is deployed.
- Live URL (`main`): https://ucm-mms-tim4.github.io/mms-projekt/
- Test URL (`dev`): https://ucm-mms-tim4.github.io/mms-projekt/dev/

`pages.yml` has to be in both branches. Don't put a `dev/` folder into the `main` build output, it would collide with the dev site.

## GitHub settings this relies on

- Settings > Pages > Source: **GitHub Actions**.
- Settings > Environments > `github-pages` > Deployment branches: **`main` and `dev`**.

## Base path

Pages serves the site under `/mms-projekt/`, set as `base` in `vite.config.ts`. The dev build overrides it with `--base=/mms-projekt/dev/`. Reference assets through imports or `import.meta.env.BASE_URL`, never with absolute `/...` paths. If the repo is renamed, update `base`.
