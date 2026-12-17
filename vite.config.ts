import { defineConfig } from "vite-plus";

// Two projects mirror the two ways consumers run Vitest: a jsdom project (the
// common case: DOM present, setup + matchers installed) and a node project (no
// DOM at all, proving the stub is import-safe without a document). Node tests
// are named `*.node.test.ts`; everything else runs under jsdom.
export default defineConfig({
	fmt: {
		useTabs: true,
		printWidth: 100,
		overrides: [{ files: ["*.json", "**/*.json"], options: { useTabs: false } }],
		ignorePatterns: ["CHANGELOG.md"],
	},
	lint: {
		options: { typeAware: true, typeCheck: true },
		// These tests are checked separately against the unpacked tarball.
		ignorePatterns: ["consumer/*.ts"],
		overrides: [
			// Obsidian exposes then() for chaining on BaseComponent and Setting.
			{ files: ["src/stub.ts"], rules: { "unicorn/no-thenable": "off" } },
		],
	},
	pack: {
		entry: [
			"src/stub.ts",
			"src/setup/index.ts",
			"src/setup/dom.ts",
			"src/setup/moment.ts",
			"src/setup/globals.ts",
			"src/setup/waapi.ts",
			"src/matchers.ts",
		],
		format: ["esm"],
		platform: "neutral",
		inputOptions: { resolve: { mainFields: ["jsnext:main", "module", "main"] } },
		deps: {
			neverBundle: ["obsidian"],

			onlyBundle: ["yaml", "moment"],
		},
		target: "node22",
		dts: true,
		sourcemap: true,
		clean: true,
		fixedExtension: true,
		// Keep the handwritten exports map, including the root stub alias.
		exports: false,
	},
	test: {
		projects: [
			{
				test: {
					name: "jsdom",
					environment: "jsdom",
					include: ["tests/**/*.test.ts"],
					exclude: ["tests/**/*.node.test.ts"],
					setupFiles: ["./src/setup/index.ts", "./src/matchers.ts"],
				},
			},
			{
				test: {
					name: "node",
					environment: "node",
					include: ["tests/**/*.node.test.ts", "tests/modern.test.ts"],
				},
			},
		],
	},
});
