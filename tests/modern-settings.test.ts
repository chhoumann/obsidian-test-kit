import { expect, it, vi } from "vitest";
import {
	App,
	BaseComponent,
	ButtonComponent,
	ConfirmationButton,
	ConfirmationModal,
	DisplayValueComponent,
	Plugin,
	PluginSettingTab,
	SecretComponent,
	Setting,
	SettingPage,
	SliderComponent,
	type SettingDefinitionItem,
} from "../src/stub.js";

it("keeps destructive, primary and dismissal styles independent", () => {
	const b = new ButtonComponent(document.createElement("div"));
	b.setDestructive().setCta().removeDestructive();
	expect(b.buttonEl.className).toBe("mod-cta");
	b.removeCta().setWarning();
	expect(b.buttonEl).toHaveClass("mod-destructive", "mod-cta");
});

it("focuses the last marked button, dispatches checkbox values and waits for confirmation", async () => {
	const change = vi.fn();
	let finish!: (keep: boolean) => void;
	const click = vi.fn(
		() =>
			new Promise<boolean>((resolve) => {
				finish = resolve;
			}),
	);
	const modal = new ConfirmationModal(new App())
		.addClass("sample")
		.addCheckbox("Remember", change)
		.addButton((b) => {
			expect(b).toBeInstanceOf(ConfirmationButton);
			b.setButtonText("Other").setSecondary().setInitialFocus();
		})
		.addButton((b) => b.setButtonText("Remove").setDestructive().setInitialFocus().onClick(click))
		.addCancelButton();
	modal.open();
	const buttons = modal.buttonContainerEl.querySelectorAll("button");
	expect(modal.modalEl).toHaveClass("sample");
	expect(buttons[0]).toHaveClass("mod-secondary");
	expect(buttons[1]).toHaveFocus();
	expect(buttons[2]).toHaveClass("mod-cancel");
	expect(buttons[2]).toHaveTextContent("Cancel");
	modal.buttonContainerEl.querySelector("input")!.click();
	expect(change).toHaveBeenCalledExactlyOnceWith(true);
	buttons[1]!.click();
	expect(click).toHaveBeenCalledWith(expect.any(MouseEvent));
	expect(modal.containerEl).toBeInTheDocument();
	finish(true);
	await Promise.resolve();
	expect(modal.containerEl).toBeInTheDocument();
	buttons[1]!.click();
	finish(false);
	await Promise.resolve();
	expect(modal.containerEl).not.toBeInTheDocument();
	modal.open();
	buttons[2]!.click();
	await Promise.resolve();
	expect(modal.containerEl).not.toBeInTheDocument();
});
it("reuses the hidden validation message and removes the display warning independently", () => {
	const row = new Setting(document.createElement("div"));
	expect(row.errorEl).toBeNull();
	row.setErrorMessage("bad");
	const error = row.errorEl;
	expect(row.settingEl).toHaveClass("is-invalid");
	expect(row.controlEl).toContainElement(error);
	row.setErrorMessage(null);
	expect(error?.style.display).toBe("none");
	row.setErrorMessage("again");
	expect(row.errorEl).toBe(error);
	expect(error).toHaveTextContent("again");
	row.setErrorMessage("");
	expect(row.settingEl).not.toHaveClass("is-invalid");
	row.addDisplayValue((v) => {
		expect(v).toBeInstanceOf(DisplayValueComponent);
		v.setValue("key").setStatus("warning").setStatus("warning");
		expect(v.valueEl).toHaveTextContent("key");
		expect(row.controlEl.querySelectorAll(".setting-item-status.mod-warning")).toHaveLength(1);
		v.setStatus(null).setValue(null);
		expect(v.valueEl).toBeEmptyDOMElement();
		expect(row.controlEl.querySelector(".setting-item-status")).toBeNull();
	});
	expect(row.components).toHaveLength(0);
});
it("links a secret ID, masks the value and reports null when unlinked", () => {
	const app = new App(),
		change = vi.fn();
	app.secretStorage.setSecret("token", "never-render");
	const row = new Setting(document.createElement("div")).addComponent((el) =>
		new SecretComponent(app, el).onChange(change).setValue("token"),
	);
	const c = row.components[0] as SecretComponent;
	expect(c).toBeInstanceOf(BaseComponent);
	expect(c.getValue()).toBe("token");
	expect(row.controlEl.innerHTML).not.toContain("never-render");
	expect(change).not.toHaveBeenCalled();
	row.controlEl.querySelector<HTMLElement>(".setting-hotkey-icon")!.click();
	expect(change).toHaveBeenCalledExactlyOnceWith(null);
	expect(c.getValue()).toBeNull();
	expect(app.secretStorage.getSecret("token")).toBe("never-render");
});
it("indexes tabs on registration and validates before persisting only a secret reference", async () => {
	const plugin = new Plugin();
	plugin.settings = { link: "old" };
	plugin.app.secretStorage.setSecret("new", "sensitive");
	const save = vi.spyOn(plugin, "saveData");
	class Tab extends PluginSettingTab {
		override getSettingDefinitions(): SettingDefinitionItem[] {
			return [
				{
					name: "Key",
					control: {
						type: "secret",
						key: "link",
						validate: (key) => (key === "old" ? "Invalid" : ""),
					},
				},
			];
		}
	}
	const tab = new Tab(plugin.app, plugin),
		get = vi.spyOn(tab, "getSettingDefinitions");
	plugin.addSettingTab(tab);
	expect(plugin.settingTabs).toEqual([tab]);
	expect(tab.settingItems[0]).toMatchObject({ name: "Key" });
	tab.display();
	expect(get).toHaveBeenCalledTimes(2);
	expect(tab.containerEl.querySelector(".setting-item-error")).toHaveTextContent("Invalid");
	const input = tab.containerEl.querySelector("input")!;
	input.value = "old";
	input.dispatchEvent(new Event("input"));
	expect(save).not.toHaveBeenCalled();
	input.value = "new";
	input.dispatchEvent(new Event("input"));
	expect(save).toHaveBeenCalledExactlyOnceWith({ link: "new" });
	expect(tab.getControlValue("link")).toBe("new");
	expect(tab.containerEl.querySelector(".is-invalid")).toBeNull();
	await tab.setControlValue("other", false);
	expect(plugin.settings).toEqual({ link: "new", other: false });
	plugin.unload();
	expect(plugin.settingTabs).toHaveLength(0);
});
it("refreshes predicates without rebuilding controls and cleans up custom rows and pages", () => {
	const plugin = new Plugin();
	plugin.settings = {};
	const cleanup = vi.fn(),
		hide = vi.fn();
	class Page extends SettingPage {
		override display() {
			this.containerEl.textContent = "Opened";
		}
		override hide() {
			hide();
		}
	}
	class Tab extends PluginSettingTab {
		override getSettingDefinitions(): SettingDefinitionItem[] {
			return [
				{
					type: "group",
					heading: "Models",
					items: [
						{ name: "Enable", control: { key: "on", type: "toggle", defaultValue: false } },
						{ name: "Custom", render: () => cleanup, visible: () => !!this.getControlValue("on") },
						{
							name: "Options",
							type: "page",
							status: () => "warning",
							displayValue: "Edit",
							page: () => new Page(),
						},
					],
				},
			];
		}
	}
	const tab = new Tab(plugin.app, plugin);
	document.body.append(tab.containerEl);
	tab.display();
	const rows = tab.containerEl.querySelectorAll<HTMLElement>(".setting-items .setting-item");
	expect(rows[1]!.hidden).toBe(true);
	rows[0]!.querySelector("input")!.click();
	expect(rows[1]!.hidden).toBe(false);
	expect(rows[2]).toHaveTextContent("OptionsEdit");
	rows[2]!.click();
	expect(tab.containerEl).toHaveTextContent("Opened");
	tab.hide();
	tab.containerEl.remove();
	expect(hide).toHaveBeenCalledOnce();
	expect(cleanup).toHaveBeenCalledOnce();
});
it("formats the current slider value after programmatic and user changes", () => {
	const host = document.createElement("div");
	const slider = new SliderComponent(host)
		.setLimits(0, 20, 1)
		.setDisplayFormat((n) => n + "%")
		.setValue(10);
	expect(slider.getValuePretty()).toBe("10%");
	slider.sliderEl.value = "11";
	slider.sliderEl.dispatchEvent(new Event("input"));
	expect(host.querySelector(".slider-value")).toHaveTextContent("11%");
});

