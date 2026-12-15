#!/usr/bin/env bash
set -euo pipefail

# A separate package boundary prevents Node from resolving self-references
# against the checkout. Only the test tools and optional peers come from it.
mkdir -p .work
fixture=$(mktemp -d .work/consumer.XXXXXX)
trap 'rm -rf "$fixture"' EXIT
pnpm pack --pack-destination "$fixture"
cp consumer/* "$fixture/"
(
  cd "$fixture"
  mkdir -p node_modules/obsidian-test-kit
  tar -xzf obsidian-test-kit-*.tgz --strip-components=1 -C node_modules/obsidian-test-kit
  # A bare import must work without access to the checkout's dev dependencies.
  node --permission --allow-fs-read=. bare.mjs
  tsc --ignoreConfig --noEmit --module NodeNext --target ES2022 --types node --strict --skipLibCheck false --exactOptionalPropertyTypes *.ts
  vp test run --config vitest.config.mjs
)
