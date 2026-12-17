import { expect, it, vi } from "vitest";
import { arrayBufferToBase64, requestUrl } from "obsidian";
import kit, { App, debounce } from "obsidian-test-kit/stub";

vi.mock("obsidian", async (importOriginal) => ({
	...(await importOriginal<typeof import("obsidian-test-kit/stub")>()),
	requestUrl: vi.fn(async () => ({ status: 201 })),
}));

it("overrides one plugin import while retaining the packed Node helpers", async () => {
	expect(typeof document).toBe("undefined");
	expect((await requestUrl("https://example.test")).status).toBe(201);
	expect(arrayBufferToBase64).toBe(kit.arrayBufferToBase64);
	expect(arrayBufferToBase64(Uint8Array.of(0, 255).buffer)).toBe("AP8=");
	const app = new App();
	const file = await app.vault.create("note.md", "Body");
	await app.fileManager.processFrontMatter(file, (fm) => {
		fm.count = 3;
	});
	expect(app.metadataCache.getFileCache(file)?.frontmatter.count).toBe(3);
	expect(await app.vault.read(file)).toBe("---\ncount: 3\n---\nBody");
	const result: number | undefined = debounce((n: number) => n + 1, 100)(1).run();
	expect(result).toBe(2);
});
