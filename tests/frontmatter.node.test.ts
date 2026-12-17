import { describe, expect, it, vi } from "vitest";
import { App, TFile } from "../src/stub.js";

describe("processFrontMatter", () => {
	it("invokes the callback once and commits changes by path within one app", async () => {
		const { vault, fileManager, metadataCache } = new App();
		const file = await vault.create("a/note.md", "");
		const write = vi.fn((fm: Record<string, unknown>) => {
			fm.title = "First";
			fm.draft = true;
		});
		await fileManager.processFrontMatter(file, write);
		expect(write).toHaveBeenCalledOnce();
		expect(metadataCache.getFileCache(file)?.frontmatter).toEqual({ title: "First", draft: true });
		await fileManager.processFrontMatter(new TFile(file.path), (fm) => {
			delete fm.draft;
			fm.published = true;
		});
		expect(metadataCache.getCache(file.path)?.frontmatter).toEqual({
			title: "First",
			published: true,
		});
		expect(metadataCache.getFileCache(new TFile("b/note.md"))).toBeNull();
		expect(new App().metadataCache.getCache(file.path)).toBeNull();
	});

	it("rejects a failed edit and rolls back even nested mutations", async () => {
		const { vault, fileManager, metadataCache } = new App();
		const file = await vault.create("a.md", "");
		await fileManager.processFrontMatter(file, (fm) => {
			fm.tags = ["before"];
		});
		const failure = new Error("abort");
		await expect(
			fileManager.processFrontMatter(file, (fm) => {
				(fm.tags as string[]).push("lost");
				throw failure;
			}),
		).rejects.toBe(failure);
		expect(metadataCache.getFileCache(file)?.frontmatter).toEqual({ tags: ["before"] });
	});

	it("keeps retained callback values and cache snapshots isolated from writes", async () => {
		const { vault, fileManager, metadataCache } = new App();
		const file = await vault.create("note.md", "");
		const tags = ["one"];
		await fileManager.processFrontMatter(file, (fm) => {
			fm.tags = tags;
		});
		tags.push("two");
		const snapshot = metadataCache.getCache(file.path);
		expect(snapshot?.frontmatter.tags).toEqual(["one"]);
		snapshot!.frontmatter.tags = [];
		await fileManager.processFrontMatter(file, (fm) => {
			fm.count = 1;
		});
		expect(metadataCache.getCache(file.path)?.frontmatter).toEqual({ tags: ["one"], count: 1 });
	});
});

it.each(["read", "readBinary", "modify", "append", "process"] as const)(
	"rejects %s on a missing file without creating it",
	async (method) => {
		const { vault } = new App();
		const file = new TFile("ghost.md");
		const result =
			method === "process"
				? vault.process(file, () => "oops")
				: method === "read" || method === "readBinary"
					? vault[method](file)
					: vault[method](file, "oops");
		await expect(result).rejects.toThrow(/ghost.md/);
		expect(vault.getFiles()).toEqual([]);
	},
);

it("reads and edits nested YAML in vault bytes, preserving CRLF and the body", async () => {
	const { vault, fileManager, metadataCache } = new App();
	const body = "\r\nBody 📝\r\n---\r\n";
	const file = await vault.create(
		"note.md",
		"---\r\ninfo:\r\n  tags: [one, 'a,b']\r\n---\r\n" + body,
	);
	expect(metadataCache.getFileCache(file)?.frontmatter).toEqual({ info: { tags: ["one", "a,b"] } });
	await fileManager.processFrontMatter(
		file,
		(fm) => {
			fm.title = "true";
		},
		{ mtime: 42 },
	);
	const bytes = await vault.read(file);
	expect(bytes).toContain('title: "true"\r\n---\r\n' + body);
	expect(file.stat.mtime).toBe(42);
	await vault.modify(file, "---\ntitle: replacement\n---\n");
	expect(metadataCache.getFileCache(file)?.frontmatter).toEqual({ title: "replacement" });
	await vault.modify(file, "no metadata");
	expect(metadataCache.getFileCache(file)).toBeNull();
});

it("normalizes adapter paths and rejects duplicate creation", async () => {
	const { vault, metadataCache } = new App();
	await vault.adapter.writeBinary(
		"a\\b//c.md",
		new TextEncoder().encode("---\nx: 1\n---\n").buffer,
	);
	const file = vault.getFileByPath("a/b/c.md");
	expect(file?.path).toBe("a/b/c.md");
	expect(metadataCache.getCache("a/b/c.md")?.frontmatter).toEqual({ x: 1 });
	await expect(vault.create("a//b/c.md", "")).rejects.toThrow(/exists/);
	await expect(vault.createBinary("a/b/c.md", new ArrayBuffer(0))).rejects.toThrow(/exists/);
});

it("rejects malformed YAML without replacing the note", async () => {
	const { vault, fileManager } = new App();
	const content = "---\ntags: [\n---\nbody";
	const file = await vault.create("bad.md", content);
	const edit = vi.fn();
	await expect(fileManager.processFrontMatter(file, edit)).rejects.toThrow();
	expect(edit).not.toHaveBeenCalled();
	expect(await vault.read(file)).toBe(content);
});

it("rejects frontmatter edits on missing files before calling the mutator", async () => {
	const app = new App();
	const edit = vi.fn();
	await expect(app.fileManager.processFrontMatter(new TFile("ghost.md"), edit)).rejects.toThrow(
		/ghost.md/,
	);
	expect(edit).not.toHaveBeenCalled();
	expect(app.metadataCache.getCache("ghost.md")).toBeNull();
});

it("removes the fences when deleting the final property", async () => {
	const { vault, fileManager, metadataCache } = new App();
	const file = await vault.create("note.md", "---\ntitle: Test\n---\n\nBody");
	await fileManager.processFrontMatter(file, (fm) => {
		delete fm.title;
	});
	expect(await vault.read(file)).toBe("\nBody");
	expect(metadataCache.getFileCache(file)).toBeNull();
});
