# Take-Home Lab

Tab Six Media publishes this static UK take-home calculator. Chris is its founder
and the site’s editor. Chris trades as Tab Six Media, runs the site, is its data
controller and owns its original content. Use only Chris’s first name in public.

The default tax year is 2026/27, with 2025/26 available for comparison.
Estimates are for general information.

## Local review

Serve the repository root with `npx wrangler dev --local`. Run the Node checks
with `for f in tests/*.test.cjs; do node "$f" || exit 1; done`.
Public HTML is checked in directly. There is no template or page build step.
Keep the footer, bylines and structured data consistent when adding pages.
Regenerate `_redirects` using `node tests/gen-redirects.cjs` when paths change.
Keep account verification files verbatim.

### Optional browser checks

With Playwright and Chromium available, start `npx wrangler dev --local --ip 127.0.0.1 --port 8790`.
In another terminal, run `for f in tests/browser/*.cjs; do node "$f" || exit 1; done`.
Set `CHROMIUM_PATH` to use a local executable. Set `THL_PRINT_DIR` to a directory
outside the site to capture the fictional examples’ printed checklists.
The checks block third-party requests. The consent check simulates Google’s
interface, so verify the hosted message separately before release.

## Deploying

Since 13 November 2026 the Cloudflare Worker `takehomelab` is connected to this repository
(Workers Builds). Every push to `main` runs `npx wrangler deploy` automatically; there is no
build step. Use a review branch and obtain release approval before merging or deploying.
