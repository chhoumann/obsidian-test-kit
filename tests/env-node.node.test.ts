import { describe, expect, it } from "vitest";

// This file runs under `environment: "node"` - there is NO document/window. It
// proves the stub entry is import-safe without a DOM and that DOM-free code
// paths (pure helpers, DOM-guarded constructors) work in bare Node, which is
// exactly how a metaedit-style consumer runs its suite.
describe("stub import-safety in node environment", () => {
	it("has no DOM available in this environment", () => {
		expect(typeof document).toBe("undefined");
		expect(typeof window).toBe("undefined");
	});

	it("imports the stub and constructs TFile from a path", async () => {
		const { TFile } = await import("../src/stub.js");
		const file = new TFile("a/b.md");
		expect(file.path).toBe("a/b.md");
		expect(file.name).toBe("b.md");
		expect(file.basename).toBe("b");
		expect(file.extension).toBe("md");
	});

	it("defaults TFile fields to empty strings when constructed without a path", async () => {
		const { TFile } = await import("../src/stub.js");
		const file = new TFile();
		expect(file.path).toBe("");
		expect(file.name).toBe("");
		expect(file.basename).toBe("");
		expect(file.extension).toBe("");
	});

	it("constructs a DOM-guarded class (Notice) without a document", async () => {
		const { Notice } = await import("../src/stub.js");
		Notice.reset();
		const notice = new Notice("hello");
		expect(notice.message).toBe("hello");
		expect(notice.messageEl).toBeUndefined();
		expect(Notice.messages).toEqual(["hello"]);
	});

	it("runs pure helpers in node", async () => {
		const { normalizePath, parseYaml } = await import("../src/stub.js");
		expect(normalizePath("a\\\\b//c")).toBe("a/b/c");
		expect(parseYaml("title: Hello")).toEqual({ title: "Hello" });
	});
});

it("base64 encodes arbitrary bytes including zeroes, high bytes and partial triples", async () => {
	const { arrayBufferToBase64 } = await import("../src/stub.js");
	expect(arrayBufferToBase64(new ArrayBuffer(0))).toBe("");
	expect(arrayBufferToBase64(Uint8Array.of(255).buffer)).toBe("/w==");
	expect(arrayBufferToBase64(Uint8Array.of(0, 128, 255, 1, 2).buffer)).toBe("AID/AQI=");
	const bytes = new Uint8Array(1024 * 1024).fill(255);
	expect(arrayBufferToBase64(bytes.buffer)).toBe(Buffer.from(bytes).toString("base64"));
});
