/**
 * obsidian-test-kit/stub
 *
 * A runtime stand-in for the `obsidian` module, aliased to `obsidian` in a
 * consumer's Vitest config. It provides just enough behaviour for unit tests of
 * plugin logic.
 *
 * Two hard constraints hold this file together:
 *
 * 1. Import-safe without a DOM. Some consumers run Vitest with
 *    `environment: "node"` (no jsdom). Nothing at module top level may touch
 *    `document`/`window`. Class constructors MAY create DOM nodes, but only when
 *    executed, and DOM-touching constructors guard on `typeof document`.
 * 2. No `vi.*` usage. This module must import cleanly outside a test runner so
 *    tools can `import()` it in bare Node. Per-test spies belong in the
 *    consumer's test via `vi.mock(... importActual ...)`.
 */

import type {
	SettingDefinitionItem,
	SettingDefinitionGroup,
	SettingDefinitionList,
	SettingGroupItem,
	SettingDefinitionPage,
	SettingControl,
} from "./settings-types.js";
import { Events, SecretStorage, type EventRef } from "./events.js";
import {
	TAbstractFile,
	TFile,
	TExternalFile,
	TFolder,
	Vault,
	FileManager,
	FileSystemAdapter,
	normalizePath,
} from "./vault.js";
import { createMoment } from "./moment.js";

export * from "./events.js";
export * from "./vault.js";
export type * from "./settings-types.js";

// Re-exported so consumers get `import { moment } from "obsidian"`. The setup
// entry installs the same factory on `window.moment`; this export does NOT.
export const moment = createMoment;

/* -------------------------------------------------------------------------- */
/* Components                                                                 */
/* -------------------------------------------------------------------------- */

export class BaseComponent {
	disabled = false;

	then(cb: (component: this) => unknown): this {
		cb(this);
		return this;
	}

	setDisabled(disabled: boolean): this {
		this.disabled = disabled;
		return this;
	}
}

export class Component extends BaseComponent {
	app?: App;
	private cleanups: (() => unknown)[] = [];
	load(): void {
		this.onload();
	}
	onload(): void {}
	unload(): void {
		this.onunload();
		for (const cleanup of this.cleanups.splice(0).reverse()) cleanup();
	}
	onunload(): void {}
	addChild<T>(child: T): T {
		return child;
	}
	removeChild<T>(child: T): T {
		return child;
	}
	register(cb: () => unknown): void {
		this.cleanups.push(cb);
	}
	registerEvent(ref: EventRef): void {
		this.register(() => ref.e.offref(ref));
	}
	registerDomEvent(): void {}
	registerInterval(id: number): number {
		return id;
	}
}

export class ButtonComponent extends BaseComponent {
	buttonEl: HTMLButtonElement;

	constructor(containerEl: HTMLElement) {
		super();
		this.buttonEl = document.createElement("button");
		containerEl.appendChild(this.buttonEl);
	}

	setButtonText(text: string): this {
		this.buttonEl.textContent = text;
		return this;
	}

	setIcon(icon: string): this {
		this.buttonEl.setAttribute("data-icon", icon);
		return this;
	}

	setTooltip(tooltip: string): this {
		this.buttonEl.title = tooltip;
		return this;
	}

	setClass(cls: string): this {
		this.buttonEl.className = cls;
		return this;
	}

	setCta(): this {
		this.buttonEl.classList.add("mod-cta");
		return this;
	}

	removeCta(): this {
		this.buttonEl.classList.remove("mod-cta");
		return this;
	}

	setWarning(): this {
		return this.setDestructive().setCta();
	}
	setDestructive(): this {
		this.buttonEl.classList.add("mod-destructive");
		return this;
	}
	removeDestructive(): this {
		this.buttonEl.classList.remove("mod-destructive");
		return this;
	}

	override setDisabled(disabled: boolean): this {
		super.setDisabled(disabled);
		this.buttonEl.disabled = disabled;
		return this;
	}

	onClick(cb: (evt: MouseEvent) => void): this {
		this.buttonEl.addEventListener("click", cb as EventListener);
		return this;
	}
}

export class ToggleComponent extends BaseComponent {
	toggleEl: HTMLInputElement;

	constructor(containerEl: HTMLElement) {
		super();
		this.toggleEl = document.createElement("input");
		this.toggleEl.type = "checkbox";
		containerEl.appendChild(this.toggleEl);
	}

	getValue(): boolean {
		return this.toggleEl.checked;
	}

	setValue(value: boolean): this {
		this.toggleEl.checked = value;
		return this;
	}

	setTooltip(): this {
		return this;
	}

	onChange(cb: (value: boolean) => void): this {
		this.toggleEl.addEventListener("change", () => cb(this.toggleEl.checked));
		return this;
	}
}

export class DropdownComponent extends BaseComponent {
	selectEl: HTMLSelectElement;

	constructor(containerEl: HTMLElement) {
		super();
		this.selectEl = document.createElement("select");
		containerEl.appendChild(this.selectEl);
	}

	// quickadd uses addOption(value, text); podnotes uses addOptions(record).
	// Both are supported so either call site works against this stub.
	addOption(value: string, text: string): this {
		const option = document.createElement("option");
		option.value = value;
		option.textContent = text;
		this.selectEl.appendChild(option);
		return this;
	}

	addOptions(options: Record<string, string>): this {
		for (const [value, label] of Object.entries(options)) {
			this.addOption(value, label);
		}
		return this;
	}

	getValue(): string {
		return this.selectEl.value;
	}

	setValue(value: string): this {
		this.selectEl.value = value;
		return this;
	}

	override setDisabled(disabled: boolean): this {
		super.setDisabled(disabled);
		this.selectEl.disabled = disabled;
		return this;
	}

	onChange(cb: (value: string) => void): this {
		this.selectEl.addEventListener("change", () => cb(this.selectEl.value));
		return this;
	}
}

export class SliderComponent extends BaseComponent {
	sliderEl: HTMLInputElement;
	private format: (value: number) => string = String;
	private valueEl = document.createElement("span");

	constructor(containerEl: HTMLElement) {
		super();
		this.sliderEl = document.createElement("input");
		this.sliderEl.type = "range";
		this.sliderEl.className = "slider";
		this.valueEl.className = "slider-value";
		containerEl.append(this.valueEl, this.sliderEl);
		this.sliderEl.addEventListener("input", () => this.refresh());
		this.refresh();
	}

	setLimits(min: number, max: number, step = 1): this {
		this.sliderEl.min = String(min);
		this.sliderEl.max = String(max);
		this.sliderEl.step = String(step);
		this.refresh();
		return this;
	}

	getValue(): number {
		return Number(this.sliderEl.value);
	}

	setValue(value: number): this {
		this.sliderEl.value = String(value);
		this.refresh();
		return this;
	}

	private refresh() {
		this.valueEl.textContent = this.getValuePretty();
	}
	getValuePretty(): string {
		return this.format(this.getValue());
	}
	setDisplayFormat(format: (value: number) => string): this {
		this.format = format;
		this.refresh();
		return this;
	}
	setDynamicTooltip(): this {
		return this;
	}

