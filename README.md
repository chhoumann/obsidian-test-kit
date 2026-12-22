<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/hero-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/readme/hero-light.svg">
    <img src="docs/readme/hero-light.svg" width="460" alt="obsidian-test-kit">
  </picture>
</h1>

obsidian-test-kit lets you unit test an [Obsidian](https://obsidian.md) plugin in [Vitest](https://vitest.dev) without opening Obsidian. The `obsidian` npm package contains type declarations and no JavaScript, so a test that loads your plugin fails at `import { Plugin } from "obsidian"`. This kit gives Vitest a tested stand-in to load there, with an in-memory vault behind it, and adds the DOM helpers Obsidian provides at runtime to jsdom.

[Install](#install) · [Quickstart](#quickstart) · [Start with an AI coding agent](#start-with-an-ai-coding-agent) · [API](#api-overview) · [Full docs](https://tools.obsidian.guide/obsidian-test-kit/)

## Install

Run one of these in your plugin's folder.

**npm**

```shell
npm install -D obsidian-test-kit vitest jsdom obsidian@latest
```

**pnpm**

```shell
pnpm add -D obsidian-test-kit vitest jsdom obsidian@latest
```

**bun**

```shell
bun add -d obsidian-test-kit vitest jsdom obsidian@latest
```

You need Node.js 22 or later. The kit's types build on the `obsidian` declarations, version 1.16.0 or later. It has no runtime dependencies of its own.

## Quickstart

### 1. Point `obsidian` at the kit

Re-export the kit from a file in your repo. If your plugin ever needs an export the kit lacks, you add it here.

```ts
// tests/obsidian.ts
export * from "obsidian-test-kit/stub";
export { default } from "obsidian-test-kit/stub";
```

Then alias `obsidian` to that file in Vitest. Leave `tsconfig.json` and your bundler alone, so TypeScript keeps checking against Obsidian's own declarations.

```ts
// vitest.config.ts
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
	test: {
		environment: "jsdom",
		setupFiles: ["obsidian-test-kit/setup"],
		alias: {
			obsidian: fileURLToPath(new URL("./tests/obsidian.ts", import.meta.url)),
		},
	},
});
```

If your tests never touch the DOM, use `environment: "node"` and drop `setupFiles`. The stub reads neither `document` nor `window` when it is imported.

### 2. Test your plugin

Here is a small plugin with one command.

```ts
// src/main.ts
import { Notice, Plugin } from "obsidian";

export default class InboxPlugin extends Plugin {
	onload() {
		this.addCommand({
			id: "capture",
			name: "Capture task",
			callback: () => this.capture(),
		});
	}

	async capture() {
		const inbox = this.app.vault.getFileByPath("Inbox.md");
		if (!inbox) {
			new Notice("Inbox.md not found");
			return;
		}
		await this.app.vault.append(inbox, "- [ ] New task\n");
		new Notice("Task captured");
	}
}
```

The test loads the plugin, runs the command by its ID and reads the note back.

```ts
// tests/main.test.ts
import { App, Notice } from "obsidian-test-kit";
import { afterEach, expect, test, vi } from "vitest";
import InboxPlugin from "../src/main";

const manifest = {
	id: "inbox",
	name: "Inbox",
	author: "You",
	version: "1.0.0",
	minAppVersion: "1.0.0",
	description: "Capture tasks to a note.",
};

afterEach(() => Notice.reset());

test("the capture command adds a task to the inbox", async () => {
	const app = new App();
	const inbox = await app.vault.create("Inbox.md", "# Inbox\n");
	const plugin = new InboxPlugin(app, manifest);
	plugin.load();

	app.commands.executeCommandById("inbox:capture");

	await vi.waitFor(() => expect(Notice.messages).toEqual(["Task captured"]));
	expect(await app.vault.read(inbox)).toBe("# Inbox\n- [ ] New task\n");
	plugin.unload();
});
```

Import `App` and `Notice` from `obsidian-test-kit` in tests. They are the same classes your plugin gets from `obsidian`, with types for test helpers such as `app.commands` and `Notice.messages`.

### 3. Run it

```shell
npx vitest run
```

With pnpm, use `pnpm exec vitest run`. With Bun, use `bunx vitest run`, because `bun test` starts Bun's own test runner and ignores the alias.

## How it works

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/architecture-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/readme/architecture-light.svg">
    <img src="docs/readme/architecture-light.svg" width="560" alt="Your plugin imports from obsidian. A Vitest alias sends that import to obsidian-test-kit, which provides Vault, MetadataCache, Workspace, Component, Modal and Setting in memory. Your tests run in milliseconds and Obsidian never opens.">
  </picture>
</p>

Your plugin source stays the same. Under Vitest, its `obsidian` import resolves to the kit. `new App()` creates a fresh vault, workspace and metadata cache that share one in-memory store, so frontmatter you write through `app.fileManager` shows up in `app.metadataCache` right away. Nothing is read from or written to disk.

## Start with an AI coding agent

Paste this into Claude Code, Codex or Cursor from the root of your plugin's repo.

```text
Set up fast unit tests for this Obsidian plugin with obsidian-test-kit.
Read https://tools.obsidian.guide/obsidian-test-kit.md first.

Setup
1. Use the package manager this repo already uses. Install obsidian-test-kit,
   vitest, jsdom and obsidian@latest as dev dependencies.
2. Create tests/obsidian.ts that re-exports everything from
   "obsidian-test-kit/stub", including the default export.
3. In the Vitest config, set environment to "jsdom", add
   "obsidian-test-kit/setup" to setupFiles, and alias "obsidian" to
   tests/obsidian.ts. Extend an existing config instead of replacing it.
   Do not add the alias to tsconfig.json or the production bundler.
4. Add a "test" script that runs "vitest run".

Tests
5. Read the plugin source and pick the three behaviors that would hurt users
   most if they broke. Tell me which ones and why.
6. Write one test file per behavior. Create a new App() from
   "obsidian-test-kit" in each test, seed notes with app.vault.create(), call
   plugin.load(), and run commands with
   app.commands.executeCommandById("<plugin-id>:<command-id>").
7. Assert on results: note contents, frontmatter, saved settings, rendered DOM
   and Notice.messages. Do not assert that a mock was called when you can
   check the result itself.
8. After each test, call plugin.unload() and Notice.reset().

Limits
- If a call throws "... is unavailable in obsidian-test-kit", assign a small
  fake to that method in the test. If an export is missing, add it to
  tests/obsidian.ts. Do not change plugin code to suit the kit.
- Do not test fuzzy match ranking or full Markdown rendering here. The kit
  simplifies both.

Before you finish, break the code behind each test, confirm that the test
fails, and restore the code. Then run the full test suite and the type
checker, and show me the output of both.
```

## More examples

### Edit frontmatter

```ts
// tests/frontmatter.test.ts
import { App } from "obsidian-test-kit";
import { expect, test } from "vitest";

test("marks a note as done and keeps its body", async () => {
	const app = new App();
	const note = await app.vault.create("Note.md", "---\ntags: [daily]\n---\nBody");

	await app.fileManager.processFrontMatter(note, (frontmatter) => {
		frontmatter.status = "done";
	});

	expect(app.metadataCache.getFileCache(note)?.frontmatter).toEqual({
		tags: ["daily"],
		status: "done",
	});
	expect(await app.vault.read(note)).toMatch(/\nBody$/);
});
```

### Test a settings tab

`Setting` and its controls build DOM nodes in jsdom, so you can type into an input and check what the plugin saved.

```ts
// tests/settings.test.ts
import { App, Plugin, PluginSettingTab, Setting } from "obsidian-test-kit";
import { expect, test } from "vitest";

class FolderTab extends PluginSettingTab {
	override display() {
		new Setting(this.containerEl)
			.setName("Folder")
			.addText((text) => text.onChange((folder) => this.plugin?.saveData({ folder })));
	}
}

test("saves the folder as you type", async () => {
	const plugin = new Plugin(new App());
	const tab = new FolderTab(plugin.app, plugin);
	tab.display();

	const input = tab.containerEl.querySelector("input")!;
	input.value = "Projects";
	input.dispatchEvent(new Event("input"));

	expect(await plugin.loadData()).toEqual({ folder: "Projects" });
});
```

The [full docs](https://tools.obsidian.guide/obsidian-test-kit/) also cover declarative settings, secrets and CLI handlers.

### Replace one export

Use `vi.mock` to swap a single export, such as `requestUrl`, and keep the rest of the kit.

```ts
// tests/request.test.ts
import { requestUrl } from "obsidian";
import { expect, test, vi } from "vitest";

vi.mock("obsidian", async (importOriginal) => ({
	...(await importOriginal<typeof import("obsidian")>()),
	requestUrl: vi.fn(async () => ({ status: 200, json: { ok: true } })),
}));

test("uses the canned response", async () => {
	const response = await requestUrl("https://example.com/api");
	expect(response.json).toEqual({ ok: true });
});
```

## API overview

### Entry points

| Import                            | What it does                                                                                     | Environment   |
| --------------------------------- | ------------------------------------------------------------------------------------------------ | ------------- |
| `obsidian-test-kit`               | The `obsidian` stand-in. `obsidian-test-kit/stub` is the same module.                            | node or jsdom |
| `obsidian-test-kit/setup`         | Installs every polyfill in the four rows below.                                                  | jsdom         |
| `obsidian-test-kit/setup/dom`     | Element helpers such as `createEl`, `createDiv`, `empty`, `addClass` and `setText`.              | jsdom         |
| `obsidian-test-kit/setup/moment`  | `window.moment`.                                                                                 | jsdom         |
| `obsidian-test-kit/setup/globals` | `activeWindow`, `activeDocument`, `localStorage`, `IntersectionObserver` and `scrollIntoView`.   | jsdom         |
| `obsidian-test-kit/setup/waapi`   | `Element.prototype.animate`, which Svelte transitions call.                                      | jsdom         |
| `obsidian-test-kit/matchers`      | Registers [jest-dom](https://github.com/testing-library/jest-dom) matchers on Vitest's `expect`. | jsdom         |

Setup skips any helper that already exists, so you can install your own version first. To use the matchers, install `@testing-library/jest-dom` and `@testing-library/dom`, then add `obsidian-test-kit/matchers` to `setupFiles`.

### Exports

| Area              | Exports                                                                                                                                                                                                                    |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App and lifecycle | `App`, `Plugin`, `Component`, `Events`, `Workspace`, `WorkspaceLeaf`, `SecretStorage`, `Platform`                                                                                                                          |
| Vault and files   | `Vault`, `FileManager`, `FileSystemAdapter`, `TAbstractFile`, `TFile`, `TFolder`, `TExternalFile`                                                                                                                          |
| Views             | `View`, `ItemView`, `FileView`, `MarkdownView`, `MarkdownRenderer`                                                                                                                                                         |
| Modals and menus  | `Modal`, `ConfirmationModal`, `ConfirmationButton`, `SuggestModal`, `FuzzySuggestModal`, `AbstractInputSuggest`, `Notice`, `Menu`, `MenuItem`, `Scope`                                                                     |
| Settings          | `SettingTab`, `PluginSettingTab`, `Setting`, `SettingGroup`, `SettingPage`                                                                                                                                                 |
| Setting controls  | `BaseComponent`, `ButtonComponent`, `ExtraButtonComponent`, `ToggleComponent`, `DropdownComponent`, `SliderComponent`, `TextComponent`, `TextAreaComponent`, `SearchComponent`, `SecretComponent`, `DisplayValueComponent` |
| Functions         | `normalizePath`, `getLinkpath`, `getFrontMatterInfo`, `parseYaml`, `requestUrl`, `debounce`, `moment`, `prepareFuzzySearch`, `htmlToMarkdown`, `arrayBufferToBase64`, `setIcon`, `setTooltip`, `loadPixi`                  |

The metadata cache has no export of its own. Use `app.metadataCache`.

Obsidian's type declarations leave these out, so import their classes from `obsidian-test-kit` when you use them:

- `app.commands.executeCommandById(id)` runs a `callback` or `checkCallback` command. It returns `false` for an unknown ID and does not run `editorCallback` commands.
- `app.cliHandlers` holds the handlers passed to `registerCliHandler`.
- `plugin.settingTabs` lists the tabs passed to `addSettingTab`. Call `show()` on one to render it.
- `Notice.messages` and `Notice.instances` record every notice until you call `Notice.reset()`.
- `Menu.lastShown` is the menu currently shown, and `menu.items` lists its entries.

## How close it is to Obsidian

Tests pin `normalizePath`, `getFrontMatterInfo`, `getLinkpath`, `arrayBufferToBase64`, `debounce`, `setIcon`, `Notice`, `TFile` path parsing and the `Modal` open and close lifecycle to expected values. For example, `normalizePath` leaves `..` segments in place, as Obsidian does.

Other parts are simpler than the app:

- `app.metadataCache` reads frontmatter. It does not index links, headings or tags in the body.
- `app.workspace` emits events, but opens no files. `getActiveFile()` and `getActiveViewOfType()` return `null` until you replace them.
- `moment()` uses UTC and formats as `YYYY-MM-DD` by default.
- `MarkdownRenderer` renders `**bold**` and leaves everything else as text.
- `prepareFuzzySearch` matches substrings and always scores 0. `FuzzySuggestModal` ranks exact matches first, then prefixes, then substrings.

Some methods, including `Vault.delete`, `Vault.rename`, `FileManager.trashFile`, `Plugin.registerView` and `Workspace.openLinkText`, throw `<name> is unavailable in obsidian-test-kit`. Assign your own version when a test needs one:

```ts
app.fileManager.trashFile = vi.fn(async () => {});
```

When a test depends on behavior the kit simplifies, run it against the app itself. [obsidian-e2e](https://tools.obsidian.guide/obsidian-e2e/) is built for that.

## Contributing

Bug reports and pull requests are welcome. Add a test for any behavior you change, and keep two rules intact:

- The stub must load without a DOM. Do not touch `document` or `window` at the top level, and do not use `vi.*` in it.
- Every `setup/*` installer must skip helpers that already exist and be safe to run twice.

Run `pnpm test` while you work and `pnpm run release:check` before you open a pull request. The second command matches CI: it checks formatting, lint and types, compares shared exports with Obsidian's declarations, and tests the packed tarball from a separate project.

## License

[MIT](LICENSE) © Christian B. B. Houmann. See [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt) for bundled code.

obsidian-test-kit is an independent project, not affiliated with or endorsed by Obsidian.
