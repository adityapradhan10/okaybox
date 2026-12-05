// The app's one Settings model, bound to the real bridge.
import { useStore } from "../store.ts";
import { createReviewersModel } from "./reviewersModel.ts";
import { createSettingsModel } from "./settingsModel.ts";
import { createThemeModel } from "./themeModel.ts";

export const settings = createSettingsModel(() => window.okaybox.localData.clear());

export const useSettingsView = () => useStore(settings.store);

export const reviewerSettings = createReviewersModel(window.okaybox.reviewers);

export const useReviewerSettings = () => useStore(reviewerSettings.store);

export const theme = createThemeModel(window.okaybox.appearance);

export const useTheme = () => useStore(theme.store);
