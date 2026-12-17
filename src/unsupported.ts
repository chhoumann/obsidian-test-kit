// Keep the public signatures for desktop APIs that tests must supply themselves.
export function unsupported(name: string) {
	return (): never => {
		throw new Error(name + " is unavailable in obsidian-test-kit");
	};
}
