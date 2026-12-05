// A minimal external store for bridge data, read with useSyncExternalStore.
// No store library until stores multiply.
import { useSyncExternalStore } from "react";

export interface Store<T> {
  get(): T;
  set(value: T): void;
  subscribe(listener: () => void): () => void;
}

export function createStore<T>(initial: T): Store<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next) {
      value = next;
      for (const listener of listeners) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export const useStore = <T>(store: Store<T>): T => useSyncExternalStore(store.subscribe, store.get);

/** One value from a store, so other changes to it don't re-render the component. */
export const useStoreValue = <T, V extends string | number | boolean | null>(
  store: Store<T>,
  read: (value: T) => V,
): V => useSyncExternalStore(store.subscribe, () => read(store.get()));
