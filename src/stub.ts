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

import { unsupported } from "./unsupported.js";
import type * as Obsidian from "obsidian";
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
import { getFrontMatterInfo, parseYaml } from "./frontmatter.js";
import { createMoment, type MomentFactory } from "./moment.js";

export { getFrontMatterInfo, parseYaml };
export * from "./events.js";
export * from "./vault.js";
export type {
	BasesConfigFileFilter,
	BasesConfigFileView,
	CliData,
	CliFlag,
	CliFlags,
	CliHandler,
	FrontMatterInfo,
	FrontmatterValue,
	FuzzyMatch,
	PluginManifest,
	RequestUrlParam,
	RequestUrlResponse,
	RequestUrlResponsePromise,
	SettingControlBase,
	SettingSecretControl,
	SettingToggleControl,
	SettingTextControl,
	SettingTextAreaControl,
	SettingDropdownControl,
	SettingSliderControl,
	SettingNumberControl,
	SettingColorControl,
	SettingFileControl,
	SettingFolderControl,
	SettingControl,
	SettingDefinitionBase,
	SettingDefinitionControl,
	SettingDefinitionAction,
	SettingDefinitionRender,
	SettingDefinitionEmpty,
	SettingDefinition,
	SettingDefinitionPage,
	SettingGroupItem,
	SettingDefinitionGroup,
	SettingDefinitionAddItem,
	SettingDefinitionList,
	SettingDefinitionItem,
} from "obsidian";