it("commits a masked secret selection only on Save and dismisses Cancel immediately", async () => {
	const app = new App(),
		host = document.createElement("div"),
		change = vi.fn();
	app.secretStorage.setSecret("first", "hidden-secret");
	app.secretStorage.setSecret("second", "other-secret");
	const secret = new SecretComponent(app, host).setValue("first").onChange(change);
	const link = host.querySelector("button")!;
	secret.setDisabled(true);
	link.click();
	expect(document.querySelector(".mod-secret")).toBeNull();
	secret.setDisabled(false);
	link.click();
	const picker = document.querySelector<HTMLElement>(".modal.mod-secret");
	expect(picker).toHaveTextContent("Select secret");
	expect(picker).not.toHaveTextContent("other-secret");
	picker!.querySelectorAll<HTMLElement>(".suggestion-secret-key")[1]!.click();
	expect(change).not.toHaveBeenCalled();
	picker!.querySelector<HTMLButtonElement>(".mod-cancel")!.click();
	expect(picker).not.toBeInTheDocument();
	expect(secret.getValue()).toBe("first");
	link.click();
	const filter = document.querySelector<HTMLInputElement>(".mod-secret input[type=search]")!;
	filter.value = "sec";
	filter.dispatchEvent(new Event("input"));
	const rows = document.querySelectorAll<HTMLElement>(".suggestion-secret-key");
	expect(rows).toHaveLength(1);
	rows[0]!.click();
	document.querySelector<HTMLButtonElement>(".mod-secret .mod-cta")!.click();
	await Promise.resolve();
	expect(change).toHaveBeenCalledExactlyOnceWith("second");
	expect(secret.getValue()).toBe("second");
});
it("defaults to empty definitions and leaves absent plugin settings alone", async () => {
	const plugin = new Plugin();
	const tab = new PluginSettingTab(plugin.app, plugin);
	expect(tab.getSettingDefinitions()).toEqual([]);
	const save = vi.spyOn(plugin, "saveData");
	await tab.setControlValue("token", "id");
	expect(plugin.settings).toBeUndefined();
	expect(save).not.toHaveBeenCalled();
});