	onChange(cb: (value: number) => void): this {
		this.sliderEl.addEventListener("input", () => cb(Number(this.sliderEl.value)));
		return this;
	}
}

export class TextComponent extends BaseComponent {
	inputEl: HTMLInputElement;

	constructor(containerEl: HTMLElement) {
		super();
		this.inputEl = document.createElement("input");
		containerEl.appendChild(this.inputEl);
	}

	getValue(): string {
		return this.inputEl.value;
	}

	setValue(value: string): this {
		this.inputEl.value = value;
		return this;
	}

	setPlaceholder(value: string): this {
		this.inputEl.placeholder = value;
		return this;
	}

	setTooltip(): this {
		return this;
	}

	override setDisabled(disabled: boolean): this {
		super.setDisabled(disabled);
		this.inputEl.disabled = disabled;
		return this;
	}

	onChange(cb: (value: string) => void): this {
		this.inputEl.addEventListener("input", () => cb(this.inputEl.value));
		return this;
	}
}

export class TextAreaComponent extends BaseComponent {
	inputEl: HTMLTextAreaElement;

	constructor(containerEl: HTMLElement) {
		super();
		this.inputEl = document.createElement("textarea");
		containerEl.appendChild(this.inputEl);
	}

	getValue(): string {
		return this.inputEl.value;
	}

	setValue(value: string): this {
		this.inputEl.value = value;
		return this;
	}

	setPlaceholder(value: string): this {
		this.inputEl.placeholder = value;
		return this;
	}

	setTooltip(): this {
		return this;
	}

	onChange(cb: (value: string) => void): this {
		this.inputEl.addEventListener("input", () => cb(this.inputEl.value));
		return this;
	}
}

export class SecretComponent extends BaseComponent {
	// Preserve the kit's input for tests to simulate selecting a key.
	inputEl = document.createElement("input");
	private valueEl = div("setting-secret-value");
	private button = document.createElement("button");
	private change?: (value: string | null) => unknown;

	constructor(
		private readonly app: App,
		containerEl: HTMLElement,
	) {
		super();
		this.inputEl.hidden = true;
		this.inputEl.type = "password";
		containerEl.append(this.valueEl, this.button, this.inputEl);
		this.button.addEventListener("click", () => this.pick());
		this.inputEl.addEventListener("input", () => {
			this.render();
			this.change?.(this.getValue());
		});
		this.render();
	}

	private pick() {
		let selected = this.getValue();
		const picker = new ConfirmationModal(this.app).addClass("mod-secret").setTitle("Select secret");
		const search = new SearchComponent(picker.modalEl).setPlaceholder("Find secret...");
		picker.modalEl.insertBefore(search.inputEl.parentElement!, picker.contentEl);
		picker.contentEl.classList.add("keychain-list-results");
		const filter = (query: string) => {
			picker.contentEl.replaceChildren();
			for (const key of this.app.secretStorage.listSecrets()) {
				if (!key.includes(query.toLowerCase())) continue;
				const row = div("suggestion-item mod-complex suggestion-secret-key");
				const radio = document.createElement("input");
				radio.type = "radio";
				radio.name = "secret";
				radio.checked = key === selected;
				const title = div("suggestion-title");
				title.textContent = key;
				const mask = div("suggestion-secret-text");
				mask.textContent = "•••••••";
				row.append(radio, title, mask);
				row.addEventListener("click", () => {
					selected = key;
					radio.checked = true;
				});
				picker.contentEl.append(row);
			}
		};
		search.onChange(filter);
		filter("");
		picker
			.addButton((b) =>
				b
					.setButtonText("Save")
					.setCta()
					.onClick(() => {
						if (selected !== null && selected !== this.getValue()) {
							this.setValue(selected);
							this.change?.(selected);
						}
					}),
			)
			.addCancelButton()
			.open();
		search.inputEl.focus();
	}

	private render() {
		this.valueEl.replaceChildren();
		const key = this.getValue();
		const linked = key !== null && this.app.secretStorage.getSecret(key) !== null;
		this.button.textContent = linked ? "Change" : "Link...";
		if (!linked) return;
		const badge = document.createElement("span");
		badge.className = "setting-hotkey";
		const password = document.createElement("span");
		password.className = "setting-password";
		password.textContent = "•••••••";
		const unlink = document.createElement("span");
		unlink.className = "setting-hotkey-icon";
		setIcon(unlink, "x");
		unlink.addEventListener("click", () => {
			if (this.disabled) return;
			this.setValue("");
			this.change?.(null);
		});
		badge.append(password, unlink);
		this.valueEl.append(badge);
	}
	getValue(): string | null {
		return this.inputEl.value || null;
	}
	setValue(value: string): this {
		this.inputEl.value = value;
		this.render();
		return this;
	}
	onChange(cb: (value: string | null) => unknown): this {
		this.change = cb;
		return this;
	}
	override setDisabled(disabled: boolean): this {
		this.button.disabled = this.inputEl.disabled = disabled;
		return super.setDisabled(disabled);
	}
}

export class DisplayValueComponent {
	valueEl = div("setting-item-value");
	private statusEl = div("setting-item-status mod-warning");
	constructor(containerEl: HTMLElement) {
		containerEl.append(this.valueEl);
	}
	setValue(value: string | null): this {
		this.valueEl.textContent = value;
		return this;
	}
	setStatus(status: "warning" | null): this {
		if (status) {
			setIcon(this.statusEl, "alert-triangle");
			this.valueEl.after(this.statusEl);
		} else this.statusEl.remove();
		return this;
	}
}

function div(cls: string): HTMLDivElement {
	const el = document.createElement("div");
	el.className = cls;
	return el;
}

export class SearchComponent extends TextComponent {
	clearButtonEl = div("search-input-clear-button");

	constructor(containerEl: HTMLElement) {
		const wrapper = div("search-input-container");
		super(wrapper);
		this.inputEl.type = "search";
		this.inputEl.setAttribute("enterkeyhint", "search");
		this.inputEl.spellcheck = false;
		wrapper.append(this.clearButtonEl);
		containerEl.append(wrapper);
		this.clearButtonEl.addEventListener("click", () => {
			this.setValue("").onChanged();
			this.inputEl.focus();
		});
	}

	onChanged(): void {
		this.inputEl.dispatchEvent(new Event("input", { bubbles: true }));
	}
}

export class ExtraButtonComponent extends BaseComponent {
	extraSettingsEl = div("clickable-icon extra-setting-button");

	constructor(containerEl: HTMLElement) {
		super();
		this.extraSettingsEl.tabIndex = 0;
		this.setIcon("settings");
		containerEl.append(this.extraSettingsEl);
	}

	override setDisabled(disabled: boolean): this {
		super.setDisabled(disabled);
		this.extraSettingsEl.classList.toggle("is-disabled", disabled);
		if (disabled) this.extraSettingsEl.removeAttribute("tabindex");
		else this.extraSettingsEl.tabIndex = 0;
		return this;
	}

