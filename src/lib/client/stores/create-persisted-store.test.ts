import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createPersistedStore } from './create-persisted-store.ts';

const env: Record<string, unknown> = Object(globalThis);

class MemoryStorage {
	data = new Map<string, string>();
	getItem(k: string): string | null {
		return this.data.get(k) ?? null;
	}
	setItem(k: string, v: string): void {
		this.data.set(k, v);
	}
}

const MODES = ['a', 'b', 'c'] as const;
type Mode = (typeof MODES)[number];
const parseMode = (raw: string): Mode | undefined => MODES.find((m) => m === raw);

function makeStore(onApply?: (v: Mode) => void) {
	return createPersistedStore<Mode>({
		label: 'Test',
		key: 'test-key',
		fallback: 'a',
		parse: parseMode,
		validate: (v) => MODES.includes(v),
		onApply
	});
}

describe('createPersistedStore', () => {
	let storage: MemoryStorage;

	beforeEach(() => {
		storage = new MemoryStorage();
		env.window = {};
		env.localStorage = storage;
	});

	afterEach(() => {
		delete env.window;
		delete env.localStorage;
	});

	it('resolves localStorage > bffDefault > fallback', () => {
		const store = makeStore();
		assert.equal(store.resolve(), 'a');
		assert.equal(store.resolve('b'), 'b');
		storage.setItem('test-key', 'c');
		assert.equal(store.resolve('b'), 'c');
	});

	it('ignores invalid stored and default values', () => {
		const store = makeStore();
		storage.setItem('test-key', 'zzz');
		assert.equal(store.resolve('b'), 'b');
		// @ts-expect-error invalid on purpose
		assert.equal(store.resolve('nope'), 'a');
	});

	it('works without window (SSR): uses bffDefault then fallback', () => {
		delete env.window;
		delete env.localStorage;
		const store = makeStore();
		assert.equal(store.resolve('b'), 'b');
		assert.equal(store.resolve(), 'a');
		store.set('c');
		assert.equal(store.get(), 'c');
	});

	it('persists on set and can skip persistence', () => {
		const store = makeStore();
		store.set('b');
		assert.equal(storage.getItem('test-key'), 'b');
		store.set('c', { persist: false });
		assert.equal(storage.getItem('test-key'), 'b');
		assert.equal(store.get(), 'c');
	});

	it('rejects invalid values', () => {
		const store = makeStore();
		// @ts-expect-error invalid on purpose
		assert.equal(store.set('x'), false);
		assert.equal(store.get(), 'a');
	});

	it('survives localStorage errors', () => {
		env.localStorage = {
			getItem() {
				throw new Error('blocked');
			},
			setItem() {
				throw new Error('blocked');
			}
		};
		const store = makeStore();
		assert.equal(store.resolve('b'), 'b');
		assert.equal(store.set('c'), true);
		assert.equal(store.get(), 'c');
	});

	it('notifies subscribers, supports unsubscribe and isolates listener errors', () => {
		const store = makeStore();
		const seen: Mode[] = [];
		const unsub = store.subscribe((v) => seen.push(v));
		store.subscribe(
			() => {
				throw new Error('boom');
			},
			{ immediate: false }
		);
		store.set('b');
		unsub();
		store.set('c');
		assert.deepEqual(seen, ['a', 'b']);
	});

	it('init applies, notifies, does not persist; refresh is silent', () => {
		const applied: Mode[] = [];
		const store = makeStore((v) => applied.push(v));
		storage.setItem('test-key', 'c');
		const seen: Mode[] = [];
		store.subscribe((v) => seen.push(v), { immediate: false });
		assert.equal(store.refresh(), 'c');
		assert.deepEqual(applied, []);
		assert.equal(store.init('b'), 'c');
		assert.deepEqual(applied, ['c']);
		assert.deepEqual(seen, ['c']);
	});

	it('memory-only store (no key) never touches storage', () => {
		const store = createPersistedStore<boolean>({ label: 'Mem', fallback: false });
		store.set(true);
		assert.equal(store.get(), true);
		assert.equal(store.readStored(), undefined);
		assert.equal(storage.data.size, 0);
	});
});
