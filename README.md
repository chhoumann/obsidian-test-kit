# obsidian-test-kit

A shared, tested stand-in for the `obsidian` API for Vitest unit tests, plus the
jsdom polyfills Obsidian plugin code expects at runtime. You alias `obsidian` to
the kit's stub, add its setup to your Vitest config, and your plugin's pure logic
becomes testable without the Obsidian app - in either a jsdom or a bare `node`
test environment.

## Why this exists

Three plugins (QuickAdd, PodNotes, MetaEdit) each grew their own hand-written
`obsidian` stub and jsdom setup. They drifted, and the drift hid real bugs:

- **`debounce` that never debounced.** One copy returned the function unchanged
  and ran it synchronously, but the plugin's runtime called `.cancel()` on the
  result - a method that did not exist on the "immediate" version. The kit ships
  the timer-backed form with a working `.cancel()`, so a test can prove a pending
  call is actually dropped.
- **`normalizePath` that resolved `..`.** One copy collapsed `a/../b` to `b`.
  Real Obsidian does **not** resolve `.`/`..` segments, so that "helpful"
  resolution masked genuine path bugs. The kit matches the real behaviour
  (separator conversion, slash collapsing, edge trimming, NFC) and leaves `..`
  in place.

Consolidating into one tested package means those semantics are decided once,
verified once, and shared.

## Install

```bash
pnpm add -D obsidian-test-kit
```

Requires Node.js 22 or newer. The stub and setup entries have no runtime
dependencies. TypeScript users need `obsidian@1.16.0` or later for the API
declarations. Keep the alias in Vitest so TypeScript can resolve the actual
`obsidian` declarations. The pack step bundles YAML and Moment into the kit.
For Vitest 5, install `@testing-library/jest-dom@8` and `@testing-library/dom@10`
alongside Vitest.

## Quickstart

### 1. Alias `obsidian` to the stub

