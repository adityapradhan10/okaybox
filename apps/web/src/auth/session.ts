// The app's one auth model, bound to the real bridge.
import { useStore } from "../store.ts";
import { createAuthModel } from "./authModel.ts";

export const session = createAuthModel(window.okaybox.auth);

export const useAuthView = () => useStore(session.store);
