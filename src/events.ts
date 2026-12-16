type Listener = (...data: unknown[]) => unknown;

export interface EventRef {
	e: Events;
	name: string;
	fn: Listener;
	ctx: unknown;
}

export class Events {
	private readonly listeners = new Map<string, Set<EventRef>>();
	on(name: string, callback: Listener, ctx?: unknown): EventRef {
		const ref = { e: this, name, fn: callback, ctx };
		const refs = this.listeners.get(name) ?? new Set<EventRef>();
		refs.add(ref);
		this.listeners.set(name, refs);
		return ref;
	}
	off(name: string, callback: Listener): void {
		for (const ref of this.listeners.get(name) ?? []) if (ref.fn === callback) this.offref(ref);
	}
	offref(ref: EventRef): void {
		const refs = this.listeners.get(ref.name);
		if (!refs) return;
		refs.delete(ref);
		if (!refs.size) this.listeners.delete(ref.name);
	}
	trigger(name: string, ...data: unknown[]): void {
		const refs = this.listeners.get(name);
		if (!refs) return;
		const snapshot = [...refs];
		for (const ref of snapshot) this.tryTrigger(ref, data);
	}
	tryTrigger(evt: EventRef, args: unknown[]): void {
		try {
			evt.fn.apply(evt.ctx, args);
		} catch (error) {
			setTimeout(() => {
				throw error;
			});
		}
	}
}

export class SecretStorage extends Events {
	private readonly secrets = new Map<string, string>();
	setSecret(id: string, secret: string): void {
		// Desktop Obsidian 1.15.1 enforces this ID format and emits even on repeated writes.
		if (!/^[a-z0-9-]{1,64}$/.test(id))
			throw new Error(
				"Secret ID is invalid. Use only lowercase letters, numbers and dashes. 64 characters max.",
			);
		this.secrets.set(id, secret);
		this.trigger("changed");
	}
	getSecret(id: string): string | null {
		return this.secrets.get(id) ?? null;
	}
	listSecrets(): string[] {
		return [...this.secrets.keys()];
	}
	async delete(id: string): Promise<void> {
		if (this.secrets.delete(id)) this.trigger("changed");
	}
}
