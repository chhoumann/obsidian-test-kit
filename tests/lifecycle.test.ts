import { afterEach, expect, it, vi } from "vitest";
import { Component, Plugin, requestUrl, moment } from "../src/stub.js";

afterEach(() => {
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

it("loads children before and after load and unloads each subtree once", () => {
	const parent = new Component();
	const child = parent.addChild(new Component());
	const nested = child.addChild(new Component());
	const load = vi.spyOn(nested, "onload");
	const unload = vi.spyOn(nested, "onunload");
	expect(load).not.toHaveBeenCalled();
	parent.load();
	parent.load();
	expect(load).toHaveBeenCalledOnce();
	const late = new Component();
	const lateLoad = vi.spyOn(late, "onload");
	const lateUnload = vi.spyOn(late, "onunload");
	parent.addChild(late);
	expect(lateLoad).toHaveBeenCalledOnce();
	parent.removeChild(child);
	expect(unload).toHaveBeenCalledOnce();
	parent.unload();
	parent.unload();
	expect(unload).toHaveBeenCalledOnce();
	expect(lateUnload).toHaveBeenCalledOnce();
});

it("detaches captured DOM listeners and clears intervals on parent unload", () => {
	vi.useFakeTimers();
	const plugin = new Plugin();
	plugin.load();
	const child = plugin.addChild(new Component());
	const button = document.createElement("button");
	const click = vi.fn(),
		tick = vi.fn();
	child.registerDomEvent(button, "click", click, { capture: true });
	child.registerInterval(window.setInterval(tick, 10));
	button.click();
	vi.advanceTimersByTime(10);
	expect(click).toHaveBeenCalledOnce();
	expect(tick).toHaveBeenCalledOnce();
	plugin.unload();
	button.click();
	vi.advanceTimersByTime(10);
	expect(click).toHaveBeenCalledOnce();
	expect(tick).toHaveBeenCalledOnce();
});

it("runs namespaced commands and removes them on unload", () => {
	const plugin = new Plugin(undefined, { id: "demo" });
	const { commands } = plugin.app;
	const callback = vi.fn();
	plugin.addCommand({ id: "run", name: "Run", callback });
	expect(commands.executeCommandById("demo:run")).toBe(true);
	expect(callback).toHaveBeenCalledOnce();
	plugin.addCommand({ id: "disabled", name: "Disabled", checkCallback: () => false });
	expect(commands.executeCommandById("demo:disabled")).toBe(false);
	plugin.unload();
	expect(commands.executeCommandById("demo:run")).toBe(false);
	expect(callback).toHaveBeenCalledOnce();
});

it("shares one fetch across requestUrl accessors and forwards contentType", async () => {
	const fetch = vi.fn(async (_url: string, _init?: RequestInit) => new Response('{"ok":true}'));
	vi.stubGlobal("fetch", fetch);
	const pending = requestUrl({
		url: "https://example.test",
		method: "POST",
		contentType: "application/json",
		body: "{}",
	});
	expect(await pending.json).toEqual({ ok: true });
	expect(await pending.text).toBe('{"ok":true}');
	expect(await pending.arrayBuffer).toBe((await pending).arrayBuffer);
	expect(fetch).toHaveBeenCalledOnce();
	expect(new Headers(fetch.mock.calls[0]?.[1]?.headers).get("Content-Type")).toBe(
		"application/json",
	);
});

it("rejects only the json accessor for a plain text response", async () => {
	vi.stubGlobal("fetch", async () => new Response("plain"));
	const pending = requestUrl("https://example.test");
	await expect(pending.json).rejects.toThrow(SyntaxError);
	expect(await pending.text).toBe("plain");
});

it("does not silently ignore unsupported moment units", () => {
	const date = moment("2024-01-31");
	expect(date.add(1, "month").format()).toBe("2024-02-29");
	// @ts-expect-error JavaScript callers can pass an invalid unit.
	expect(() => date.add(1, "fortnight")).toThrow(/fortnight/);
});

it("keeps explicit content-type headers and rejects response accessors on HTTP errors", async () => {
	const fetch = vi.fn(
		async (_url: string, _init?: RequestInit) => new Response("bad", { status: 400 }),
	);
	vi.stubGlobal("fetch", fetch);
	const pending = requestUrl({
		url: "https://example.test",
		contentType: "application/json",
		headers: { "content-type": "text/plain" },
	});
	await expect(pending).rejects.toMatchObject({ status: 400 });
	await expect(pending.text).rejects.toMatchObject({ status: 400 });
	expect(new Headers(fetch.mock.calls[0]?.[1]?.headers).get("Content-Type")).toBe("text/plain");
});
