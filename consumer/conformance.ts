import type * as Obsidian from "obsidian";
import type * as Stub from "obsidian-test-kit";

// NodeNext adds a synthetic default to the CommonJS obsidian declaration.
type Shared = Exclude<keyof typeof Stub, "default"> & keyof typeof Obsidian;
type Conforms<T extends Pick<typeof Obsidian, Shared>> = T;
export type Conformance = Conforms<typeof Stub>;
export type DefaultConformance = Conforms<typeof Stub.default>;
