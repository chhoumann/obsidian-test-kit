import { Events } from "./events.js";
export class TAbstractFile {
	path = "";
	name = "";
	parent: TFolder | null = null;
	vault: unknown;
}

export class TFile extends TAbstractFile {
	basename = "";
	extension = "";
	stat = { ctime: 0, mtime: 0, size: 0 };

	// path is optional so `new TFile()` followed by field assignment works
	// (quickadd/podnotes patterns), while `new TFile("a/b.md")` parses the
	// name/basename/extension (metaedit's faithful constructor).
	constructor(path?: string) {
		super();
		if (path === undefined) return;
		this.path = path;
		const normalized = path.replace(/\\/g, "/");
		const parts = normalized.split("/");
		this.name = parts[parts.length - 1] ?? "";
		const dotIndex = this.name.lastIndexOf(".");
		if (dotIndex > -1) {
			this.basename = this.name.slice(0, dotIndex);
			this.extension = this.name.slice(dotIndex + 1);
		} else {
			this.basename = this.name;
			this.extension = "";
		}
	}
}

export class TExternalFile extends TFile {
	constructor(
		path?: string,
		private readonly realPath?: string,
	) {
		super(path);
	}
	getRealPath(): string {
		return this.realPath ?? this.path;
	}
}
export class TFolder extends TAbstractFile {
	children: TAbstractFile[] = [];

	isRoot(): boolean {
		return this.path === "" || this.path === "/";
	}
}

// Mirrors real Obsidian: convert separators to `/`, collapse repeats, trim edge
// slashes, NFC-normalize, and return "/" for an emptied path. Deliberately does
// NOT resolve `..`/`.` segments -- real normalizePath leaves them in place, so
// resolving here would mask genuine path bugs in a consumer.
export function normalizePath(path: string): string {
	let result = path.replace(/([\\/])+/g, "/");
	result = result.replace(/(^\/+|\/+$)/g, "");
	result = result.normalize("NFC");
	if (result === "") result = "/";
	return result;
}

export class FileSystemAdapter implements DataAdapter {
	constructor(
		private readonly basePath = "/vault",
		private readonly onWrite?: (path: string, size: number, options?: DataWriteOptions) => void,
	) {}
	getBasePath(): string {
		return this.basePath;
	}
	getFullPath(normalizedPath: string): string {
		return `${this.basePath}/${normalizedPath}`.replace(/\/+/g, "/");
	}

	private readonly bytes = new Map<string, ArrayBuffer>();
	async readBinary(path: string): Promise<ArrayBuffer> {
		return this.bytes.get(path)?.slice(0) ?? new ArrayBuffer(0);
	}
	async writeBinary(path: string, data: ArrayBuffer, options?: DataWriteOptions): Promise<void> {
		this.store(path, data.slice(0), options);
	}
	async appendBinary(path: string, data: ArrayBuffer, options?: DataWriteOptions): Promise<void> {
		const before = this.bytes.get(path) ?? new ArrayBuffer(0);
		const result = new Uint8Array(before.byteLength + data.byteLength);
		result.set(new Uint8Array(before));
		result.set(new Uint8Array(data), before.byteLength);
		this.store(path, result.buffer, options);
	}
	private store(path: string, data: ArrayBuffer, options?: DataWriteOptions) {
		this.bytes.set(path, data);
		this.onWrite?.(path, data.byteLength, options);
	}
}
export interface DataWriteOptions {
	ctime?: number;
	mtime?: number;
}
export interface DataAdapter {
	readBinary(normalizedPath: string): Promise<ArrayBuffer>;
	writeBinary(normalizedPath: string, data: ArrayBuffer, options?: DataWriteOptions): Promise<void>;
	appendBinary(
		normalizedPath: string,
		data: ArrayBuffer,
		options?: DataWriteOptions,
	): Promise<void>;
}

function parentPath(path: string) {
	return path.slice(0, Math.max(0, path.lastIndexOf("/")));
}
function storagePath(file: TFile) {
	return file instanceof TExternalFile ? file.getRealPath() : file.path;
}

export class Vault extends Events {
	configDir = ".obsidian";
	adapter: FileSystemAdapter;
	private readonly files = new Map<string, TFile>();
	private readonly folders = new Map<string, TFolder>();
	private readonly config = new Map<string, unknown>();