it("discards late async validation after a newer change or teardown", async () => {
	const plugin = new Plugin();
	plugin.settings = { name: "initial" };
	const save = vi.spyOn(plugin, "saveData");
	const pending = new Map<string, (result: string) => void>();
	class Tab extends PluginSettingTab {
		override getSettingDefinitions(): SettingDefinitionItem[] {
			return [
				{
					name: "Name",
					control: {
						type: "text",
						key: "name",
						validate: (value) => new Promise<string>((resolve) => pending.set(value, resolve)),
					},
				},
			];
		}
	}
	const tab = new Tab(plugin.app, plugin);
	tab.display();
	const input = tab.containerEl.querySelector("input")!;
	for (const value of ["stale", "new"]) {
		input.value = value;
		input.dispatchEvent(new Event("input"));
	}
	pending.get("new")!("");
	pending.get("stale")!("");
	pending.get("initial")!("late");
	await Promise.resolve();
	expect(save).toHaveBeenCalledExactlyOnceWith({ name: "new" });
	expect(tab.containerEl.querySelector(".is-invalid")).toBeNull();
	input.value = "gone";
	input.dispatchEvent(new Event("input"));
	tab.hide();
	pending.get("gone")!("");
	await Promise.resolve();
	expect(save).toHaveBeenCalledOnce();
});

