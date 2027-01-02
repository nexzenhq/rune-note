import Storage from "expo-sqlite/kv-store";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import type { EditorLayout } from "@/lib/editor-layout";
import { DEFAULT_PAPER, type PaperChoice } from "@/lib/papers";
import type { AutoUpdate } from "@/modules/riha-ink";

/** What one finger does on the page. `auto` draws until a stylus is used, then scrolls. */
export type FingerMode = "auto" | "draw" | "scroll";

/** Sections of the editor's bars that can be made wider or narrower. */
export type BarSection = "history" | "options" | "dockedOptions" | "widths" | "picker";

interface Settings {
	vertical: boolean;
	fingerMode: FingerMode;
	stylusSeen: boolean;
	/** BCP-47 tags of the handwriting models to read notes with, the last one text was converted in first. Never empty. */
	languages: string[];
	sort: "date" | "name" | "type";
	layout: "grid" | "list";
	/** How the editor shows its toolbars. Focus is left out, as a note would open without a way back in sight. */
	editorLayout: Exclude<EditorLayout, "focus">;
	/** Width the user dragged a section of a bar to, in dp. */
	barRoom: Partial<Record<BarSection, number>>;
	lastPaper: PaperChoice;
	recentSearches: string[];
	/** Shows open notes as tabs and keeps their undo history. */
	tabs: boolean;
	openTabs: string[];
	autoUpdate: AutoUpdate;
}

export const useSettingsStore = create<Settings>()(
	persist(
		(): Settings => ({
			vertical: true,
			fingerMode: "auto",
			stylusSeen: false,
			languages: ["en-US"],
			sort: "date",
			layout: "grid",
			editorLayout: "docked",
			barRoom: {},
			lastPaper: DEFAULT_PAPER,
			recentSearches: [],
			tabs: false,
			openTabs: [],
			autoUpdate: "backedUp",
		}),
		{
			name: "settings",
			storage: createJSONStorage(() => Storage),
			version: 1,
			// Version 0 had a single `language`.
			migrate: (saved) => {
				const { language = "en-US", ...rest } = saved as Settings & { language?: string };
				return { ...rest, languages: [language] };
			},
		},
	),
);

export const updateSettings = (change: Partial<Settings>) =>
	useSettingsStore.setState(change);

const MAX_TABS = 8;

/** Returns the tabs that had to make room. */
export const openTab = (id: string) => {
	const { openTabs } = useSettingsStore.getState();
	if (openTabs.includes(id)) return [];
	const next = [...openTabs, id];
	updateSettings({ openTabs: next.slice(-MAX_TABS) });
	return next.slice(0, -MAX_TABS);
};

export const closeTab = (id: string) =>
	updateSettings({
		openTabs: useSettingsStore.getState().openTabs.filter((tab) => tab !== id),
	});

export const rememberSearch = (query: string) => {
	const text = query.trim();
	if (!text) return;
	const others = useSettingsStore.getState().recentSearches.filter((q) => q !== text);
	updateSettings({ recentSearches: [text, ...others].slice(0, 8) });
};