// Re-exported so consumers get `import { moment } from "obsidian"`. The setup
// entry installs the same factory on `window.moment`; this export does NOT.
export const moment: MomentFactory = createMoment;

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
	app?: Obsidian.App;
	private cleanups: (() => unknown)[] = [];
	private readonly children = new Set<Obsidian.Component>();
	private loaded = false;
	load(): void {
		if (this.loaded) return;
		this.loaded = true;
		for (const child of this.children) child.load();
		this.onload();
	}
	onload(): void {}
	unload(): void {
		if (this.loaded) {
			this.loaded = false;
			this.onunload();
		}
		for (const child of this.children) child.unload();
		this.children.clear();
		for (const cleanup of this.cleanups.splice(0).reverse()) cleanup();
	}
	onunload(): void {}
	addChild<T extends Obsidian.Component>(child: T): T {
		if (!this.children.has(child)) {
			this.children.add(child);
			if (this.loaded) child.load();
		}
		return child;
	}
	removeChild<T extends Obsidian.Component>(child: T): T {
		if (this.children.delete(child)) child.unload();
		return child;
	}
	register(cb: Parameters<Obsidian.Component["register"]>[0]): void {
		this.cleanups.push(cb);
	}
	registerEvent(ref: Obsidian.EventRef): void {
		const event = ref as EventRef;
		this.register(() => event.e.offref(event));
	}
	registerDomEvent: Obsidian.Component["registerDomEvent"] = (
		el: EventTarget,
		type: string,
		callback: (event: never) => unknown,
		options?: boolean | AddEventListenerOptions,
	) => {
		const listener = callback as EventListener;
		el.addEventListener(type, listener, options);
		this.register(() => el.removeEventListener(type, listener, options));
	};
	registerInterval(id: number): number {
		this.register(() => {
			if (typeof window !== "undefined") window.clearInterval(id);
			else clearInterval(id);
		});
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

abstract class ValueComponent<T> extends BaseComponent {
	abstract getValue(): T;
	abstract setValue(value: T): this;
	registerOptionListener(listeners: Record<string, (value?: T) => T>, key: string): this {
		listeners[key] = (value) => {
			if (value !== undefined) this.setValue(value);
			return this.getValue();
		};
		return this;
	}
}
export class ToggleComponent extends ValueComponent<boolean> {
	onClick() {
		this.toggleEl.click();
	}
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

export class DropdownComponent extends ValueComponent<string> {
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

export class SliderComponent extends ValueComponent<number> {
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

	private instant = true;
	setInstant(instant: boolean): this {
		this.instant = instant;
		return this;
	}
	setLimits(min: number | null, max: number | null, step: number | "any" = 1): this {
		this.sliderEl.min = min === null ? "" : String(min);
		this.sliderEl.max = max === null ? "" : String(max);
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
		this.sliderEl.addEventListener("input", () => {
			if (this.instant) cb(this.getValue());
		});
		this.sliderEl.addEventListener("change", () => {
			if (!this.instant) cb(this.getValue());
		});
		return this;
	}
}

export class TextComponent extends ValueComponent<string> {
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
	onChanged(): void {
		this.inputEl.dispatchEvent(new Event("input", { bubbles: true }));
	}
}

export class TextAreaComponent extends ValueComponent<string> {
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
	onChanged(): void {
		this.inputEl.dispatchEvent(new Event("input", { bubbles: true }));
	}
}

export class SecretComponent extends BaseComponent {
	// Preserve the kit's input for tests to simulate selecting a key.
	inputEl = document.createElement("input");
	private valueEl = div("setting-secret-value");
	private button = document.createElement("button");
	private change?: (value: string | null) => unknown;

	constructor(
		private readonly app: Obsidian.App,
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
	clear(): this {
		this.components.length = 0;
		this.controlEl.replaceChildren();
		return this;
	}
	addMomentFormat(_cb: Parameters<Obsidian.Setting["addMomentFormat"]>[0]): this {
		throw new Error("Moment format controls are unsupported");
	}
	addColorPicker(_cb: Parameters<Obsidian.Setting["addColorPicker"]>[0]): this {
		throw new Error("Color picker controls are unsupported");
	}
	addProgressBar(_cb: Parameters<Obsidian.Setting["addProgressBar"]>[0]): this {
		throw new Error("Progress bars are unsupported");
	}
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

export class Workspace extends Events {
	declare leftSplit: Obsidian.Workspace["leftSplit"];
	declare rightSplit: Obsidian.Workspace["rightSplit"];
	declare leftRibbon: Obsidian.Workspace["leftRibbon"];
	declare rightRibbon: Obsidian.Workspace["rightRibbon"];
	declare rootSplit: Obsidian.Workspace["rootSplit"];
	declare containerEl: Obsidian.Workspace["containerEl"];
	declare requestSaveLayout: Obsidian.Workspace["requestSaveLayout"];
	changeLayout: Obsidian.Workspace["changeLayout"] = unsupported("Workspace.changeLayout");
	getLayout: Obsidian.Workspace["getLayout"] = unsupported("Workspace.getLayout");
	createLeafInParent: Obsidian.Workspace["createLeafInParent"] = unsupported(
		"Workspace.createLeafInParent",
	);
	createLeafBySplit: Obsidian.Workspace["createLeafBySplit"] = unsupported(
		"Workspace.createLeafBySplit",
	);
	splitActiveLeaf: Obsidian.Workspace["splitActiveLeaf"] = unsupported("Workspace.splitActiveLeaf");
	duplicateLeaf: Obsidian.Workspace["duplicateLeaf"] = unsupported("Workspace.duplicateLeaf");
	getUnpinnedLeaf: Obsidian.Workspace["getUnpinnedLeaf"] = unsupported("Workspace.getUnpinnedLeaf");
	moveLeafToPopout: Obsidian.Workspace["moveLeafToPopout"] = unsupported(
		"Workspace.moveLeafToPopout",
	);
	openPopoutLeaf: Obsidian.Workspace["openPopoutLeaf"] = unsupported("Workspace.openPopoutLeaf");
	openLinkText: Obsidian.Workspace["openLinkText"] = unsupported("Workspace.openLinkText");
	getLeafById: Obsidian.Workspace["getLeafById"] = unsupported("Workspace.getLeafById");
	getGroupLeaves: Obsidian.Workspace["getGroupLeaves"] = unsupported("Workspace.getGroupLeaves");
	getMostRecentLeaf: Obsidian.Workspace["getMostRecentLeaf"] = unsupported(
		"Workspace.getMostRecentLeaf",
	);
	getLeftLeaf: Obsidian.Workspace["getLeftLeaf"] = unsupported("Workspace.getLeftLeaf");
	getRightLeaf: Obsidian.Workspace["getRightLeaf"] = unsupported("Workspace.getRightLeaf");
	ensureSideLeaf: Obsidian.Workspace["ensureSideLeaf"] = unsupported("Workspace.ensureSideLeaf");
	iterateAllLeaves: Obsidian.Workspace["iterateAllLeaves"] = unsupported(
		"Workspace.iterateAllLeaves",
	);
	detachLeavesOfType: Obsidian.Workspace["detachLeavesOfType"] = unsupported(
		"Workspace.detachLeavesOfType",
	);
	revealLeaf: Obsidian.Workspace["revealLeaf"] = unsupported("Workspace.revealLeaf");
	updateOptions: Obsidian.Workspace["updateOptions"] = unsupported("Workspace.updateOptions");
	handleLinkContextMenu: Obsidian.Workspace["handleLinkContextMenu"] = unsupported(
		"Workspace.handleLinkContextMenu",
	);
	activeLeaf: Obsidian.WorkspaceLeaf | null = null;
	activeEditor: Obsidian.MarkdownFileInfo | null = null;
	layoutReady = true;
	onLayoutReady(callback: () => unknown) {
		callback();
	}

	declare on: Obsidian.Workspace["on"] & Events["on"];
	getActiveViewOfType = () => null;
	getActiveFile = () => null;
	getLeaf = () => new WorkspaceLeaf();
	getLeavesOfType = () => [];
	setActiveLeaf: Obsidian.Workspace["setActiveLeaf"] = (leaf) => {
		this.activeLeaf = leaf;
	};
	iterateRootLeaves = () => {};
	getLastOpenFiles = () => [];
}

class Commands {
	commands: Record<string, Obsidian.Command> = Object.create(null);
	editorCommands = {};
	findCommand(id: string) {
		return this.commands[id];
	}
	executeCommandById(id: string): boolean {
		const command = this.findCommand(id);
		if (command?.checkCallback) return command.checkCallback(false) === true;
		if (!command?.callback) return false;
		command.callback();
		return true;
	}
}
class MetadataCache extends Events {
	declare on: Obsidian.MetadataCache["on"] & Events["on"];
	resolvedLinks: Obsidian.MetadataCache["resolvedLinks"] = {};
	unresolvedLinks: Obsidian.MetadataCache["unresolvedLinks"] = {};
	constructor(private app: App) {
		super();
	}
	getFileCache(file: Obsidian.TFile) {
		return this.getCache(file.path);
	}
	getCache(path: string) {
		return this.app.fileManager.cacheFor(path);
	}
	isUserIgnored() {
		return false;
	}
	getFirstLinkpathDest(path: string) {
		const { vault } = this.app;
		return vault.getFileByPath(path) ?? vault.getFileByPath(path + ".md");
	}
	fileToLinktext(file: { basename?: string } | null) {
		return file?.basename ?? "";
	}
}

export class App {
	lastEvent = null;
	renderContext = { hoverPopover: null };
	isDarkMode() {
		return typeof document !== "undefined" && document.body.classList.contains("theme-dark");
	}
	private localStorage = new Map<string, unknown>();
	loadLocalStorage(key: string) {
		return this.localStorage.get(key) ?? null;
	}
	saveLocalStorage(key: string, value: unknown) {
		if (value === null) this.localStorage.delete(key);
		else this.localStorage.set(key, value);
	}
	readonly cliHandlers = new Map<
		string,
		{ description: string; flags: Obsidian.CliFlags | null; handler: Obsidian.CliHandler }
	>();
	secretStorage = new SecretStorage();
	workspace = new Workspace();
	vault = new Vault();
	fileManager = new FileManager(this.vault);
	metadataCache = new MetadataCache(this);
	commands = new Commands();
	private scopes: Obsidian.Scope[] = [];
	keymap = {
		pushScope: (scope: Obsidian.Scope) => this.scopes.push(scope),
		popScope: (scope: Obsidian.Scope) => {
			const index = this.scopes.lastIndexOf(scope);
			if (index >= 0) this.scopes.splice(index, 1);
		},
	};
	scope: Scope = new Scope();
	plugins: Record<string, unknown> = {
		plugins: {},
		getPlugin: () => null,
		enabledPlugins: new Set<string>(),
	};
}

export class Plugin extends Component {
	registerView: Obsidian.Plugin["registerView"] = unsupported("Plugin.registerView");
	registerHoverLinkSource: Obsidian.Plugin["registerHoverLinkSource"] = unsupported(
		"Plugin.registerHoverLinkSource",
	);
	registerExtensions: Obsidian.Plugin["registerExtensions"] = unsupported(
		"Plugin.registerExtensions",
	);
	registerPropertyType: Obsidian.Plugin["registerPropertyType"] = unsupported(
		"Plugin.registerPropertyType",
	);
	registerMarkdownPostProcessor: Obsidian.Plugin["registerMarkdownPostProcessor"] = unsupported(
		"Plugin.registerMarkdownPostProcessor",
	);
	registerMarkdownCodeBlockProcessor: Obsidian.Plugin["registerMarkdownCodeBlockProcessor"] =
		unsupported("Plugin.registerMarkdownCodeBlockProcessor");
	registerBasesView: Obsidian.Plugin["registerBasesView"] = unsupported("Plugin.registerBasesView");
	registerEditorExtension: Obsidian.Plugin["registerEditorExtension"] = unsupported(
		"Plugin.registerEditorExtension",
	);
	registerObsidianProtocolHandler: Obsidian.Plugin["registerObsidianProtocolHandler"] = unsupported(
		"Plugin.registerObsidianProtocolHandler",
	);
	registerEditorSuggest: Obsidian.Plugin["registerEditorSuggest"] = unsupported(
		"Plugin.registerEditorSuggest",
	);
	onUserEnable(): void {}
	override app: App;
	manifest: Obsidian.PluginManifest;

	constructor(app?: Obsidian.App, manifest?: Partial<Obsidian.PluginManifest>);
	constructor(app?: App, manifest?: Partial<Obsidian.PluginManifest>) {
		super();
		this.app = app ?? new App();
		this.manifest = {
			id: "",
			name: "",
			version: "0.0.0",
			minAppVersion: "0.0.0",
			dir: "",
			author: "",
			description: "",
			...manifest,
		};
	}

	addRibbonIcon(
		icon?: string,
		title?: string,
		callback?: (evt: MouseEvent) => unknown,
	): HTMLElement;
	addRibbonIcon(
		icon?: string,
		title?: string,
		callback?: (evt: MouseEvent) => unknown,
	): HTMLElement | { addClass(): void; setAttr(): void } {
		if (typeof document !== "undefined") {
			const element = div("side-dock-ribbon-action");
			if (icon) setIcon(element, icon);
			if (title) setTooltip(element, title);
			if (callback) this.registerDomEvent(element, "click", callback);
			return element;
		}
		return { addClass() {}, setAttr() {} };
	}
	addStatusBarItem(): HTMLElement;
	addStatusBarItem(): HTMLElement | Record<string, never> {
		if (typeof document !== "undefined") return document.createElement("div");
		return {};
	}
	addCommand(command: Obsidian.Command): Obsidian.Command {
		const id = this.commandId(command.id);
		const entry = { ...command, id };
		const registry = this.app.commands.commands;
		registry[id] = entry;
		this.register(() => {
			if (registry[id] === entry) delete registry[id];
		});
		return entry;
	}
	private commandId(id: string) {
		return this.manifest.id ? this.manifest.id + ":" + id : id;
	}
	removeCommand(id: string) {
		delete this.app.commands.commands[this.commandId(id)];
	}
	settings?: unknown;
	readonly settingTabs: PluginSettingTab[] = [];
	addSettingTab(tab: Obsidian.PluginSettingTab): void;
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
		flags: Obsidian.CliFlags | null,
		handler: Obsidian.CliHandler,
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
	settingItems: Obsidian.SettingDefinitionItem[] = [];
	private visible = false;
	private readonly cleanups: (() => void)[] = [];
	private readonly refreshers: (() => void)[] = [];
	private readonly queries = new Map<string, string>();

	constructor(public app: App = new App()) {}
	getSettingDefinitions(): Obsidian.SettingDefinitionItem[] {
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
	private renderItems(container: HTMLElement, items: Obsidian.SettingDefinitionItem[]) {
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
		def: Obsidian.SettingDefinitionList | Obsidian.SettingDefinitionGroup,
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
		const list = def.type === "list" ? (def as Obsidian.SettingDefinitionList) : undefined;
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
	private renderRow(group: SettingGroup, item: Obsidian.SettingGroupItem, index: number) {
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
	private openPage(item: Obsidian.SettingDefinitionPage) {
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
	private renderControl(row: Setting, control: Obsidian.SettingControl) {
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
			case "text":
			case "color":
			case "file":
			case "folder":
				row.addText((c) => {
					if (control.type === "color") c.inputEl.type = "color";
					else c.setPlaceholder(control.placeholder ?? "");
					c.setValue(text).onChange(apply);
				});
				break;
			default:
				throw new Error("Unsupported setting control: " + JSON.stringify(control satisfies never));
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
	constructor(app: Obsidian.App, plugin?: Obsidian.Plugin);
	constructor(
		app: App,
		public plugin?: Obsidian.Plugin,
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
export class WorkspaceLeaf extends Events {
	declare parent: Obsidian.WorkspaceLeaf["parent"];
	declare view: Obsidian.WorkspaceLeaf["view"];
	getRoot: Obsidian.WorkspaceLeaf["getRoot"] = unsupported("WorkspaceLeaf.getRoot");
	getContainer: Obsidian.WorkspaceLeaf["getContainer"] = unsupported("WorkspaceLeaf.getContainer");
	open: Obsidian.WorkspaceLeaf["open"] = unsupported("WorkspaceLeaf.open");
	loadIfDeferred: Obsidian.WorkspaceLeaf["loadIfDeferred"] = unsupported(
		"WorkspaceLeaf.loadIfDeferred",
	);
	getEphemeralState: Obsidian.WorkspaceLeaf["getEphemeralState"] = unsupported(
		"WorkspaceLeaf.getEphemeralState",
	);
	setEphemeralState: Obsidian.WorkspaceLeaf["setEphemeralState"] = unsupported(
		"WorkspaceLeaf.setEphemeralState",
	);
	togglePinned: Obsidian.WorkspaceLeaf["togglePinned"] = unsupported("WorkspaceLeaf.togglePinned");
	setPinned: Obsidian.WorkspaceLeaf["setPinned"] = unsupported("WorkspaceLeaf.setPinned");
	setGroupMember: Obsidian.WorkspaceLeaf["setGroupMember"] = unsupported(
		"WorkspaceLeaf.setGroupMember",
	);
	setGroup: Obsidian.WorkspaceLeaf["setGroup"] = unsupported("WorkspaceLeaf.setGroup");
	getIcon: Obsidian.WorkspaceLeaf["getIcon"] = unsupported("WorkspaceLeaf.getIcon");
	getDisplayText: Obsidian.WorkspaceLeaf["getDisplayText"] = unsupported(
		"WorkspaceLeaf.getDisplayText",
	);
	onResize: Obsidian.WorkspaceLeaf["onResize"] = unsupported("WorkspaceLeaf.onResize");
	declare on: Obsidian.WorkspaceLeaf["on"] & Events["on"];
	hoverPopover = null;
	isDeferred = false;
	getViewState(): Obsidian.ViewState {
		return { type: "empty", state: {} };
	}
	async setViewState(): Promise<void> {}
	async openFile(): Promise<void> {}
	detach(): void {}
}

// The protected hooks are nominal. Inherit their identity from the types-only
// API while implementing the class locally.
// oxlint-disable-next-line typescript/no-unsafe-declaration-merging
export interface View extends Obsidian.View {}
// oxlint-disable-next-line typescript/no-unsafe-declaration-merging
export class View extends Component {
	declare containerEl: Obsidian.View["containerEl"];
	getState: Obsidian.View["getState"] = unsupported("View.getState");
	setState: Obsidian.View["setState"] = unsupported("View.setState");
	getEphemeralState: Obsidian.View["getEphemeralState"] = unsupported("View.getEphemeralState");
	setEphemeralState: Obsidian.View["setEphemeralState"] = unsupported("View.setEphemeralState");
	onResize: Obsidian.View["onResize"] = unsupported("View.onResize");
	onPaneMenu: Obsidian.View["onPaneMenu"] = unsupported("View.onPaneMenu");
	icon = "";
	navigation = false;
	scope = null;
	getIcon() {
		return this.icon;
	}
	override app = new App();
	constructor(public leaf: Obsidian.WorkspaceLeaf = new WorkspaceLeaf()) {
		super();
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
	declare contentEl: Obsidian.ItemView["contentEl"];
	addAction: Obsidian.ItemView["addAction"] = unsupported("ItemView.addAction");

	override getIcon(): string {
		return "";
	}
}
export class FileView extends ItemView {
	onLoadFile: Obsidian.FileView["onLoadFile"] = unsupported("FileView.onLoadFile");
	onUnloadFile: Obsidian.FileView["onUnloadFile"] = unsupported("FileView.onUnloadFile");
	onRename: Obsidian.FileView["onRename"] = unsupported("FileView.onRename");
	canAcceptExtension: Obsidian.FileView["canAcceptExtension"] = unsupported(
		"FileView.canAcceptExtension",
	);
	allowNoFile = false;
	file: Obsidian.TFile | null = null;
}
class Editor {
	refresh: Obsidian.Editor["refresh"] = unsupported("Editor.refresh");
	getLine: Obsidian.Editor["getLine"] = unsupported("Editor.getLine");
	setLine: Obsidian.Editor["setLine"] = unsupported("Editor.setLine");
	lineCount: Obsidian.Editor["lineCount"] = unsupported("Editor.lineCount");
	lastLine: Obsidian.Editor["lastLine"] = unsupported("Editor.lastLine");
	getSelection: Obsidian.Editor["getSelection"] = unsupported("Editor.getSelection");
	somethingSelected: Obsidian.Editor["somethingSelected"] = unsupported("Editor.somethingSelected");
	getRange: Obsidian.Editor["getRange"] = unsupported("Editor.getRange");
	replaceRange: Obsidian.Editor["replaceRange"] = unsupported("Editor.replaceRange");
	listSelections: Obsidian.Editor["listSelections"] = unsupported("Editor.listSelections");
	setSelection: Obsidian.Editor["setSelection"] = unsupported("Editor.setSelection");
	setSelections: Obsidian.Editor["setSelections"] = unsupported("Editor.setSelections");
	focus: Obsidian.Editor["focus"] = unsupported("Editor.focus");
	blur: Obsidian.Editor["blur"] = unsupported("Editor.blur");
	hasFocus: Obsidian.Editor["hasFocus"] = unsupported("Editor.hasFocus");
	getScrollInfo: Obsidian.Editor["getScrollInfo"] = unsupported("Editor.getScrollInfo");
	scrollTo: Obsidian.Editor["scrollTo"] = unsupported("Editor.scrollTo");
	scrollIntoView: Obsidian.Editor["scrollIntoView"] = unsupported("Editor.scrollIntoView");
	undo: Obsidian.Editor["undo"] = unsupported("Editor.undo");
	redo: Obsidian.Editor["redo"] = unsupported("Editor.redo");
	exec: Obsidian.Editor["exec"] = unsupported("Editor.exec");
	transaction: Obsidian.Editor["transaction"] = unsupported("Editor.transaction");
	wordAt: Obsidian.Editor["wordAt"] = unsupported("Editor.wordAt");
	posToOffset: Obsidian.Editor["posToOffset"] = unsupported("Editor.posToOffset");
	offsetToPos: Obsidian.Editor["offsetToPos"] = unsupported("Editor.offsetToPos");
	processLines: Obsidian.Editor["processLines"] = unsupported("Editor.processLines");
	getDoc() {
		return this;
	}
	getCursor() {
		return { line: 0, ch: 0 };
	}
	replaceSelection() {}
	setCursor() {}
	getValue() {
		return "";
	}
	setValue() {}
}
export class MarkdownView extends FileView {
	declare previewMode: Obsidian.MarkdownView["previewMode"];
	declare currentMode: Obsidian.MarkdownView["currentMode"];
	getViewData: Obsidian.MarkdownView["getViewData"] = unsupported("MarkdownView.getViewData");
	clear: Obsidian.MarkdownView["clear"] = unsupported("MarkdownView.clear");
	setViewData: Obsidian.MarkdownView["setViewData"] = unsupported("MarkdownView.setViewData");
	showSearch: Obsidian.MarkdownView["showSearch"] = unsupported("MarkdownView.showSearch");
	requestSave: Obsidian.MarkdownView["requestSave"] = unsupported("MarkdownView.requestSave");
	save: Obsidian.MarkdownView["save"] = unsupported("MarkdownView.save");
	hoverPopover = null;
	data = "";
	editor = new Editor();
	getMode(): Obsidian.MarkdownViewModeType {
		return "source";
	}
}

/* -------------------------------------------------------------------------- */
/* Modals & suggesters                                                        */
/* -------------------------------------------------------------------------- */

export class Modal {
	scope = new Scope();
	shouldRestoreSelection = true;
	private closeCallback?: () => unknown;
	setCloseCallback(callback: () => unknown): this {
		this.closeCallback = callback;
		return this;
	}
	onHistoryBack() {
		this.close();
	}
	setContent(content: string | DocumentFragment): this {
		this.contentEl.replaceChildren(content);
		return this;
	}
	app: Obsidian.App;
	containerEl: HTMLElement;
	modalEl: HTMLElement;
	contentEl: HTMLElement;
	titleEl: HTMLElement;

	constructor(app: Obsidian.App) {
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
		this.closeCallback?.();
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
	private constructor(
		private readonly modal: ConfirmationModal = new ConfirmationModal(new App()),
	) {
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
	constructor(app: Obsidian.App) {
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

export class SuggestModal<T = unknown> extends Modal {
	inputEl: HTMLInputElement;
	resultContainerEl: HTMLElement;
	limit = 0;
	emptyStateText = "";
	chooser: { values: Array<T>; selectedItem: number };

	constructor(app: Obsidian.App) {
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

	setInstructions(_instructions: Obsidian.Instruction[]): void {}
	onNoSuggestion(): void {
		this.resultContainerEl.textContent = this.emptyStateText;
	}
	selectActiveSuggestion(evt: MouseEvent | KeyboardEvent): void {
		const value = this.chooser.values[this.chooser.selectedItem];
		if (value !== undefined) this.selectSuggestion(value, evt);
	}

	getSuggestions(_query: string): Array<T> {
		return [];
	}

	renderSuggestion(_value: T, _el: HTMLElement): void {}

	onChooseSuggestion(_value: T, _evt: MouseEvent | KeyboardEvent): void {}

	selectSuggestion(value: T, evt: MouseEvent | KeyboardEvent): void {
		this.onChooseSuggestion(value, evt);
	}
}

export class FuzzySuggestModal<T = unknown> extends SuggestModal<Obsidian.FuzzyMatch<T>> {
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
	override getSuggestions(query: string): Array<Obsidian.FuzzyMatch<T>> {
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

	override renderSuggestion(value: Obsidian.FuzzyMatch<T>, el: HTMLElement): void {
		el.textContent = this.getItemText(value.item);
	}

	override onChooseSuggestion(
		value: Obsidian.FuzzyMatch<T>,
		evt: MouseEvent | KeyboardEvent,
	): void {
		this.onChooseItem(value.item, evt);
	}
}

// The protected hooks are nominal. Inherit their identity from the types-only
// API while implementing the class locally.
// oxlint-disable-next-line typescript/no-unsafe-declaration-merging
export interface AbstractInputSuggest<T> extends Obsidian.AbstractInputSuggest<T> {}
// oxlint-disable-next-line typescript/no-unsafe-declaration-merging
export class AbstractInputSuggest<T = unknown> {
	scope = new Scope();
	limit = 0;
	onHistoryBack() {
		this.close();
	}
	open(): void {}
	app: Obsidian.App;
	inputEl: HTMLInputElement | HTMLDivElement;

	constructor(app: Obsidian.App, inputEl: HTMLInputElement | HTMLDivElement) {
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

	setValue(value: string): void {
		if ("value" in this.inputEl) this.inputEl.value = value;
		else this.inputEl.textContent = value;
	}
	getValue(): string {
		return "value" in this.inputEl ? this.inputEl.value : (this.inputEl.textContent ?? "");
	}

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
	noticeEl!: HTMLElement;
	containerEl!: HTMLElement;
	messageEl!: HTMLElement;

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
	callbacks = new Map<string, Obsidian.KeymapEventListener>();
	register(
		modifiers: Obsidian.Modifier[] | null,
		key: string | null,
		callback: Obsidian.KeymapEventListener,
	): Obsidian.KeymapEventHandler {
		this.callbacks.set(key ?? "", callback);
		return { scope: this, key, modifiers: modifiers?.join(",") ?? null };
	}
	unregister(handler: Obsidian.KeymapEventHandler) {
		this.callbacks.delete(handler.key ?? "");
	}
	trigger(key: string, event: KeyboardEvent = new KeyboardEvent("keydown", { key })): unknown {
		return this.callbacks.get(key)?.(event, { key, vkey: key, modifiers: null });
	}
}

export class MenuItem {
	title = "";
	icon = "";
	disabled = false;
	warning = false;
	isLabel = false;
	setWarning(warning: boolean): this {
		this.warning = warning;
		return this;
	}
	setIsLabel(label: boolean): this {
		this.isLabel = label;
		return this;
	}
	clickHandler: ((evt: MouseEvent | KeyboardEvent) => unknown) | null = null;

	setTitle(title: string | DocumentFragment): this {
		this.title = typeof title === "string" ? title : (title.textContent ?? "");
		return this;
	}
	setIcon(icon: string | null): this {
		this.icon = icon ?? "";
		return this;
	}
	setDisabled(disabled: boolean): this {
		this.disabled = disabled;
		return this;
	}
	checked: boolean | null = null;
	section = "";
	setChecked(checked: boolean | null = null): this {
		this.checked = checked;
		return this;
	}
	setSection(section = ""): this {
		this.section = section;
		return this;
	}
	onClick(handler: (evt: MouseEvent | KeyboardEvent) => unknown): this {
		this.clickHandler = handler;
		return this;
	}
}

export class Menu extends Component {
	static forEvent(_evt: MouseEvent) {
		return new Menu();
	}
	private onHideCallbacks: (() => unknown)[] = [];
	noIcon = false;
	useNativeMenu = false;
	parentEl?: HTMLElement;
	setNoIcon(): this {
		this.noIcon = true;
		return this;
	}
	setUseNativeMenu(native: boolean): this {
		this.useNativeMenu = native;
		return this;
	}
	setParentElement(el: HTMLElement): this {
		this.parentEl = el;
		return this;
	}
	onHistoryBack() {
		this.hide();
	}
	close() {
		this.hide();
	}
	onHide(callback: () => unknown) {
		this.onHideCallbacks.push(callback);
	}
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
		if (Menu.lastShown === this) Menu.lastShown = null;
		for (const cb of this.onHideCallbacks.splice(0)) cb();
		return this;
	}
}

/* -------------------------------------------------------------------------- */
/* Rendering & networking                                                     */
/* -------------------------------------------------------------------------- */

export abstract class MarkdownRenderer extends Component {
	abstract get file(): Obsidian.TFile;
	override app = new App();
	hoverPopover = null;
	constructor(public containerEl: HTMLElement) {
		super();
	}
	static async render(
		_app: unknown,
		source: string,
		el: HTMLElement,
		sourcePath: string,
		component: unknown,
	): Promise<void> {
		await MarkdownRenderer.renderMarkdown(source, el, sourcePath, component);
	}

	// Renders **bold** spans only; everything else is emitted as text. Enough to
	// assert that bold markup produced <strong> nodes.
	static async renderMarkdown(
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
	}
}
export const htmlToMarkdown: typeof Obsidian.htmlToMarkdown = (html) =>
	typeof html === "string" ? html : (html.textContent ?? "");

// fetch-backed, with the faithful Obsidian.RequestUrlResponse shape: `json` is a lazily
// evaluated PROPERTY (getter over the already-read body), not a method, matching
// the real API so `response.json` works and `vi.mock` overrides stay realistic.
export function requestUrl(
	request: string | Obsidian.RequestUrlParam,
): Obsidian.RequestUrlResponsePromise {
	const pending = fetchResponse(request);
	return Object.defineProperties(pending, {
		json: { get: () => pending.then((r) => r.json) },
		text: { get: () => pending.then((r) => r.text) },
		arrayBuffer: { get: () => pending.then((r) => r.arrayBuffer) },
	}) as Obsidian.RequestUrlResponsePromise;
}

async function fetchResponse(
	request: string | Obsidian.RequestUrlParam,
): Promise<Obsidian.RequestUrlResponse> {
	const {
		url,
		throw: throwOnError,
		contentType,
		...init
	} = typeof request === "string" ? { url: request } : request;
	if (contentType && !new Headers(init.headers).has("Content-Type")) {
		init.headers = { ...init.headers, "Content-Type": contentType };
	}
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
	resourcePathPrefix: "app://local/",
};

export async function loadPixi(): Promise<any> {
	const host = (typeof window === "undefined" ? globalThis : window) as typeof globalThis & {
		PIXI?: unknown;
	};
	return (host.PIXI ??= {});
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