it("updates a searchable list and uses original indices for actions, deletes and reorders", () => {
	const plugin = new Plugin();
	const action = vi.fn(),
		remove = vi.fn(),
		reorder = vi.fn(),
		add = vi.fn(),
		legacy = vi.fn();
	let disabled = true;
	class Tab extends PluginSettingTab {
		override display() {
			legacy();
		}
		override getSettingDefinitions(): SettingDefinitionItem[] {
			return [
				{
					type: "list",
					id: "models",
					cls: "compact models",
					heading: "Models",
					search: { placeholder: "Filter", match: (item, query) => item.name.includes(query) },
					items: [
						{ name: "Alpha" },
						{ name: "Beta", action, disabled: () => disabled },
						{ name: "Always", searchable: false },
					],
					onDelete: remove,
					onReorder: reorder,
					addItem: { name: "Add", action: add },
				},
			];
		}
	}
	const tab = new Tab(plugin.app, plugin);
	tab.show();
	expect(legacy).not.toHaveBeenCalled();
	const host = tab.containerEl;
	const search = host.querySelector<HTMLInputElement>("input[type=search]")!;
	search.value = "Beta";
	search.dispatchEvent(new Event("input"));
	tab.update();
	expect(host.querySelector("input")).toHaveValue("Beta");
	const [first, second, third] = Array.from(
		host.querySelectorAll<HTMLElement>(".setting-items .setting-item"),
	);
	expect([first!.hidden, second!.hidden, third!.hidden]).toEqual([true, false, false]);
	second!.click();
	expect(action).not.toHaveBeenCalled();
	disabled = false;
	tab.refreshDomState();
	second!.click();
	expect(action).toHaveBeenCalledExactlyOnceWith(second, 1);
	second!.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete" }));
	expect(remove).toHaveBeenCalledExactlyOnceWith(1);
	second!.dispatchEvent(new Event("dragstart"));
	third!.dispatchEvent(new Event("drop"));
	expect(reorder).toHaveBeenCalledExactlyOnceWith(1, 2);
	host.querySelector<HTMLElement>('[aria-label="Add"]')!.click();
	expect(add).toHaveBeenCalledOnce();
});
it("binds typed controls on a nested page and respects defaults, formats and constraints", () => {
	const plugin = new Plugin();
	plugin.settings = {};
	class Tab extends PluginSettingTab {
		override getSettingDefinitions(): SettingDefinitionItem[] {
			return [
				{
					type: "page",
					name: "Details",
					items: [
						{
							name: "Choice",
							control: {
								type: "dropdown",
								key: "choice",
								options: { a: "A", b: "B" },
								defaultValue: "b",
							},
						},
						{ name: "Count", control: { type: "number", key: "count", min: 0, max: 10, step: 2 } },
						{
							name: "Range",
							control: {
								type: "slider",
								key: "range",
								min: 0,
								max: 10,
								step: 1,
								defaultValue: 3,
								displayFormat: (v) => v + "px",
							},
						},
						{
							name: "Text",
							control: {
								type: "textarea",
								key: "text",
								rows: 4,
								placeholder: "Enter",
								disabled: true,
							},
						},
						{ name: "Color", control: { type: "color", key: "color", defaultValue: "#112233" } },
						{ name: "File", control: { type: "file", key: "file", defaultValue: "note.md" } },
						{ name: "Folder", control: { type: "folder", key: "folder", placeholder: "Folder" } },
					],
				},
			];
		}
	}
	const tab = new Tab(plugin.app, plugin);
	tab.display();
	tab.containerEl.querySelector<HTMLElement>(".setting-item")!.click();
	const page = tab.containerEl.querySelector<HTMLElement>(".setting-page")!;
	expect(page.querySelector(".setting-page-titlebar")).toHaveTextContent("Details");
	expect(page.querySelector("select")).toHaveValue("b");
	expect(page.querySelector("textarea")).toBeDisabled();
	expect(page.querySelector("textarea")).toHaveAttribute("rows", "4");
	expect(page.querySelector(".slider-value")).toHaveTextContent("3px");
	expect(page.querySelector("input[type=color]")).toHaveValue("#112233");
	expect(page.querySelector('input[placeholder="Folder"]')).toHaveValue("");
	const input = page.querySelector<HTMLInputElement>("input[type=number]")!;
	expect(input.step).toBe("2");
	input.value = "6";
	input.dispatchEvent(new Event("input"));
	expect(plugin.settings).toEqual({ count: 6 });
});

it("persists a detached snapshot through the plugin data API", async () => {
	const plugin = new Plugin();
	const tab = new PluginSettingTab(plugin.app, plugin);
	expect(await plugin.loadData()).toBeNull();
	const settings = { enabled: false };
	plugin.settings = settings;
	await tab.setControlValue("enabled", true);
	settings.enabled = false;
	expect(await plugin.loadData()).toEqual({ enabled: true });
});
