// The app's one set of key bindings, bound to the real bridge.
import { useStore } from "../store.ts";
import { createBindings } from "./bindings.ts";

export const mac = window.okaybox.platform === "darwin";

export const bindings = createBindings(window.okaybox.keyBindings, mac);

export const useBindings = () => useStore(bindings.store);
