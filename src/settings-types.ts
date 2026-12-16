import type {
	ExtraButtonComponent,
	Setting,
	SettingGroup,
	SettingPage,
	TFile,
	TFolder,
} from "./stub.js";

type Predicate = boolean | (() => boolean);
export interface SettingControlBase<V, K extends string = string> {
	key: K;
	defaultValue?: V;
	validate?: (value: V) => string | void | Promise<string | void>;
	disabled?: Predicate;
}
export interface SettingSecretControl<K extends string = string> extends SettingControlBase<
	string,
	K
> {
	type: "secret";
}
export interface SettingToggleControl<K extends string = string> extends SettingControlBase<
	boolean,
	K
> {
	type: "toggle";
}
export interface SettingTextControl<K extends string = string> extends SettingControlBase<
	string,
	K
> {
	type: "text";
	placeholder?: string;
}
export interface SettingTextAreaControl<K extends string = string> extends SettingControlBase<
	string,
	K
> {
	type: "textarea";
	placeholder?: string;
	rows?: number;
}
export interface SettingDropdownControl<K extends string = string> extends SettingControlBase<
	string,
	K
> {
	type: "dropdown";
	options: Record<string, string>;
}
export interface SettingSliderControl<K extends string = string> extends SettingControlBase<
	number,
	K
> {
	type: "slider";
	min: number;
	max: number;
	step: number;
	displayFormat?: (value: number) => string;
}
export interface SettingNumberControl<K extends string = string> extends SettingControlBase<
	number,
	K
> {
	type: "number";
	placeholder?: string;
	min?: number;
	max?: number;
	step?: number | "any";
}
export interface SettingColorControl<K extends string = string> extends SettingControlBase<
	string,
	K
> {
	type: "color";
}
export interface SettingFileControl<K extends string = string> extends SettingControlBase<
	string,
	K
> {
	type: "file";
	placeholder?: string;
	filter?: (file: TFile) => boolean;
}
export interface SettingFolderControl<K extends string = string> extends SettingControlBase<
	string,
	K
> {
	type: "folder";
	placeholder?: string;
	filter?: (folder: TFolder) => boolean;
	includeRoot?: boolean;
}
export type SettingControl<K extends string = string> =
	| SettingSecretControl<K>
	| SettingToggleControl<K>
	| SettingTextControl<K>
	| SettingTextAreaControl<K>
	| SettingDropdownControl<K>
	| SettingSliderControl<K>
	| SettingNumberControl<K>
	| SettingColorControl<K>
	| SettingFileControl<K>
	| SettingFolderControl<K>;

export interface SettingDefinitionBase {
	name: string;
	id?: string;
	desc?: string | DocumentFragment;
	aliases?: string[];
	searchable?: Predicate;
	visible?: Predicate;
}
export interface SettingDefinitionControl<K extends string = string> extends SettingDefinitionBase {
	control: SettingControl<K>;
	action?: never;
	render?: never;
}
export interface SettingDefinitionAction extends SettingDefinitionBase {
	action: (el: HTMLElement, index: number) => void;
	disabled?: Predicate;
	control?: never;
	render?: never;
}
export interface SettingDefinitionRender extends SettingDefinitionBase {
	render: (setting: Setting, group: SettingGroup) => void | (() => void);
	control?: never;
	action?: never;
}
export interface SettingDefinitionEmpty extends SettingDefinitionBase {
	control?: never;
	action?: never;
	render?: never;
}
export type SettingDefinition<K extends string = string> =
	| SettingDefinitionControl<K>
	| SettingDefinitionAction
	| SettingDefinitionRender
	| SettingDefinitionEmpty;
export interface SettingDefinitionPage<K extends string = string> {
	type: "page";
	name: string;
	id?: string;
	desc?: string | DocumentFragment;
	displayValue?: string | (() => string);
	status?: "warning" | null | (() => "warning" | null);
	items?: SettingDefinitionItem<K>[];
	page?: () => SettingPage;
	visible?: Predicate;
}
export type SettingGroupItem<K extends string = string> =
	| SettingDefinition<K>
	| SettingDefinitionPage<K>;
export interface SettingDefinitionGroup<K extends string = string> {
	type: "group" | "list";
	id?: string;
	heading?: string;
	cls?: string;
	search?: { placeholder?: string; match: (def: SettingDefinition, query: string) => boolean };
	extraButtons?: ((component: ExtraButtonComponent) => unknown)[];
	items?: SettingGroupItem<K>[];
	visible?: Predicate;
}
export interface SettingDefinitionAddItem {
	name: string;
	action: (el: HTMLElement) => void;
}
export interface SettingDefinitionList<
	K extends string = string,
> extends SettingDefinitionGroup<K> {
	type: "list";
	emptyState?: string | DocumentFragment;
	onReorder?: (oldIndex: number, newIndex: number) => void;
	onDelete?: (index: number) => void;
	addItem?: SettingDefinitionAddItem;
}
export type SettingDefinitionItem<K extends string = string> =
	| SettingDefinition<K>
	| SettingDefinitionGroup<K>
	| SettingDefinitionList<K>
	| SettingDefinitionPage<K>;
