import type { FrontMatterInfo } from "obsidian";
import { parse, stringify } from "yaml";

export function parseYaml(yaml: string): ReturnType<typeof import("obsidian").parseYaml> {
	return parse(yaml);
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

type FrontMatter = Record<string, unknown>;

export function readFrontMatter(info: FrontMatterInfo): FrontMatter | null {
	if (!info.exists) return null;
	const data: unknown = parseYaml(info.frontmatter);
	if (data === null) return {};
	if (typeof data !== "object" || Array.isArray(data))
		throw new Error("Frontmatter must be a YAML mapping");
	return data as FrontMatter;
}

export function editFrontMatter(content: string, edit: (data: FrontMatter) => void): string {
	const info = getFrontMatterInfo(content);
	const data = readFrontMatter(info) ?? {};
	edit(data);
	const body = content.slice(info.contentStart);
	if (!Object.keys(data).length) return body;
	const newline = content.match(/\r?\n/)?.[0] ?? "\n";
	const yaml = stringify(data).replaceAll("\n", newline);
	return "---" + newline + yaml + "---" + newline + body;
}
