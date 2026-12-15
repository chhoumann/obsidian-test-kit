// @vitest-environment jsdom
import * as setup from "obsidian-test-kit/setup";
import "obsidian-test-kit/matchers";
import { installDom } from "obsidian-test-kit/setup/dom";
import { installGlobals } from "obsidian-test-kit/setup/globals";
import { installMoment } from "obsidian-test-kit/setup/moment";
import { installWaapi } from "obsidian-test-kit/setup/waapi";
import { expect, it } from "vitest";
import { SettingGroup, SettingPage } from "obsidian";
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
