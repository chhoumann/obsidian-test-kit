import { expect, expectTypeOf, it } from "vitest";
import {
	Events,
	Menu,
	SecretStorage,
	TExternalFile,
	Workspace,
	loadPixi,
	type BasesConfigFileView,
	type Plugin,
} from "obsidian";
import kit from "obsidian-test-kit";

function register(plugin: Plugin) {
	const { workspace, vault, fileManager, secretStorage } = plugin.app;
	plugin.registerEvent(
		workspace.on("property-menu", (menu, keys, source) => {
			menu.addItem((item) => item.setTitle(source + " " + keys.join(",")));
		}),
	);
	plugin.registerCliHandler(
		"demo:note",
		"Create note",
		{ name: { description: "Title", required: true, value: "<name>" } },
		async ({ name }) => {
			const file = await fileManager.createNewNote({ name });
			await vault.appendBinary(file, Uint8Array.of(0, 255).buffer);
			await vault.adapter.appendBinary(file.path, Uint8Array.of(7).buffer);
			return file.path;
		},
	);
	secretStorage.setSecret("demo", "value");
}

it("runs a plugin against packed Node services and the 1.16 CLI and menu contracts", async () => {
	const plugin = new kit.Plugin();
	const { app } = plugin;
	const writes: string[] = [];
	expect(app.secretStorage).toBeInstanceOf(SecretStorage);
	expect(app.secretStorage).toBeInstanceOf(Events);
	app.secretStorage.on("changed", () => writes.push(...app.secretStorage.listSecrets()));
	register(plugin as unknown as Plugin);
	expect(writes).toEqual(["demo"]);
	const command = app.cliHandlers.get("demo:note")!;
	const path = await command.handler({ name: "Inbox/Sample" });
	expect(path).toBe("Inbox/Sample.md");
	const bytes = await app.vault.readBinary(app.vault.getFileByPath(path)!);
	expect([...new Uint8Array(bytes)]).toEqual([0, 255, 7]);
	const external = new kit.TExternalFile("outside.md", "/tmp/outside.md");
	expect(external).toBeInstanceOf(TExternalFile);
	expect(external.getRealPath()).toBe("/tmp/outside.md");
	expect(app.workspace).toBeInstanceOf(Workspace);
	const menu = new kit.Menu();
	expect(menu).toBeInstanceOf(Menu);
	app.workspace.trigger("property-menu", menu, ["status"], "file");
	expect(menu.items[0]?.title).toBe("file status");
	expect(await loadPixi()).toBe(await kit.loadPixi());
	plugin.unload();
	expect(app.cliHandlers.size).toBe(0);
});

it("matches Obsidian 1.16 types for ordered groups, CLI, secrets and binary writes", () => {
	type StubView = import("obsidian-test-kit").BasesConfigFileView;
	expectTypeOf<StubView["groupOrder"]>().toEqualTypeOf<BasesConfigFileView["groupOrder"]>();
	expectTypeOf<import("obsidian-test-kit").CliHandler>().toEqualTypeOf<
		import("obsidian").CliHandler
	>();
	expectTypeOf<import("obsidian-test-kit").SettingSecretControl<"key">>().toEqualTypeOf<
		import("obsidian").SettingSecretControl<"key">
	>();
	expectTypeOf<import("obsidian-test-kit").DataAdapter["appendBinary"]>().toEqualTypeOf<
		import("obsidian").DataAdapter["appendBinary"]
	>();
	expectTypeOf<import("obsidian-test-kit").NewNoteOptions["name"]>().toEqualTypeOf<
		import("obsidian").NewNoteOptions["name"]
	>();
});
