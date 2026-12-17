# obsidian-test-kit

## 0.5.0

### Minor Changes

- e9cce8a: Use Obsidian 1.16 types, persist YAML edits in vault contents, and support component cleanup, plugin commands and requestUrl response accessors. Create files before editing them. Missing files now reject and metadata cache misses return null.

## 0.4.0

### Minor Changes

- 3e867d4: Add Obsidian 1.11 through 1.16 stubs for events, secrets, confirmation dialogs, declarative settings, slider formatting, and CLI registration. Test binary appends, external files, new notes, property menus, ordered Bases groups, and Pixi loading without adding runtime dependencies.

## 0.3.0

### Minor Changes

- e0d7ffe: Add settings pages, group and row controls, byte-accurate base64 encoding and per-file frontmatter edits with cache readback. Debounced calls now respect their delay and support chaining, cancellation and immediate execution. HTTP errors now reject by default. Pass `throw: false` to inspect error responses. Vitest is optional outside the matchers entry.

## 0.2.0

### Minor Changes

- 06f67c9: Node.js 22 or newer is now required (was `>=20`). Node 20 reached end-of-life in April 2026, and Vitest 5, jsdom 30 and `@testing-library/jest-dom` 7 no longer run on it. The build target is now `node22`, which on its own leaves the compiled output unchanged.
  
  Peer ranges and the public API are unchanged: `vitest >=1.0.0` and `@testing-library/jest-dom >=6.0.0` (optional). If you use the `obsidian-test-kit/matchers` entry with jest-dom 7, install `@testing-library/dom` yourself, since jest-dom 7 made it a required peer.
  
  The setup's mock `IntersectionObserver` now implements `scrollMargin`, which TypeScript 7's DOM types require.
  
  The kit is now built and tested against Vitest 5, jsdom 30, `@testing-library/jest-dom` 7 and TypeScript 7. The dev-only `unrun` dependency was removed. The kit still has no runtime dependencies.
  
  Releases now publish from GitHub Actions through npm trusted publishing, with provenance attestations.