	setTooltip(tooltip: string, _options?: object): this {
		setTooltip(this.extraSettingsEl, tooltip);
		return this;
	}

	setIcon(icon: string): this {
		setIcon(this.extraSettingsEl, icon);
		return this;
	}

	onClick(cb: () => unknown): this {
		this.extraSettingsEl.addEventListener("click", () => {
			if (!this.disabled) cb();
		});
		return this;
	}
}

export class Setting {
	settingEl: HTMLElement;
	infoEl: HTMLElement;
	nameEl: HTMLElement;
	descEl: HTMLElement;
	controlEl: HTMLElement;
	components: BaseComponent[] = [];
	errorEl: HTMLElement | null = null;
	setErrorMessage(message: string | null): this {
		this.settingEl.classList.toggle("is-invalid", !!message);
		if (message) {
			if (!this.errorEl) {
				this.errorEl = div("setting-item-error");
				this.controlEl.append(this.errorEl);
			}
			this.errorEl.style.display = "";
			this.errorEl.textContent = message;
		} else if (this.errorEl) this.errorEl.style.display = "none";
		return this;
	}
	addDisplayValue(cb: (component: DisplayValueComponent) => unknown): this {
		cb(new DisplayValueComponent(this.controlEl));
		return this;
	}

	constructor(containerEl: HTMLElement) {
		this.settingEl = div("setting-item");
		this.settingEl.tabIndex = -1;
		this.infoEl = div("setting-item-info");
		this.nameEl = div("setting-item-name");
		this.descEl = div("setting-item-description");
		this.controlEl = div("setting-item-control");
		this.infoEl.append(this.nameEl, this.descEl);
		this.settingEl.append(this.infoEl, this.controlEl);
		containerEl.append(this.settingEl);
	}

	setName(name: string | DocumentFragment): this {
		this.nameEl.replaceChildren(name);
		return this;
	}

	setDesc(desc: string | DocumentFragment): this {
		this.descEl.replaceChildren(desc);
		return this;
	}

	setClass(cls: string): this {
		this.settingEl.classList.add(...cls.split(/\s+/).filter(Boolean));
		return this;
	}

	setTooltip(): this {
		return this;
	}

	setHeading(): this {
		this.settingEl.classList.add("setting-item-heading");
		return this;
	}

	setDisabled(disabled = true): this {
		this.settingEl.classList.toggle("is-disabled", disabled);
		for (const component of this.components) component.setDisabled(disabled);
		for (const input of this.controlEl.querySelectorAll<HTMLInputElement>(
			"input,textarea,button,select",
		))
			input.disabled = disabled;
		return this;
	}

	private addControl<T extends BaseComponent>(component: T, cb: (component: T) => unknown): this {
		this.components.push(component);
		cb(component);
		return this;
	}

	addButton(cb: (component: ButtonComponent) => unknown): this {
		return this.addControl(new ButtonComponent(this.controlEl), cb);
	}

	addExtraButton(cb: (component: ExtraButtonComponent) => unknown): this {
		return this.addControl(new ExtraButtonComponent(this.controlEl), cb);
	}

	addToggle(cb: (component: ToggleComponent) => unknown): this {
		return this.addControl(new ToggleComponent(this.controlEl), cb);
	}

	addText(cb: (component: TextComponent) => unknown): this {
		return this.addControl(new TextComponent(this.controlEl), cb);
	}

	addSearch(cb: (component: SearchComponent) => unknown): this {
		return this.addControl(new SearchComponent(this.controlEl), cb);
	}

	addTextArea(cb: (component: TextAreaComponent) => unknown): this {
		return this.addControl(new TextAreaComponent(this.controlEl), cb);
	}

	addDropdown(cb: (component: DropdownComponent) => unknown): this {
		return this.addControl(new DropdownComponent(this.controlEl), cb);
	}

	addSlider(cb: (component: SliderComponent) => unknown): this {
		return this.addControl(new SliderComponent(this.controlEl), cb);
	}

	addComponent<T extends BaseComponent>(cb: (el: HTMLElement) => T): this {
		this.components.push(cb(this.controlEl));
		return this;
	}

	then(cb: (setting: this) => unknown): this {
		cb(this);
		return this;
	}
}

export abstract class SettingPage {
	rootEl = div("setting-page vertical-tab-content");
	titlebarEl = div("setting-page-titlebar");
	containerEl = div("setting-page-content");
	title = "";

	constructor() {
		this.rootEl.append(this.titlebarEl, this.containerEl);
	}

	abstract display(): void;
	hide(): void {}
}

export class SettingGroup {
	groupEl = div("setting-group");
	listEl = div("setting-items");
	private searchEl = div("setting-group-search");
	private headingEl = div("setting-item setting-item-heading");
	private nameEl = div("setting-item-name");
	private controlEl = div("setting-item-control");

	constructor(containerEl: HTMLElement) {
		this.headingEl.append(this.nameEl, this.controlEl);
		this.searchEl.tabIndex = -1;
		this.groupEl.append(this.searchEl, this.listEl);
		containerEl.append(this.groupEl);
	}

	setHeading(text: string | DocumentFragment): this {
		this.groupEl.prepend(this.headingEl);
		this.nameEl.replaceChildren(text);
		return this;
	}

	addClass(...classes: string[]): this {
		this.groupEl.classList.add(...classes);
		return this;
	}

	addSetting(cb: (setting: Setting) => void): this {
		cb(new Setting(this.listEl));
		return this;
	}

	addSearch(cb: (component: SearchComponent) => unknown): this {
		cb(new SearchComponent(this.searchEl));
		return this;
	}

	addExtraButton(cb: (component: ExtraButtonComponent) => unknown): this {
		this.groupEl.prepend(this.headingEl);
		cb(new ExtraButtonComponent(this.controlEl));
		return this;
	}
}

/* -------------------------------------------------------------------------- */
/* App, Plugin, Views                                                         */
/* -------------------------------------------------------------------------- */

export interface CliData {
	[key: string]: string;
}
export interface CliFlag {
	value?: string;
	description: string;
	required?: boolean;
}
export type CliFlags = Record<string, CliFlag>;
export type CliHandler = (params: CliData) => string | Promise<string>;

export class Workspace extends Events {
	override on(
		name: "property-menu",
		callback: (menu: Menu, properties: string[], source: string) => unknown,
		ctx?: unknown,
	): EventRef;
	override on(name: string, callback: (...args: unknown[]) => unknown, ctx?: unknown): EventRef;
	override on(name: string, callback: (...args: never[]) => unknown, ctx?: unknown): EventRef {
		return super.on(name, callback as (...args: unknown[]) => unknown, ctx);
	}
	getActiveViewOfType = () => undefined;
	getActiveFile = () => null;
	getLeaf = () => ({});
	getLeavesOfType = () => [];
	setActiveLeaf = () => {};
	iterateRootLeaves = () => {};
	getLastOpenFiles = () => [];
}

