import { expect, it, vi } from "vitest";
import {
	App,
	Component,
	Events,
	FileSystemAdapter,
	Menu,
	Plugin,
	SecretStorage,
	TExternalFile,
	TFile,
	Workspace,
	loadPixi,
} from "../src/stub.js";

it("dispatches a snapshot in order, binds context and distinguishes duplicate refs", () => {
	const bus = new Events();
	const log: string[] = [];
	const listener = function (this: { name: string }) {
		log.push(this.name);
	};
	const first = bus.on("x", listener, { name: "one" });
	bus.on("x", listener, { name: "two" });
	bus.offref(first);
	bus.on("x", () => {
		bus.off("x", listener);
		bus.on("x", () => log.push("late"));
	});
	bus.on("x", listener, { name: "three" });
	bus.trigger("x");
	bus.trigger("x");
	bus.tryTrigger(first, []);
	expect(log).toEqual(["two", "three", "late", "one"]);
});
it("defers listener exceptions without interrupting the next listener", () => {
	const bus = new Events(),
		received = vi.fn();
	const error = new Error("bad listener");
	const schedule = vi
		.spyOn(globalThis, "setTimeout")
		.mockImplementation(() => 0 as unknown as ReturnType<typeof setTimeout>);
	try {
		bus.on("x", () => {
			throw error;
		});
		bus.on("x", received);
		bus.trigger("x", 1, "ok");
		expect(received).toHaveBeenCalledExactlyOnceWith(1, "ok");
		expect(schedule.mock.calls[0]?.[0]).toThrow(error);
	} finally {
		schedule.mockRestore();
	}
});
it("delivers property-menu with the original menu and unsubscribes on unload", () => {
	const { workspace } = new App(),
		component = new Component(),
		menu = new Menu();
	const ref = workspace.on("property-menu", (target, properties, source) =>
		target.addItem((item) => item.setTitle(source + properties.join())),
	);
	component.registerEvent(ref);
	workspace.trigger("property-menu", menu, ["a", "b"], "source:");
	component.unload();
	workspace.trigger("property-menu", menu, ["c"], "second");
	expect(menu.items.map((item) => item.title)).toEqual(["source:a,b"]);
	expect(workspace).toBeInstanceOf(Workspace);
	expect(workspace).toBeInstanceOf(Events);
});
it("enforces desktop secret IDs and emits changed after writes without sending secrets", async () => {
	const store = new App().secretStorage;
	const changes = vi.fn(() => store.getSecret("key-1"));
	store.on("changed", changes);
	for (const id of ["", "UPPER", "a_b", "a".repeat(65)])
		expect(() => store.setSecret(id, "x")).toThrow(/invalid/);
	expect(store.getSecret("missing")).toBeNull();
	store.setSecret("key-1", "first");
	store.setSecret("key-1", "first");
	store.setSecret("key-1", "");
	expect(changes.mock.calls).toEqual([[], [], []]);
	expect(changes.mock.results.map((result) => result.value)).toEqual(["first", "first", ""]);
	store.setSecret("-".repeat(64), "ok");
	store.listSecrets().pop();
	expect(store.listSecrets()).toEqual(["key-1", "-".repeat(64)]);
	await store.delete("key-1");
	expect(store.getSecret("key-1")).toBeNull();
	expect(new App().secretStorage.listSecrets()).toEqual([]);
	expect(store).toBeInstanceOf(SecretStorage);
	expect(store).toBeInstanceOf(Events);
});
it("registers global CLI commands per app and releases them on unload", async () => {
	const app = new App(),
		a = new Plugin(app),
		b = new Plugin(app);
	const flags = {
		file: { description: "Note", value: "<path>", required: true },
		quiet: { description: "Quiet" },
	};
	a.registerCliHandler("a:open", "Open", flags, ({ file, quiet }) =>
		quiet === "true" ? "" : String(file),
	);
	expect(() => b.registerCliHandler("a:open", "duplicate", null, () => "")).toThrow("a:open");
	const entry = app.cliHandlers.get("a:open")!;
	expect(entry).toMatchObject({ description: "Open", flags });
	expect(entry.handler({ file: "note.md" })).toBe("note.md");
	expect(entry.handler({ quiet: "true" })).toBe("");
	a.unload();
	expect(app.cliHandlers.size).toBe(0);
	b.registerCliHandler("a:open", "fail", null, async () => {
		throw new Error("failed");
	});
	await expect(app.cliHandlers.get("a:open")!.handler({})).rejects.toThrow("failed");
});
it("shares binary writes between adapter and vault and preserves snapshots and times", async () => {
	const { vault } = new App();
	const file = await vault.createBinary("img/a.bin", Uint8Array.of(0, 255).buffer, { ctime: 4 });
	const before = await vault.readBinary(file);
	const chunk = Uint8Array.of(128);
	await vault.appendBinary(file, chunk.buffer, { mtime: 7 });
	chunk.fill(1);
	expect(file.stat).toEqual({ ctime: 4, mtime: 7, size: 3 });
	await vault.adapter.appendBinary(file.path, Uint8Array.of(3).buffer);
	expect([...new Uint8Array(before)]).toEqual([0, 255]);
	expect([...new Uint8Array(await vault.readBinary(file))]).toEqual([0, 255, 128, 3]);
	expect(file.stat.size).toBe(4);
	expect(vault.getFileByPath(file.path)).toBe(file);
	expect(vault.adapter).toBeInstanceOf(FileSystemAdapter);
});
it("supports external files without indexing them as vault notes", async () => {
	const file = new TExternalFile("external/a.md", "/tmp/a.md"),
		{ vault } = new App();
	expect(file).toBeInstanceOf(TFile);
	expect(file.getRealPath()).toBe("/tmp/a.md");
	await vault.adapter.writeBinary(file.getRealPath(), new ArrayBuffer(0));
	await vault.appendBinary(file, new TextEncoder().encode("note").buffer);
	expect(await vault.read(file)).toBe("note");
	expect(vault.getFiles()).toEqual([]);
});
it("chooses note location, disambiguates names and respects non-Markdown extensions", async () => {
	const { fileManager, vault } = new App();
	const created = vi.fn();
	vault.on("create", created);
	const first = await fileManager.createNewNote();
	expect(first.path).toBe("Untitled.md");
	expect(created).toHaveBeenCalledWith(first);
	expect((await fileManager.createNewNote()).path).toBe("Untitled 1.md");
	const nested = await fileManager.createNewNote({ name: "sub/note.md" });
	const board = await fileManager.createNewNote({
		name: "Board.canvas",
		parent: nested.parent!,
		sourcePath: "other/foo.md",
	});
	expect(board.path).toBe("sub/Board.canvas");
	expect(await vault.read(board)).toBe("");
	expect(vault.getMarkdownFiles()).toEqual([first, vault.getFileByPath("Untitled 1.md"), nested]);
	expect((await fileManager.createNewNote({ name: "child", sourcePath: nested.path })).path).toBe(
		"sub/child.md",
	);
});
it("loads one PIXI global and respects an existing implementation", async () => {
	const host = globalThis as typeof globalThis & { PIXI?: unknown };
	try {
		const first = await loadPixi();
		expect(first).toBeDefined();
		expect(host.PIXI).toBe(first);
		expect(await loadPixi()).toBe(first);
		host.PIXI = { test: true };
		expect(await loadPixi()).toBe(host.PIXI);
	} finally {
		delete host.PIXI;
	}
});

it("publishes fully linked files on creation and keeps adapter writes in the same index", async () => {
	const { vault } = new App();
	const parents: string[] = [];
	vault.on("create", (file) => {
		if (file instanceof TFile) parents.push(file.parent?.path ?? "missing");
	});
	await vault.create("dir/foo.md", "content");
	expect(parents).toEqual(["dir"]);
	await vault.adapter.writeBinary("dir/note.bin", Uint8Array.of(42).buffer);
	const file = vault.getFileByPath("dir/note.bin");
	expect(file?.stat.size).toBe(1);
	expect(parents).toEqual(["dir", "dir"]);
});

it("unregisters metadata and workspace listeners together on plugin unload", () => {
	const plugin = new Plugin();
	const callback = vi.fn();
	const { metadataCache, workspace } = plugin.app;
	plugin.registerEvent(metadataCache.on("changed", callback));
	plugin.registerEvent(workspace.on("file-open", callback));
	plugin.unload();
	metadataCache.trigger("changed", new TFile("a.md"));
	workspace.trigger("file-open", null);
	expect(callback).not.toHaveBeenCalled();
});