	constructor() {
		super();
		this.adapter = new FileSystemAdapter("/vault", (path, size, options) => {
			if (path.startsWith("/") || /^[A-Za-z]:[\\/]/.test(path)) return;
			const existing = this.files.get(path);
			const file = existing ?? new TFile(path);
			if (!existing) {
				file.vault = this;
				file.parent = this.folder(parentPath(path));
				file.parent.children.push(file);
				this.files.set(path, file);
			}
			const now = Date.now();
			file.stat = {
				size,
				ctime: options?.ctime ?? existing?.stat.ctime ?? now,
				mtime: options?.mtime ?? now,
			};
			this.trigger(existing ? "modify" : "create", file);
		});
	}
	getConfig(key: string): unknown {
		return this.config.get(key);
	}
	setConfig(key: string, value: unknown): void {
		this.config.set(key, value);
	}
	getRoot(): TFolder {
		return this.folder("");
	}
	getFiles(): TFile[] {
		return [...this.files.values()];
	}
	getMarkdownFiles(): TFile[] {
		return this.getFiles().filter((f) => f.extension === "md");
	}
	getAllLoadedFiles(): TAbstractFile[] {
		return [...this.folders.values(), ...this.files.values()];
	}
	getFileByPath(path: string): TFile | null {
		return this.files.get(normalizePath(path)) ?? null;
	}
	getFolderByPath(path: string): TFolder | null {
		return this.folders.get(normalizePath(path)) ?? null;
	}
	getAbstractFileByPath(path: string): TAbstractFile | null {
		return this.getFileByPath(path) ?? this.getFolderByPath(path);
	}
	private folder(path: string): TFolder {
		path = normalizePath(path);
		const existing = this.folders.get(path);
		if (existing) return existing;
		const folder = new TFolder();
		folder.path = path;
		folder.vault = this;
		if (!folder.isRoot()) {
			folder.name = path.slice(path.lastIndexOf("/") + 1);
			folder.parent = this.folder(parentPath(path));
			folder.parent.children.push(folder);
		}
		this.folders.set(path, folder);
		return folder;
	}
	async createFolder(path: string): Promise<TFolder> {
		return this.folder(path);
	}
	async createBinary(path: string, data: ArrayBuffer, options?: DataWriteOptions): Promise<TFile> {
		path = normalizePath(path);
		if (this.getAbstractFileByPath(path)) throw new Error("File already exists.");
		await this.adapter.writeBinary(path, data, options);
		return this.files.get(path)!;
	}
	create(path: string, data: string, options?: DataWriteOptions): Promise<TFile> {
		return this.createBinary(path, new TextEncoder().encode(data).buffer, options);
	}
	readBinary(file: TFile): Promise<ArrayBuffer> {
		return this.adapter.readBinary(storagePath(file));
	}
	async read(file: TFile): Promise<string> {
		return new TextDecoder().decode(await this.readBinary(file));
	}
	cachedRead(file: TFile): Promise<string> {
		return this.read(file);
	}
	modifyBinary(file: TFile, data: ArrayBuffer, options?: DataWriteOptions): Promise<void> {
		return this.adapter.writeBinary(storagePath(file), data, options);
	}
	modify(file: TFile, data: string, options?: DataWriteOptions): Promise<void> {
		return this.modifyBinary(file, new TextEncoder().encode(data).buffer, options);
	}
	appendBinary(file: TFile, data: ArrayBuffer, options?: DataWriteOptions): Promise<void> {
		return this.adapter.appendBinary(storagePath(file), data, options);
	}
	append(file: TFile, data: string, options?: DataWriteOptions): Promise<void> {
		return this.appendBinary(file, new TextEncoder().encode(data).buffer, options);
	}
	async process(
		file: TFile,
		fn: (data: string) => string,
		options?: DataWriteOptions,
	): Promise<string> {
		const data = fn(await this.read(file));
		await this.modify(file, data, options);
		return data;
	}
}

export interface NewNoteOptions {
	sourcePath?: string;
	parent?: TFolder;
	name?: string;
}
type FrontMatter = Record<string, unknown>;
export class FileManager {
	constructor(private readonly vault = new Vault()) {}
	private readonly frontMatter = new Map<string, FrontMatter>();
	cacheFor(path: string) {
		const data = this.frontMatter.get(path);
		return data && { frontmatter: structuredClone(data) };
	}
	generateMarkdownLink = () => "";
	async processFrontMatter(
		file: TFile,
		edit: (frontmatter: FrontMatter) => void,
		_options?: DataWriteOptions,
	): Promise<void> {
		const draft = this.cacheFor(file.path)?.frontmatter ?? {};
		edit(draft);
		this.frontMatter.set(file.path, structuredClone(draft));
	}
	getNewFileParent(sourcePath: string, _newFilePath?: string): TFolder {
		return this.vault.getFolderByPath(parentPath(sourcePath)) ?? this.vault.getRoot();
	}
	async createNewNote({
		name = "Untitled",
		parent,
		sourcePath = "",
	}: NewNoteOptions = {}): Promise<TFile> {
		const folder = parent ?? this.getNewFileParent(sourcePath, name);
		const requested = normalizePath(folder.path + "/" + name);
		const { extension } = new TFile(requested);
		const base = extension ? requested.slice(0, -extension.length - 1) : requested;
		const suffix = "." + (extension || "md");
		let path = base + suffix;
		for (let i = 1; this.vault.getAbstractFileByPath(path); i++) path = base + " " + i + suffix;
		return this.vault.create(path, "");
	}
}