export class App {
	readonly cliHandlers = new Map<
		string,
		{ description: string; flags: CliFlags | null; handler: CliHandler }
	>();
	secretStorage = new SecretStorage();
	workspace = new Workspace();
	vault = new Vault();
	fileManager = new FileManager(this.vault);
	metadataCache = Object.assign(new Events(), {
		getFileCache: (file: TFile) => this.fileManager.cacheFor(file.path),
		getCache: (path: string) => this.fileManager.cacheFor(path),
		isUserIgnored: () => false,
		fileToLinktext: (file: { basename?: string } | null) => file?.basename ?? "",
	});
	commands: Record<string, unknown> = {
		commands: {},
		editorCommands: {},
		findCommand: () => undefined,
		executeCommandById: () => false,
	};
	keymap: Record<string, unknown> = {};
	scope: Scope = new Scope();
	plugins: Record<string, unknown> = {
		plugins: {},
		getPlugin: () => null,
		enabledPlugins: new Set<string>(),
	};
}

export interface PluginManifest {
	id: string;
	name: string;
	version: string;
	minAppVersion: string;
	dir: string;
}

export class Plugin extends Component {
	override app: App;
	manifest: PluginManifest;

	constructor(app?: App, manifest?: Partial<PluginManifest>) {
		super();
		this.app = app ?? new App();
		this.manifest = {
			id: "",
			name: "",
			version: "0.0.0",
			minAppVersion: "0.0.0",
			dir: "",
			...manifest,
		};
	}

	addRibbonIcon(): HTMLElement | { addClass(): void; setAttr(): void } {
		if (typeof document !== "undefined") return document.createElement("div");
		return { addClass() {}, setAttr() {} };
	}
	addStatusBarItem(): HTMLElement | Record<string, never> {
		if (typeof document !== "undefined") return document.createElement("div");
		return {};
	}
	addCommand<T extends object>(command: T): T {
		return command;
	}
	settings?: unknown;
	readonly settingTabs: PluginSettingTab[] = [];
	addSettingTab(tab: PluginSettingTab): void {
		tab.update();
		this.settingTabs.push(tab);
		this.register(() => {
			tab.hide();
			const index = this.settingTabs.indexOf(tab);
			if (index >= 0) this.settingTabs.splice(index, 1);
		});
	}
	registerCliHandler(
		command: string,
		description: string,
		flags: CliFlags | null,
		handler: CliHandler,
	): void {
		const registry = this.app.cliHandlers;
		if (registry.has(command)) throw new Error(`CLI command already registered: ${command}`);
		registry.set(command, { description, flags, handler });
		this.register(() => registry.delete(command));
	}
	private data: unknown = null;
	async loadData(): Promise<unknown> {
		return structuredClone(this.data);
	}
	async saveData(data: unknown): Promise<void> {
		this.data = structuredClone(data);
	}
	override onload(): void {}
	override onunload(): void {}
}

function evaluate<T>(value: T | (() => T)): T {
	return typeof value === "function" ? (value as () => T)() : value;
}

export abstract class SettingTab {
	icon = "";
	containerEl = div("vertical-tab-content");
	settingItems: SettingDefinitionItem[] = [];
	private visible = false;
	private readonly cleanups: (() => void)[] = [];
	private readonly refreshers: (() => void)[] = [];
	private readonly queries = new Map<string, string>();

	constructor(public app: App) {}
	getSettingDefinitions(): SettingDefinitionItem[] {
		return [];
	}
	update(): void {
		this.settingItems = this.getSettingDefinitions();
		if (this.visible) this.render();
	}
	getControlValue(key: string): unknown {
		return this.app.vault.getConfig(key);
	}
	setControlValue(key: string, value: unknown): void | Promise<void> {
		this.app.vault.setConfig(key, value);
	}
	refreshDomState(): void {
		for (const refresh of this.refreshers) refresh();
	}

