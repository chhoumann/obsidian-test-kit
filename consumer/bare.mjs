import assert from "node:assert/strict";
import kit, { TFile } from "obsidian-test-kit";
import * as stubModule from "obsidian-test-kit/stub";
import pkg from "obsidian-test-kit/package.json" with { type: "json" };

assert.deepEqual(pkg.dependencies ?? {}, {});
assert.equal(pkg.peerDependenciesMeta.vitest?.optional, true);
assert.equal(pkg.peerDependenciesMeta["@testing-library/jest-dom"]?.optional, true);
const { default: stub, ...named } = stubModule;
assert.equal(kit, stub);
assert.deepEqual(kit, named);
assert.equal(new TFile("a/b.md").basename, "b");
assert.equal(typeof document, "undefined");
console.log("Bare Node loaded the packed stub and its default export");