The recommended pattern is a small local re-export file you alias to `obsidian`.
It gives you one place to add repo-only additions later (see
[Extending](#extending)).

```ts
// tests/obsidian.ts
export * from "obsidian-test-kit/stub";
export { default } from "obsidian-test-kit/stub";
```

### 2. Point Vitest at it

**jsdom consumer** (component/DOM tests):

```ts
// vitest.config.ts
import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
	test: {
		environment: "jsdom",
		setupFiles: ["obsidian-test-kit/setup", "obsidian-test-kit/matchers"],
		alias: {
			obsidian: fileURLToPath(new URL("./tests/obsidian.ts", import.meta.url)),
		},
	},
});
```

**node consumer** (pure-logic tests, no DOM):

```ts
// vitest.config.ts
import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
	test: {
		environment: "node",
		// No setup/matchers: those need a DOM. The stub is import-safe without one.
		alias: {
			obsidian: fileURLToPath(new URL("./tests/obsidian.ts", import.meta.url)),
		},
	},
});
```

The stub entry never touches `document`/`window` at import time, so it loads
cleanly under `environment: "node"`. DOM-backed classes (`Modal`, components)
only build nodes when you actually construct them.

## Entry points

| Entry                             | Purpose                                                                 | Environment  |
| --------------------------------- | ----------------------------------------------------------------------- | ------------ |
| `obsidian-test-kit/stub`          | The `obsidian` module stand-in. Pure named exports, DOM-free at import. | node + jsdom |
| `obsidian-test-kit/setup`         | jsdom polyfills barrel (DOM helpers, moment, globals, WAAPI).           | jsdom        |
| `obsidian-test-kit/setup/dom`     | Element-prototype helpers only (`createEl`, `addClass`, ...).           | jsdom        |
| `obsidian-test-kit/setup/moment`  | Installs the moment factory on `window.moment`.                         | jsdom        |
| `obsidian-test-kit/setup/globals` | `activeWindow`/`activeDocument`, localStorage, IntersectionObserver.    | jsdom        |
| `obsidian-test-kit/setup/waapi`   | `Element.prototype.animate` stub for Svelte transitions.                | jsdom        |
| `obsidian-test-kit/matchers`      | Registers `@testing-library/jest-dom` matchers on `expect`.             | jsdom        |

The default import (`obsidian-test-kit`) resolves to the stub as well.

Every `setup/*` installer is guarded and idempotent: it skips a helper that
already exists and survives a double-import, so a test can install its own
override and win.

## Extending

**Local re-export** - add repo-specific exports alongside the kit's:

```ts
// tests/obsidian.ts
export * from "obsidian-test-kit/stub";
export { default } from "obsidian-test-kit/stub";

// Something only your plugin needs:
export class MyPluginSpecificThing {}
```

**Per-test override with `vi.mock`** - keep the real stub but swap one export:

```ts
import { vi } from "vitest";

vi.mock("obsidian", async () => {
	const actual = await vi.importActual<typeof import("obsidian")>("obsidian");
	return {
		...actual,
		requestUrl: vi.fn(async () => ({ status: 200, json: { ok: true } })),
	};
});
```

**Subclass** - the modals and components are real classes, so extend them:

```ts
import { FuzzySuggestModal } from "obsidian";

class FilePicker extends FuzzySuggestModal<string> {
	getItems() {
		return ["a.md", "b.md"];
	}
	getItemText(item: string) {
		return item;
	}
}
```

## Testing Obsidian 1.11 to 1.16 plugins

Call `plugin.load()` to run `onload()` and load child components. Commands
registered with `addCommand` run through `app.commands.executeCommandById("plugin-id:command-id")`.
The registry supports global callbacks and check callbacks. Call `plugin.unload()`
to release commands, child components, registered listeners and intervals.

A plugin's `settingTabs` contains
the tabs passed to `addSettingTab`. The app's `cliHandlers` maps each command ID
to its description, flags and handler. Call the handler directly with parsed
CLI data. It returns a string or a promise, and errors propagate to the caller.

```ts
import { App, Plugin } from "obsidian-test-kit";

const app = new App();
const plugin = new Plugin(app);
plugin.registerCliHandler("example:new", "Create a note", null, async () => {
	const note = await app.fileManager.createNewNote();
	return note.path;
});

const command = app.cliHandlers.get("example:new")!;
expect(await command.handler({})).toBe("Untitled.md");
plugin.unload();
expect(app.cliHandlers.has("example:new")).toBe(false);
```

In jsdom, call `plugin.settingTabs[0]!.show()` to render definitions or fall
back to the plugin's imperative `display()`. Initialize `plugin.settings` before
using the default control bindings. They save an in-memory snapshot through
`saveData`. Override the tab's value methods for custom storage. Secret controls
store only a key. Seed values with `app.secretStorage.setSecret("key", "value")`
and listen for `"changed"` on the store. A confirmation button closes its
modal after the handler resolves unless the result is truthy.

The vault, adapter and metadata cache share the same in-memory bytes. Seed
notes with `await app.vault.create("note.md", "Body")` or use `createBinary`.
Constructing a `TFile` only creates a path handle. Reads, edits, appends and
frontmatter changes reject missing files. Creating a duplicate also rejects.
New notes use the explicit parent, a known source folder or the root.
Seed external fixtures using `vault.adapter.writeBinary(file.getRealPath(), bytes)`
with a `TExternalFile` and an absolute path. No files are read from disk.

`app.fileManager.processFrontMatter` parses the note's YAML mapping, applies
a synchronous edit and rewrites the block, preserving the Markdown body.
A failed edit leaves the bytes unchanged. YAML formatting and comments can
change. Removing the last key removes the block. Read fresh snapshots with
`app.metadataCache.getFileCache(file)` or `getCache(path)`. A missing entry
returns `null`.

`loadPixi()` returns the
existing global PIXI object or installs an empty one for tests to populate.
Bases `groupOrder` is a configuration type. The kit does not run Bases queries.

## Fidelity notes

The kit aims for behaviour faithful enough to test plugin logic, not to
reimplement Obsidian. Because the real `obsidian` npm package is types-only (it
ships `obsidian.d.ts` with an empty `main` and no JS to import in Node), the pure
helpers are pinned against golden values documenting real-app behaviour rather
than compared to a live import.

- **Faithful** (matches real Obsidian; golden-value tested): `normalizePath`,
  `getFrontMatterInfo`, `getLinkpath`, `arrayBufferToBase64`, `setIcon`,
  `setTooltip`, `Notice`, `Modal` open/close lifecycle and `TFile` path parsing.
  `debounce` keeps the latest arguments and the original deadline unless
  `resetTimer` is true. Chain calls with `.cancel()` or flush with `.run()`.
  `requestUrl` supports `contentType` and promise properties `.json`, `.text`
  and `.arrayBuffer` backed by one fetch. Awaited responses expose lazy JSON.
  HTTP status codes of 400 or higher reject unless you pass `throw: false`.
- **Simplified**: `moment()` defaults to UTC and `YYYY-MM-DD` formatting.
  `MarkdownRenderer` renders `**bold**` only. Settings pages, groups, search fields and extra
  buttons support DOM interaction. The settings harness models control bindings,
  inline validation and opening pages. File and folder controls use text inputs
  without Obsidian's suggestion engine. The secret picker selects existing keys.
  Native styling, platform-specific navigation and OS keychains are outside the stub.
- **Documented divergence**: `prepareFuzzySearch` is a **substring** matcher, not
  a subsequence fuzzy matcher, and always scores 0. `FuzzySuggestModal` ranks
  exact > prefix > substring, which is a coarse stand-in for the real fuzzy
  ranking.

For anything in the "simplified" or "documented divergence" buckets, assert the
real semantics in a live end-to-end test against Obsidian, not against this stub.

## Contributing

Issues and PRs welcome. Please keep the two invariants intact: the stub entry
must stay import-safe without a DOM (no top-level `document`/`window` access, no
`vi.*` usage), and every `setup/*` installer must stay guarded and idempotent.
Add a test for any behaviour you change. Run `pnpm test` for the jsdom and node
projects or `pnpm run release:check` for the full CI sequence, including a
build and a separate consumer of the packed tarball. `pnpm run typecheck:obsidian`
checks shared exports against the installed API. The packed consumer repeats the
check against published declarations. Assignability checks signatures only.
Desktop-only fields may be absent and unsupported methods such as
`Workspace.openLinkText` throw until a test supplies an implementation.

## License

MIT (c) Christian B. B. Houmann