	// Use this entry point when a plugin also has a legacy display() override.
	show(): void {
		if (this.display === SettingTab.prototype.display) return this.display();
		this.settingItems = this.getSettingDefinitions();
		if (this.settingItems.length) this.render();
		else this.display();
	}
	display(): void {
		this.visible = true;
		this.update();
	}
	hide(): void {
		this.visible = false;
		this.clear();
	}
	private clear() {
		for (const cleanup of this.cleanups.splice(0).reverse()) cleanup();
		this.refreshers.length = 0;
		this.containerEl.replaceChildren();
	}
	private render() {
		this.visible = true;
		this.clear();
		const root = div("setting-page-content");
		this.containerEl.append(root);
		this.renderItems(root, this.settingItems);
		this.refreshDomState();
	}
	private renderItems(container: HTMLElement, items: SettingDefinitionItem[]) {
		let inline: SettingGroup | undefined;
		items.forEach((item, index) => {
			if ("type" in item && item.type !== "page") {
				inline = undefined;
				this.renderGroup(container, item, index);
			} else {
				inline ??= new SettingGroup(container);
				this.renderRow(inline, item, index);
			}
		});
	}
	private renderGroup(
		container: HTMLElement,
		def: SettingDefinitionList | SettingDefinitionGroup,
		index: number,
	) {
		const group = new SettingGroup(container);
		if (def.heading) group.setHeading(def.heading);
		if (def.cls) group.addClass(...def.cls.split(/\s+/));
		this.refreshers.push(() => {
			group.groupEl.hidden = evaluate(def.visible) === false;
		});
		for (const extra of def.extraButtons ?? []) group.addExtraButton(extra);
		const key = def.id ?? def.heading ?? String(index);
		const search = def.search;
		if (search)
			group.addSearch((input) =>
				input
					.setPlaceholder(search.placeholder ?? "")
					.setValue(this.queries.get(key) ?? "")
					.onChange((value) => {
						this.queries.set(key, value);
						this.refreshDomState();
					}),
			);
		const items = def.items ?? [];
		const list = def.type === "list" ? (def as SettingDefinitionList) : undefined;
		if (list) {
			group.addClass("mod-list");
			if (!items.length && list.emptyState) group.listEl.append(list.emptyState);
			const add = list.addItem;
			if (add)
				group.addExtraButton((b) =>
					b
						.setIcon("plus")
						.setTooltip(add.name)
						.onClick(() => add.action(b.extraSettingsEl)),
				);
		}
		let dragged: number | undefined;
		items.forEach((item, i) => {
			const row = this.renderRow(group, item, i);
			if (search && !("type" in item))
				this.refreshers.push(() => {
					const query = this.queries.get(key);
					if (query && evaluate(item.searchable) !== false && !search.match(item, query))
						row.settingEl.hidden = true;
				});
			const remove = list?.onDelete;
			if (remove) {
				row.addExtraButton((b) =>
					b
						.setIcon("trash")
						.setTooltip("Delete")
						.onClick(() => remove(i)),
				);
				row.settingEl.addEventListener("keydown", (event) => {
					if (event.target === row.settingEl && ["Delete", "Backspace"].includes(event.key))
						remove(i);
				});
			}
			const reorder = list?.onReorder;
			if (reorder) {
				row.settingEl.draggable = true;
				row.settingEl.addEventListener("dragstart", () => {
					dragged = i;
				});
				row.settingEl.addEventListener("dragover", (event) => event.preventDefault());
				row.settingEl.addEventListener("drop", () => {
					if (dragged !== undefined && dragged !== i) reorder(dragged, i);
				});
				row.settingEl.addEventListener("dragend", () => {
					dragged = undefined;
				});
			}
		});
	}
	private renderRow(group: SettingGroup, item: SettingGroupItem, index: number) {
		const row = new Setting(group.listEl).setName(item.name);
		if (item.desc) row.setDesc(item.desc);
		this.refreshers.push(() => {
			row.settingEl.hidden = evaluate(item.visible) === false;
		});
		if ("type" in item) {
			if (item.displayValue !== undefined || item.status !== undefined)
				row.addDisplayValue((v) =>
					v.setValue(evaluate(item.displayValue) ?? null).setStatus(evaluate(item.status) ?? null),
				);
			row.settingEl.addEventListener("click", () => this.openPage(item));
		} else if (item.control) this.renderControl(row, item.control);
		else if (item.render) {
			const cleanup = item.render(row, group);
			if (cleanup) this.cleanups.push(cleanup);
		} else if (item.action) {
			this.refreshers.push(() => {
				row.setDisabled(evaluate(item.disabled) === true);
			});
			row.settingEl.addEventListener("click", () => {
				if (!evaluate(item.disabled)) item.action(row.settingEl, index);
			});
		}
		return row;
	}
	private openPage(item: SettingDefinitionPage) {
		const page =
			item.page?.() ?? new InlinePage((container) => this.renderItems(container, item.items ?? []));
		page.title = item.name;
		page.titlebarEl.textContent = item.name;
		const previous = this.containerEl.lastElementChild;
		if (previous instanceof HTMLElement) previous.hidden = true;
		this.containerEl.append(page.rootEl);
		this.cleanups.push(() => page.hide());
		page.display();
		this.refreshDomState();
	}
	private renderControl(row: Setting, control: SettingControl) {
		const value = this.getControlValue(control.key) ?? control.defaultValue;
		const text = typeof value === "string" || typeof value === "number" ? String(value) : "";
		this.refreshers.push(() => {
			row.setDisabled(evaluate(control.disabled) === true);
		});
		// Only the latest validation may change the row or save a value.
		let revision = 0;
		this.cleanups.push(() => {
			revision++;
		});
		const apply = (candidate: string | boolean | number | null, persist = true) => {
			const current = ++revision;
			const finish = (message: string | void) => {
				if (current !== revision) return;
				row.setErrorMessage(message || null);
				if (message || !persist) return;
				const saving = this.setControlValue(control.key, candidate);
				this.refreshDomState();
				if (saving) void saving.then(() => this.refreshDomState());
			};
			let result: string | void | Promise<string | void>;
			switch (control.type) {
				case "toggle":
					result = control.validate?.(Boolean(candidate));
					break;
				case "slider":
				case "number":
					result = control.validate?.(Number(candidate));
					break;
				default:
					result = control.validate?.(String(candidate ?? ""));
			}
			if (result instanceof Promise) void result.then(finish);
			else finish(result);
		};

		switch (control.type) {
			case "secret":
				row.addComponent((el) => new SecretComponent(this.app, el).setValue(text).onChange(apply));
				break;
			case "toggle":
				row.addToggle((c) => c.setValue(Boolean(value)).onChange(apply));
				break;
			case "slider":
				row.addSlider((c) => {
					c.setLimits(control.min, control.max, control.step)
						.setValue(Number(value ?? control.min))
						.onChange(apply);
					if (control.displayFormat) c.setDisplayFormat(control.displayFormat);
				});
				break;
			case "dropdown":
				row.addDropdown((c) => c.addOptions(control.options).setValue(text).onChange(apply));
				break;
			case "textarea":
				row.addTextArea((c) => {
					c.setValue(text)
						.setPlaceholder(control.placeholder ?? "")
						.onChange(apply);
					if (control.rows) c.inputEl.rows = control.rows;
				});
				break;
			case "number":
				row.addText((c) => {
					c.inputEl.type = "number";
					for (const key of ["min", "max", "step"] as const)
						if (control[key] !== undefined) c.inputEl[key] = String(control[key]);
					c.setPlaceholder(control.placeholder ?? "")
						.setValue(text)
						.onChange(() => apply(c.inputEl.valueAsNumber));
				});
				break;
			default:
				row.addText((c) => {
					if (control.type === "color") c.inputEl.type = "color";
					else c.setPlaceholder(control.placeholder ?? "");
					c.setValue(text).onChange(apply);
				});
		}
		if (control.validate) {
			if (control.type === "toggle") apply(Boolean(value), false);
			else if (control.type === "slider" || control.type === "number")
				apply(Number(value ?? control.min ?? 0), false);
			else apply(text, false);
		}
	}
}
class InlinePage extends SettingPage {
	constructor(private readonly draw: (container: HTMLElement) => void) {
		super();
	}
	override display(): void {
		this.draw(this.containerEl);
	}
}

export class PluginSettingTab extends SettingTab {
	constructor(
		app: App,
		public plugin?: Plugin,
	) {
		super(app);
	}
	override getControlValue(key: string): unknown {
		return (this.plugin?.settings as Record<string, unknown> | undefined)?.[key];
	}
	override setControlValue(key: string, value: unknown): void | Promise<void> {
		if (!this.plugin?.settings) return;
		const settings = this.plugin.settings as Record<string, unknown>;
		settings[key] = value;
		return this.plugin.saveData(settings);
	}
}
export class WorkspaceLeaf {
	view: unknown;
	getViewState(): { state: Record<string, unknown> } {
		return { state: {} };
	}
	setViewState(): void {}
	openFile(): void {}
	detach(): void {}
}

export class View extends Component {
	leaf?: WorkspaceLeaf | undefined;
	constructor(leaf?: WorkspaceLeaf) {
		super();
		this.leaf = leaf;
	}
	getViewType(): string {
		return "";
	}
	getDisplayText(): string {
		return "";
	}
	async onOpen(): Promise<void> {}
	async onClose(): Promise<void> {}
}

export class ItemView extends View {
	getIcon(): string {
		return "";
	}
}

export class FileView extends ItemView {
	file?: TFile;
}

export class MarkdownView extends FileView {
	editor = {
		getCursor() {
			return { line: 0, ch: 0 };
		},
		replaceSelection() {},
		setCursor() {},
		getValue() {
			return "";
		},
		setValue() {},
	};
	getMode(): string {
		return "source";
	}
}

/* -------------------------------------------------------------------------- */
/* Modals & suggesters                                                        */
/* -------------------------------------------------------------------------- */

export class Modal {
	app: App;
	containerEl: HTMLElement;
	modalEl: HTMLElement;
	contentEl: HTMLElement;
	titleEl: HTMLElement;

	constructor(app: App) {
		this.app = app;
		this.containerEl = div("modal-container");
		this.modalEl = div("modal");
		this.titleEl = div("modal-title");
		this.contentEl = div("modal-content");
		const header = div("modal-header");
		header.append(this.titleEl);
		this.modalEl.append(header);
		this.modalEl.appendChild(this.contentEl);
		this.containerEl.appendChild(this.modalEl);
	}

