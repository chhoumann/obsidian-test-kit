import { afterEach, describe, expect, it, vi } from "vitest";
import {
	App,
	debounce,
	FuzzySuggestModal,
	Modal,
	Notice,
	requestUrl,
	setIcon,
} from "../src/stub.js";

describe("debounce", () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	it.each([undefined, false, true])(
		"respects the deadline with resetTimer=%s and uses the latest args",
		(reset) => {
			vi.useFakeTimers();
			const fn = vi.fn();
			const pending = debounce(fn, 100, reset);
			pending("a");
			vi.advanceTimersByTime(60);
			expect(fn).not.toHaveBeenCalled();
			pending("b");
			vi.advanceTimersByTime(reset ? 99 : 39);
			expect(fn).not.toHaveBeenCalled();
			vi.advanceTimersByTime(1);
			expect(fn).toHaveBeenCalledExactlyOnceWith("b");
			expect(pending.run()).toBeUndefined();
		},
	);

	it("chains calls, cancels and flushes once with the callback result", () => {
		vi.useFakeTimers();
		const fn = vi.fn((value: number) => value * 2);
		const pending = debounce(fn, 100);
		expect(pending(1)).toBe(pending);
		expect(pending.cancel()).toBe(pending);
		expect(pending.run()).toBeUndefined();
		expect(pending(2)(3).run()).toBe(6);
		expect(pending.run()).toBeUndefined();
		vi.runAllTimers();
		expect(fn).toHaveBeenCalledExactlyOnceWith(3);
	});

	it("collapses rapid calls into one", () => {
		vi.useFakeTimers();
		const fn = vi.fn();
		const debounced = debounce(fn, 100);

		debounced("a");
		debounced("b");
		debounced("c");
		vi.runAllTimers();

		expect(fn).toHaveBeenCalledTimes(1);
		expect(fn).toHaveBeenLastCalledWith("c");
	});

	it("cancel() drops a pending call", () => {
		vi.useFakeTimers();
		const fn = vi.fn();
		const debounced = debounce(fn, 100);

		debounced();
		debounced.cancel();
		vi.runAllTimers();

		expect(fn).not.toHaveBeenCalled();
	});
});

describe("Notice", () => {
	afterEach(() => {
		Notice.reset();
	});

	it("records instances and flattened messages", () => {
		new Notice("first");
		new Notice("second");

		expect(Notice.instances).toHaveLength(2);
		expect(Notice.messages).toEqual(["first", "second"]);
	});

	it("setMessage updates the current message and the messageEl", () => {
		const notice = new Notice("before");
		notice.setMessage("after");

		expect(notice.message).toBe("after");
		expect(notice.messageEl?.textContent).toBe("after");
		expect(Notice.messages).toEqual(["after"]);
	});

	it("hide() is callable and reset() clears state", () => {
		const notice = new Notice("x");
		expect(() => notice.hide()).not.toThrow();
		Notice.reset();
		expect(Notice.instances).toHaveLength(0);
		expect(Notice.messages).toEqual([]);
	});
});

describe("Modal lifecycle", () => {
	it("attaches on open and detaches on close, firing hooks", () => {
		const events: string[] = [];
		class MyModal extends Modal {
			override onOpen(): void {
				events.push("open");
			}
			override onClose(): void {
				events.push("close");
			}
		}

		const modal = new MyModal(new App());
		expect(document.body.contains(modal.containerEl)).toBe(false);

		modal.open();
		expect(document.body.contains(modal.containerEl)).toBe(true);
		expect(events).toEqual(["open"]);

		modal.close();
		expect(document.body.contains(modal.containerEl)).toBe(false);
		expect(events).toEqual(["open", "close"]);
	});
});

describe("setIcon", () => {
	it("swaps the svg rather than duplicating it, preserving siblings", () => {
		const parent = document.createElement("div");
		const label = document.createElement("span");
		label.textContent = "Label";
		parent.appendChild(label);

		setIcon(parent, "star");
		setIcon(parent, "check");

		const svgs = parent.querySelectorAll("svg");
		expect(svgs).toHaveLength(1);
		expect(svgs[0]?.getAttribute("data-icon")).toBe("check");
		expect(parent.contains(label)).toBe(true);
	});
});

describe("FuzzySuggestModal ordering", () => {
	it("ranks exact over prefix over substring", () => {
		class Picker extends FuzzySuggestModal<string> {
			override getItems(): string[] {
				return ["a cat", "cat", "category", "scatter"];
			}
			override getItemText(item: string): string {
				return item;
			}
		}

		const picker = new Picker(new App());
		const ordered = picker.getSuggestions("cat").map((s) => s.item);

		// exact ("cat") > prefix ("category") > substring ("a cat", "scatter")
		expect(ordered[0]).toBe("cat");
		expect(ordered[1]).toBe("category");
		expect(ordered.slice(2).sort()).toEqual(["a cat", "scatter"]);
		expect(picker.chooser.values[0]?.item).toBe("cat");
	});

	it("keeps every item for an empty query", () => {
		class Picker extends FuzzySuggestModal<string> {
			override getItems(): string[] {
				return ["one", "two"];
			}
			override getItemText(item: string): string {
				return item;
			}
		}
		expect(new Picker(new App()).getSuggestions("")).toHaveLength(2);
	});
});

describe("requestUrl", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it("returns a faithful shape with json as a lazily-evaluated property", async () => {
		const payload = { hello: "world" };
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => new Response(JSON.stringify(payload), { status: 200 })),
		);

		const response = await requestUrl("https://example.test/data.json");

		expect(response.status).toBe(200);
		expect(response.text).toBe(JSON.stringify(payload));
		// json is a property (getter), not a method call.
		expect(response.json).toEqual(payload);
		expect(typeof (response as unknown as { json: unknown }).json).not.toBe("function");
		expect(response.arrayBuffer).toBeInstanceOf(ArrayBuffer);
	});

	it.each([404, 500])("rejects HTTP %i by default with the status and headers", async (status) => {
		vi.stubGlobal(
			"fetch",
			async () => new Response("missing", { status, headers: { "X-Reason": "test" } }),
		);
		await expect(requestUrl("https://example.test/")).rejects.toMatchObject({
			message: `Request failed, status ${status}`,
			status,
			headers: { "x-reason": "test" },
		});
	});

	it("rejects at 400 unless throw is false and forwards the request body", async () => {
		const fetch = vi.fn(async () => new Response("bad", { status: 400 }));
		vi.stubGlobal("fetch", fetch);
		const param = { url: "https://example.test", method: "POST", body: "data" };
		await expect(requestUrl({ ...param, throw: true })).rejects.toMatchObject({ status: 400 });
		const res = await requestUrl({ ...param, throw: false });
		expect(fetch).toHaveBeenLastCalledWith(param.url, { method: "POST", body: "data" });
		expect(res.text).toBe("bad");
		expect(res.status).toBe(400);
		expect(() => res.json).toThrow(SyntaxError);
	});

	it("resolves statuses below 400 even when Response.ok is false", async () => {
		vi.stubGlobal("fetch", async () => new Response(null, { status: 304 }));
		await expect(requestUrl("https://example.test/")).resolves.toHaveProperty("status", 304);
	});
});
