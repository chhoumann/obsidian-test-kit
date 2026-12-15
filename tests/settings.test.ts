import { expect, it, vi } from "vitest";
import {
	ExtraButtonComponent,
	SearchComponent,
	Setting,
	SettingGroup,
	SettingPage,
} from "../src/stub.js";

it("renders a settings subpage with a titlebar and a separate content container", () => {
	class Page extends SettingPage {
		override display() {
			this.containerEl.replaceChildren(this.title);
		}
	}
	const page = new Page();
	page.title = "Models";
	page.display();
	expect(Array.from(page.rootEl.children)).toEqual([page.titlebarEl, page.containerEl]);
	expect(page.containerEl).toHaveTextContent("Models");
	page.hide();
});

it("keeps group controls and all classes when a plugin rebuilds listEl", () => {
	const host = document.createElement("div");
	const click = vi.fn();
	const change = vi.fn();
	const group = new SettingGroup(host).addClass("mod-list", "models");
	expect(host.firstElementChild).toHaveClass("mod-list", "models");
	group
		.setHeading("Models")
		.addSetting((row) => row.setName("Old"))
		.addSearch((search) => search.setPlaceholder("Filter").setValue("old").onChange(change))
		.addExtraButton((button) => button.setTooltip("Add").setIcon("plus").onClick(click));
	expect(group.listEl).toHaveTextContent("Old");
	group.listEl.replaceChildren();
	group.addSetting((row) => row.setName("New"));
	expect(group.listEl).toHaveTextContent(/^New$/);
	const input = host.querySelector<HTMLInputElement>("input[type=search]")!;
	expect(input).toHaveValue("old");
	expect(input).toHaveAttribute("placeholder", "Filter");
	input.value = "new";
	input.dispatchEvent(new Event("input"));
	expect(change).toHaveBeenCalledWith("new");
	const add = host.querySelector<HTMLElement>('[aria-label="Add"]')!;
	expect(add.querySelector("svg")).toHaveAttribute("data-icon", "plus");
	add.click();
	expect(click).toHaveBeenCalledOnce();
});

it("tracks row controls and dispatches clear and enabled clicks", () => {
	const row = new Setting(document.body);
	const change = vi.fn();
	const click = vi.fn();
	row
		.addSearch((search) => search.setValue("text").onChange(change))
		.addExtraButton((button) => button.setDisabled(true).onClick(click));
	const [search, button] = row.components as [SearchComponent, ExtraButtonComponent];
	expect(search).toBeInstanceOf(SearchComponent);
	expect(button).toBeInstanceOf(ExtraButtonComponent);
	expect(row.controlEl).toContainElement(search.inputEl);
	expect(row.controlEl).toContainElement(button.extraSettingsEl);
	search.clearButtonEl.click();
	expect(search.getValue()).toBe("");
	expect(change).toHaveBeenCalledExactlyOnceWith("");
	button.extraSettingsEl.click();
	expect(click).not.toHaveBeenCalled();
	button.setDisabled(false).extraSettingsEl.click();
	expect(click).toHaveBeenCalledOnce();
	row.settingEl.remove();
});