	// Attach to the document on open (not in the constructor) and detach on
	// close, so lifecycle tests observe the modal entering and leaving the DOM.
	open(): void {
		document.body.appendChild(this.containerEl);
		this.onOpen();
	}

	close(): void {
		this.onClose();
		this.containerEl.remove();
	}

	setTitle(title: string): this {
		this.titleEl.textContent = title;
		return this;
	}

	// Real Obsidian defines no-op lifecycle hooks so subclasses may call
	// super.onOpen()/super.onClose().
	onOpen(): void {}
	onClose(): void {}
}

export class ConfirmationButton extends ButtonComponent {
	private handler?: (evt: MouseEvent) => unknown;
	static create(modal: ConfirmationModal): ConfirmationButton {
		return new ConfirmationButton(modal);
	}
	private constructor(private readonly modal: ConfirmationModal) {
		super(modal.buttonContainerEl);
		this.buttonEl.addEventListener("click", async (evt) => {
			if (!this.handler || !(await this.handler(evt))) this.modal.close();
		});
	}
	override onClick(handler: (evt: MouseEvent) => unknown): this {
		this.handler = handler;
		return this;
	}
	setInitialFocus(): this {
		this.modal.initialFocus = this.buttonEl;
		return this;
	}
	setSecondary(): this {
		this.buttonEl.classList.add("mod-secondary");
		return this;
	}
	setCancel(): this {
		this.buttonEl.classList.add("mod-cancel");
		return this;
	}
}

export class ConfirmationModal extends Modal {
	buttonContainerEl = div("modal-button-container");
	initialFocus?: HTMLButtonElement;
	constructor(app: App) {
		super(app);
		const close = div("modal-header-button mod-raised clickable-icon");
		setIcon(close, "x");
		close.addEventListener("click", () => this.close());
		this.modalEl.prepend(close);
		this.modalEl.append(this.buttonContainerEl);
	}
	addClass(cls: string): this {
		this.modalEl.classList.add(cls);
		return this;
	}
	addCheckbox(label: string, cb: (value: boolean) => unknown): this {
		const wrapper = document.createElement("label");
		wrapper.className = "mod-checkbox";
		const input = document.createElement("input");
		input.type = "checkbox";
		input.tabIndex = -1;
		input.addEventListener("change", () => cb(input.checked));
		wrapper.append(input, label);
		this.buttonContainerEl.append(wrapper);
		return this;
	}
	addButton(cb: (btn: ConfirmationButton) => unknown): this {
		cb(ConfirmationButton.create(this));
		return this;
	}
	addCancelButton(text = "Cancel"): this {
		return this.addButton((b) => b.setButtonText(text).setCancel());
	}
	override open(): void {
		super.open();
		(this.initialFocus ?? this.buttonContainerEl.querySelector("button"))?.focus();
	}
}

export interface FuzzyMatch<T> {
	item: T;
	match: { score: number; matches: Array<[number, number]> };
}

export class SuggestModal<T = unknown> extends Modal {
	inputEl: HTMLInputElement;
	resultContainerEl: HTMLElement;
	limit = 0;
	emptyStateText = "";
	chooser: { values: Array<FuzzyMatch<T>>; selectedItem: number };

	constructor(app: App) {
		super(app);
		this.inputEl = document.createElement("input");
		this.resultContainerEl = document.createElement("div");
		this.modalEl.appendChild(this.inputEl);
		this.modalEl.appendChild(this.resultContainerEl);
		this.chooser = { values: [], selectedItem: 0 };
	}

	setPlaceholder(placeholder: string): void {
		this.inputEl.placeholder = placeholder;
	}

	setInstructions(): void {}

	getSuggestions(_query: string): Array<FuzzyMatch<T>> {
		return [];
	}

	renderSuggestion(_value: FuzzyMatch<T>, _el: HTMLElement): void {}

	onChooseSuggestion(_value: FuzzyMatch<T>, _evt: MouseEvent | KeyboardEvent): void {}

	selectSuggestion(value: FuzzyMatch<T>, evt: MouseEvent | KeyboardEvent): void {
		this.onChooseSuggestion(value, evt);
	}
}

export class FuzzySuggestModal<T = unknown> extends SuggestModal<T> {
	getItems(): T[] {
		return [];
	}

	getItemText(_item: T): string {
		return "";
	}

	onChooseItem(_item: T, _evt?: MouseEvent | KeyboardEvent): void {}

	// Graded scoring standing in for Obsidian's fuzzy matcher: exact match beats
	// prefix beats substring. An empty query keeps every item (score 0). This is
	// NOT subsequence fuzzy matching; assert real ranking in live e2e tests.
	override getSuggestions(query: string): Array<FuzzyMatch<T>> {
		const normalizedQuery = query.toLowerCase();

		const suggestions = this.getItems()
			.map((item) => {
				const text = this.getItemText(item);
				const lowerText = text.toLowerCase();

				let score = -Infinity;
				if (!normalizedQuery) score = 0;
				else if (lowerText === normalizedQuery) score = 3;
				else if (lowerText.startsWith(normalizedQuery)) score = 2;
				else if (lowerText.includes(normalizedQuery)) score = 1;

				return { item, match: { score, matches: [] as Array<[number, number]> } };
			})
			.filter((suggestion) => (normalizedQuery ? suggestion.match.score > -Infinity : true))
			.sort((a, b) => b.match.score - a.match.score);

		this.chooser.values = suggestions;
		this.chooser.selectedItem = 0;
		return suggestions;
	}

	override renderSuggestion(value: FuzzyMatch<T>, el: HTMLElement): void {
		el.textContent = this.getItemText(value.item);
	}

	override onChooseSuggestion(value: FuzzyMatch<T>, evt: MouseEvent | KeyboardEvent): void {
		this.onChooseItem(value.item, evt);
	}
}

export class AbstractInputSuggest<T = unknown> {
	app: App;
	inputEl: HTMLInputElement;

	constructor(app: App, inputEl: HTMLInputElement) {
		this.app = app;
		this.inputEl = inputEl;
	}

	getSuggestions(_query: string): T[] | Promise<T[]> {
		return [];
	}

	renderSuggestion(_value: T, _el: HTMLElement): void {}

	selectSuggestion(_value: T): void {}

	onSelect(_cb: (value: T, evt: MouseEvent | KeyboardEvent) => void): this {
		return this;
	}

	setValue(_value: string): void {}

	close(): void {}
}

/* -------------------------------------------------------------------------- */
/* Notice, Scope, Menu                                                        */
/* -------------------------------------------------------------------------- */

export class Notice {
	// Records every Notice constructed. quickadd asserts against the instances;
	// metaedit asserts against the flattened `messages`. reset() clears both
	// between tests.
	static instances: Notice[] = [];

	static get messages(): string[] {
		return Notice.instances.map((instance) => instance.message);
	}

	static reset(): void {
		Notice.instances.length = 0;
	}

