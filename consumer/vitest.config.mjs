import { fileURLToPath } from "node:url";

export default {
	test: {
		alias: { obsidian: fileURLToPath(import.meta.resolve("obsidian-test-kit/stub")) },
	},
};
