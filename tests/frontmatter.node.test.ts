import { describe, expect, it, vi } from "vitest";
import { App, TFile } from "../src/stub.js";

describe("processFrontMatter", () => {
	it("invokes the callback once and commits changes by path within one app", async () => {
		const { fileManager, metadataCache } = new App();
		const file = new TFile("a/note.md");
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
		expect(metadataCache.getFileCache(new TFile("b/note.md"))).toBeUndefined();
		expect(new App().metadataCache.getCache(file.path)).toBeUndefined();
	});

	it("rejects a failed edit and rolls back even nested mutations", async () => {
		const { fileManager, metadataCache } = new App();
		const file = new TFile("a.md");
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
		const { fileManager, metadataCache } = new App();
		const file = new TFile("note.md");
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