	message: string;
	timeout?: number | undefined;
	noticeEl?: HTMLElement;
	containerEl?: HTMLElement;
	messageEl?: HTMLElement;

	// DOM nodes are built only when a document exists, so node-environment tests
	// (metaedit) can construct a Notice while jsdom tests still get messageEl.
	constructor(message?: string | DocumentFragment, timeout?: number) {
		this.message = typeof message === "string" ? message : (message?.textContent ?? "");
		this.timeout = timeout;
		if (typeof document !== "undefined") {
			this.containerEl = document.createElement("div");
			this.messageEl = document.createElement("div");
			this.noticeEl = this.messageEl;
			this.containerEl.appendChild(this.messageEl);
			this.messageEl.textContent = this.message;
		}
		Notice.instances.push(this);
	}

	setMessage(message: string | DocumentFragment): this {
		this.message = typeof message === "string" ? message : (message.textContent ?? "");
		if (this.messageEl) this.messageEl.textContent = this.message;
		return this;
	}

	hide(): void {}
}

export class Scope {
	callbacks = new Map<string, (event: unknown) => unknown>();

	register(_hotkeys: unknown, key: unknown, callback?: (event: unknown) => unknown): void {
		if (typeof key === "string" && typeof callback === "function") {
			this.callbacks.set(key, callback);
		} else if (typeof key === "function") {
			this.callbacks.set("", key as (event: unknown) => unknown);
		}
	}

	unregister(): void {}

	trigger(key: string, event: unknown = { isComposing: false }): unknown {
		return this.callbacks.get(key)?.(event);
	}
}

export class MenuItem {
	title = "";
	icon = "";
	disabled = false;
	clickHandler: (() => void) | null = null;

	setTitle(title: string): this {
		this.title = title;
		return this;
	}
	setIcon(icon: string): this {
		this.icon = icon;
		return this;
	}
	setDisabled(disabled: boolean): this {
		this.disabled = disabled;
		return this;
	}
	setChecked(): this {
		return this;
	}
	setSection(): this {
		return this;
	}
	onClick(handler: () => void): this {
		this.clickHandler = handler;
		return this;
	}
}

export class Menu {
	// Records how the menu was shown so tests can assert the keyboard vs mouse path.
	static lastShown: Menu | null = null;
	items: MenuItem[] = [];
	shownAt: { type: "mouse" | "position"; detail: unknown } | null = null;

	addItem(cb: (item: MenuItem) => void): this {
		const item = new MenuItem();
		cb(item);
		this.items.push(item);
		return this;
	}
	addSeparator(): this {
		return this;
	}
	showAtMouseEvent(evt: MouseEvent): this {
		this.shownAt = { type: "mouse", detail: evt };
		Menu.lastShown = this;
		return this;
	}
	showAtPosition(pos: { x: number; y: number }): this {
		this.shownAt = { type: "position", detail: pos };
		Menu.lastShown = this;
		return this;
	}
	hide(): this {
		return this;
	}
}

/* -------------------------------------------------------------------------- */
/* Rendering & networking                                                     */
/* -------------------------------------------------------------------------- */

export const MarkdownRenderer = {
	async render(
		_app: unknown,
		source: string,
		el: HTMLElement,
		sourcePath: string,
		component: unknown,
	): Promise<void> {
		await MarkdownRenderer.renderMarkdown(source, el, sourcePath, component);
	},

	// Renders **bold** spans only; everything else is emitted as text. Enough to
	// assert that bold markup produced <strong> nodes.
	async renderMarkdown(
		source: string,
		el: HTMLElement,
		_sourcePath: string,
		_component: unknown,
	): Promise<void> {
		el.replaceChildren();
		const strongPattern = /\*\*([^*]+)\*\*/g;
		let cursor = 0;
		let match: RegExpExecArray | null;

		while ((match = strongPattern.exec(source)) !== null) {
			if (match.index > cursor) {
				el.appendChild(document.createTextNode(source.slice(cursor, match.index)));
			}
			const strong = document.createElement("strong");
			strong.textContent = match[1] ?? "";
			el.appendChild(strong);
			cursor = match.index + match[0].length;
		}

		if (cursor < source.length) {
			el.appendChild(document.createTextNode(source.slice(cursor)));
		}
	},
};

export const htmlToMarkdown = (html: string): string => html;

export interface RequestUrlParam {
	url: string;
	method?: string;
	headers?: Record<string, string>;
	body?: string | ArrayBuffer;
	throw?: boolean;
}

export interface RequestUrlResponse {
	status: number;
	headers: Record<string, string>;
	arrayBuffer: ArrayBuffer;
	text: string;
	readonly json: unknown;
}

// fetch-backed, with the faithful RequestUrlResponse shape: `json` is a lazily
// evaluated PROPERTY (getter over the already-read body), not a method, matching
// the real API so `response.json` works and `vi.mock` overrides stay realistic.
export async function requestUrl(request: string | RequestUrlParam): Promise<RequestUrlResponse> {
	const {
		url,
		throw: throwOnError,
		...init
	} = typeof request === "string" ? { url: request } : request;
	const response = await fetch(url, init);
	const headers = Object.fromEntries(response.headers);
	if (response.status >= 400 && throwOnError !== false) {
		throw Object.assign(new Error(`Request failed, status ${response.status}`), {
			status: response.status,
			headers,
		});
	}

	const arrayBuffer = await response.arrayBuffer();
	const text = new TextDecoder().decode(arrayBuffer);

	return {
		status: response.status,
		headers,
		arrayBuffer,
		text,
		get json() {
			return JSON.parse(text);
		},
	};
}

/* -------------------------------------------------------------------------- */
/* Pure helpers                                                               */
/* -------------------------------------------------------------------------- */

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
	return Buffer.from(buffer).toString("base64");
}

// Returns the path portion of a link, dropping the `#heading`/`#^block` subpath.
export function getLinkpath(linktext: string): string {
	const hashIndex = linktext.indexOf("#");
	return hashIndex === -1 ? linktext : linktext.slice(0, hashIndex);
}

export interface FrontMatterInfo {
	exists: boolean;
	frontmatter: string;
	from: number;
	to: number;
	contentStart: number;
}

// The opening `---` must be at offset 0 and the block closes with a `---` line.
// `frontmatter` is the text between the fences. Handles a closing fence at EOF
// without a trailing newline.
export function getFrontMatterInfo(content: string): FrontMatterInfo {
	const none: FrontMatterInfo = {
		exists: false,
		frontmatter: "",
		from: 0,
		to: 0,
		contentStart: 0,
	};

	const open = /^---(\r?\n)/.exec(content);
	if (!open) return none;
	const from = open[0].length;

	const close = /---(\r?\n|$)/g;
	close.lastIndex = from;
	let match = close.exec(content);
	while (match && content.charAt(match.index - 1) !== "\n") {
		match = close.exec(content);
	}
	if (!match) return none;

	return {
		exists: true,
		frontmatter: content.slice(from, match.index),
		from,
		to: match.index,
		contentStart: close.lastIndex,
	};
}

