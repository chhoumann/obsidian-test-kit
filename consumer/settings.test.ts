// @vitest-environment jsdom
import * as setup from "obsidian-test-kit/setup";
import "obsidian-test-kit/matchers";
import { installDom } from "obsidian-test-kit/setup/dom";
import { installGlobals } from "obsidian-test-kit/setup/globals";
import { installMoment } from "obsidian-test-kit/setup/moment";
import { installWaapi } from "obsidian-test-kit/setup/waapi";
import { expect, it } from "vitest";
import {
	ConfirmationModal,
	SettingGroup,
	SettingPage,
	DisplayValueComponent,
	PluginSettingTab,
	SecretComponent,
	Setting,
	type Plugin,
	type SettingDefinitionItem,
	type SettingSecretControl,
} from "obsidian";

import kit from "obsidian-test-kit";

it("renders an Obsidian page with packed setup helpers and jest-dom matchers", () => {
	expect(setup.installDom).toBe(installDom);
	expect(setup.installGlobals).toBe(installGlobals);
	expect(setup.installMoment).toBe(installMoment);
	expect(setup.installWaapi).toBe(installWaapi);
	class Page extends SettingPage {
		override display() {
			new SettingGroup(this.containerEl)
				.addSearch((search) => search.setPlaceholder("Filter"))
				.addExtraButton((button) => button.setTooltip("Add"))
				.listEl.createDiv({ text: "Note" });
		}
	}
	const page = new Page();
	expect(page).toBeInstanceOf(kit.SettingPage);
	document.body.append(page.rootEl);
	page.display();
	expect(page.rootEl).toHaveTextContent("Note");
	expect(page.containerEl.querySelector("input")).toHaveAttribute("placeholder", "Filter");
	expect(page.containerEl.querySelector('[aria-label="Add"]')).toBeInTheDocument();
});

it("opens a registered plugin tab and its confirmation from the installed package", async () => {
	const control: SettingSecretControl<"key"> = { type: "secret", key: "key" };
	class Details extends SettingPage {
		override display() {
			new Setting(this.containerEl).setName("Active").addDisplayValue((value) => {
				expect(value).toBeInstanceOf(DisplayValueComponent);
				value.setValue("Ready").setStatus("warning");
			});
		}
	}
	class Tab extends PluginSettingTab {
		override getSettingDefinitions(): SettingDefinitionItem[] {
			return [
				{ name: "Key", control },
				{ type: "page", name: "Details", page: () => new Details() },
			];
		}
	}
	const harness = new kit.Plugin();
	const plugin = harness as unknown as Plugin;
	plugin.settings = {};
	const tab = new Tab(plugin.app, plugin);
	plugin.addSettingTab(tab);
	expect(harness.settingTabs[0]).toBe(tab);
	plugin.app.secretStorage.setSecret("linked", "private");
	await tab.setControlValue("key", "linked");
	expect(tab.getControlValue("key")).toBe("linked");
	tab.display();
	const row = new Setting(tab.containerEl).addComponent((el) =>
		new SecretComponent(plugin.app, el).setValue("linked"),
	);
	expect(row.components[0]).toBeInstanceOf(kit.SecretComponent);
	expect(tab.containerEl.querySelectorAll(".setting-password")).toHaveLength(2);
	expect(tab.containerEl.innerHTML).not.toContain("private");
	tab.containerEl.querySelectorAll<HTMLElement>(".setting-item")[1]!.click();
	expect(tab.containerEl.querySelector(".setting-page .setting-item-value")).toHaveTextContent(
		"Ready",
	);
	const modal = new ConfirmationModal(plugin.app)
		.addButton((b) =>
			b
				.setButtonText("Confirm")
				.setDestructive()
				.setInitialFocus()
				.onClick(() => false),
		)
		.addCancelButton();
	modal.open();
	const confirm = modal.buttonContainerEl.querySelector("button")!;
	expect(confirm).toHaveFocus();
	confirm.click();
	await Promise.resolve();
	expect(modal.containerEl).not.toBeInTheDocument();
	harness.unload();
});