// Minimal YAML: flat `key: value` pairs with scalar values, inline arrays
// ([a, b]), simple block lists, quoted strings, numbers, booleans and null.
// NOT a full parser -- assert real YAML semantics in live e2e tests.
export function parseYaml(yaml: string): Record<string, unknown> {
	const result: Record<string, unknown> = {};
	const lines = yaml.split(/\r?\n/);
	let currentKey: string | null = null;

	const parseScalar = (raw: string): unknown => {
		const value = raw.trim();
		if (value === "") return null;
		if (value === "true") return true;
		if (value === "false") return false;
		if (value === "null" || value === "~") return null;
		if (/^-?\d+(\.\d+)?$/.test(value)) return Number(value);
		if (/^\[.*\]$/.test(value)) {
			const inner = value.slice(1, -1).trim();
			return inner === "" ? [] : inner.split(",").map((item) => parseScalar(item));
		}
		if (/^(['"]).*\1$/.test(value)) return value.slice(1, -1);
		return value;
	};

	for (const line of lines) {
		if (!line.trim() || line.trim().startsWith("#")) continue;

		const listMatch = /^\s+-\s*(.*)$/.exec(line);
		if (listMatch && currentKey) {
			if (!Array.isArray(result[currentKey])) result[currentKey] = [];
			(result[currentKey] as unknown[]).push(parseScalar(listMatch[1] ?? ""));
			continue;
		}

		const kvMatch = /^([^:\s][^:]*):\s*(.*)$/.exec(line);
		if (kvMatch) {
			const key = (kvMatch[1] ?? "").trim();
			currentKey = key;
			result[key] = (kvMatch[2] ?? "").trim() === "" ? null : parseScalar(kvMatch[2] ?? "");
		}
	}

	return result;
}

/* -------------------------------------------------------------------------- */
/* DOM helpers usable without the jsdom setup                                 */
/* -------------------------------------------------------------------------- */

// Replaces the element's existing icon with a single <svg data-icon="...">.
// Does NOT clear textContent, so surrounding labels survive an icon swap.
export function setIcon(parent: HTMLElement, iconId: string): void {
	const existing = parent.querySelector("svg");
	if (existing) existing.remove();
	const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
	svg.setAttribute("data-icon", iconId);
	parent.appendChild(svg);
}

// Reflects the tooltip into aria-label so it stays assertable; clears it when empty.
export function setTooltip(el: HTMLElement, tooltip: string): void {
	if (tooltip) el.setAttribute("aria-label", tooltip);
	else el.removeAttribute("aria-label");
}

/* -------------------------------------------------------------------------- */
/* Timing & search                                                            */
/* -------------------------------------------------------------------------- */

export interface Debounced<T extends (...args: never[]) => unknown> {
	(...args: Parameters<T>): Debounced<T>;
	cancel(): Debounced<T>;
	run(): ReturnType<T> | undefined;
}

export function debounce<Args extends unknown[], Result>(
	fn: (...args: Args) => Result,
	timeout = 0,
	resetTimer = false,
): Debounced<(...args: Args) => Result> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	let pending: Args | undefined;

	function debounced(...args: Args) {
		pending = args;
		if (timer === undefined || resetTimer) {
			clearTimeout(timer);
			timer = setTimeout(debounced.run, timeout);
		}
		return debounced;
	}

	debounced.cancel = () => {
		clearTimeout(timer);
		timer = undefined;
		pending = undefined;
		return debounced;
	};

	debounced.run = () => {
		const args = pending;
		debounced.cancel();
		if (args) return fn(...args);
	};

	return debounced;
}

// Substring (NOT subsequence) matcher standing in for Obsidian's fuzzy search.
// Returns a SearchResult-like object when the query is a case-insensitive
// substring of the text, else null. Scores are always 0; the single match range
// covers the first hit. Do NOT assert graded fuzzy scores against this.
export function prepareFuzzySearch(
	query: string,
): (text: string) => { score: number; matches: Array<[number, number]> } | null {
	const q = query.toLowerCase();
	return (text: string) => {
		if (q.length === 0) return { score: 0, matches: [] };
		const idx = text.toLowerCase().indexOf(q);
		return idx >= 0 ? { score: 0, matches: [[idx, idx + q.length]] } : null;
	};
}

/* -------------------------------------------------------------------------- */
/* Platform & filesystem                                                      */
/* -------------------------------------------------------------------------- */

// Mutable so a test can simulate a different OS (e.g. set isMacOS false,
// isLinux true). Defaults to a desktop macOS profile.
export const Platform = {
	isDesktop: true,
	isMobile: false,
	isDesktopApp: true,
	isMobileApp: false,
	isPhone: false,
	isTablet: false,
	isWin: false,
	isMacOS: true,
	isLinux: false,
	isIosApp: false,
	isAndroidApp: false,
	isSafari: false,
};

export async function loadPixi(): Promise<any> {
	const host = (typeof window === "undefined" ? globalThis : window) as typeof globalThis & {
		PIXI?: unknown;
	};
	return (host.PIXI ??= {});
}
export type FrontmatterValue =
	| string
	| number
	| boolean
	| undefined
	| null
	| { [key: string]: FrontmatterValue }
	| FrontmatterValue[];
export type BasesConfigFileFilter =
	| string
	| { and: BasesConfigFileFilter[] }
	| { or: BasesConfigFileFilter[] }
	| { not: BasesConfigFileFilter[] };
export interface BasesConfigFileView {
	type: string;
	name: string;
	filters?: BasesConfigFileFilter;
	groupBy?: object;
	groupOrder?: FrontmatterValue[];
	order?: string[];
	summaries?: Record<string, string>;
}

/* -------------------------------------------------------------------------- */
/* Default export mirror                                                      */
/* -------------------------------------------------------------------------- */

export default {
	SettingTab,
	ConfirmationButton,
	ConfirmationModal,
	DisplayValueComponent,
	Events,
	SecretStorage,
	Workspace,
	Vault,
	FileManager,
	TExternalFile,
	loadPixi,
	moment,
	BaseComponent,
	Component,
	ButtonComponent,
	ToggleComponent,
	DropdownComponent,
	SliderComponent,
	TextComponent,
	TextAreaComponent,
	SecretComponent,
	Setting,
	SettingGroup,
	SettingPage,
	ExtraButtonComponent,
	SearchComponent,
	App,
	Plugin,
	PluginSettingTab,
	TAbstractFile,
	TFile,
	TFolder,
	WorkspaceLeaf,
	View,
	ItemView,
	FileView,
	MarkdownView,
	Modal,
	SuggestModal,
	FuzzySuggestModal,
	AbstractInputSuggest,
	Notice,
	Scope,
	Menu,
	MenuItem,
	MarkdownRenderer,
	htmlToMarkdown,
	requestUrl,
	arrayBufferToBase64,
	normalizePath,
	getLinkpath,
	getFrontMatterInfo,
	parseYaml,
	setIcon,
	setTooltip,
	debounce,
	prepareFuzzySearch,
	Platform,
	FileSystemAdapter,
};
