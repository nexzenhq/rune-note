import { ClockCircleIcon, FileTextIcon, MagnifierIcon } from "@/components/ui/icons";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ScrollView, View } from "react-native";

import { LibraryTabs } from "@/components/library/LibraryTabs";
import { SearchHit } from "@/components/SearchHit";
import { AppText } from "@/components/ui/AppText";
import { HeaderScreen } from "@/components/ui/HeaderScreen";
import { MenuHeading, MenuItem } from "@/components/ui/MenuItem";
import { Icon } from "@/components/ui/styled";
import { TextField } from "@/components/ui/TextField";
import {
	useWindowControls,
	WindowControlsSpace,
} from "@/components/ui/WindowControlsSpace";
import { usePageTextSearch } from "@/hooks/usePageTextSearch";
import { cn } from "@/lib/cn";
import { fold } from "@/lib/fold";
import { isLive } from "@/lib/library-view";
import { matchPage } from "@/lib/search";
import { useLibraryStore } from "@/stores/library-store";
import { rememberSearch, useSettingsStore } from "@/stores/settings-store";
import type { NoteDocument, Page } from "@/types/library";

const SearchScreen = () => {
	const router = useRouter();
	const controls = useWindowControls();
	const [text, setText] = useState("");
	const { query, rows } = usePageTextSearch(text);
	const items = useLibraryStore((state) => state.items);
	const recent = useSettingsStore((state) => state.recentSearches);

	const matches = rows.flatMap((row) => matchPage(row.pageId, row.lines, query) ?? []);
	const live = Object.values(items).filter((item) => isLive(items, item));
	const titles = query
		? live.filter((item) => fold(item.title).includes(fold(query)))
		: [];
	const places = new Map<string, { document: NoteDocument; page: Page; index: number }>(
		live.flatMap((document) =>
			document.kind === "document"
				? document.pages.map(
						(page, index) => [page.id, { document, page, index }] as const,
					)
				: [],
		),
	);
	const hits = matches.flatMap((match) => {
		const place = places.get(match.pageId);
		return place ? [{ match, ...place }] : [];
	});
	const groups = [
		{
			title: "Handwriting",
			hits: hits.filter(({ match }) => match.source === "handwriting"),
		},
		{
			title: "Typed and printed",
			hits: hits.filter(({ match }) => match.source !== "handwriting"),
		},
	];
	const latest = live
		.filter((item) => item.kind === "document")
		.sort((a, b) => b.updatedAt - a.updatedAt)
		.slice(0, 6);

	const openNote = (id: string, extra: { page?: string; q?: string } = {}) => {
		rememberSearch(query);
		router.push({ pathname: "/note/[id]", params: { id, ...extra } });
	};

	return (
		<View className="flex-1 bg-screen">
			<HeaderScreen
				footer={<LibraryTabs current="/search" />}
				header={
					<View
						className={cn(
							"flex-row justify-center px-4 pb-3",
							controls.middle === 0 && "pt-2.5",
						)}
					>
						<WindowControlsSpace />
						<View className="max-w-2xl flex-1 justify-center">
							<TextField
								className="pl-11"
								value={text}
								onChangeText={setText}
								placeholder="Search notes, handwriting and PDFs"
								returnKeyType="search"
								autoCorrect={false}
								onSubmitEditing={() => rememberSearch(query)}
							/>
							<View pointerEvents="none" className="absolute left-3.5">
								<Icon icon={MagnifierIcon} size={18} colorClassName="accent-muted" />
							</View>
						</View>
					</View>
				}
			>
				{(top, bottom) => (
					<ScrollView
						keyboardShouldPersistTaps="handled"
						contentContainerClassName="w-full max-w-2xl self-center"
						contentContainerStyle={{ paddingTop: top, paddingBottom: bottom }}
					>
						{query === "" ? (
							<>
								{recent.length > 0 && <MenuHeading>Recent searches</MenuHeading>}
								{recent.map((search) => (
									<MenuItem
										key={search}
										icon={ClockCircleIcon}
										label={search}
										onPress={() => setText(search)}
									/>
								))}
								{latest.length > 0 && <MenuHeading>Recent notes</MenuHeading>}
								{latest.map((item) => (
									<MenuItem
										key={item.id}
										icon={FileTextIcon}
										label={item.title}
										onPress={() => openNote(item.id)}
									/>
								))}
							</>
						) : (
							<>
								{titles.length > 0 && <MenuHeading>Titles</MenuHeading>}
								{titles.map((item) => (
									<MenuItem
										key={item.id}
										icon={FileTextIcon}
										label={item.title}
										onPress={() =>
											item.kind === "folder"
												? router.push({
														pathname: "/folder/[id]",
														params: { id: item.id },
													})
												: openNote(item.id)
										}
									/>
								))}
								{groups.map(
									(group) =>
										group.hits.length > 0 && (
											<View key={group.title}>
												<MenuHeading>{group.title}</MenuHeading>
												{group.hits.map(({ match, document, page, index }) => (
													<SearchHit
														key={page.id}
														page={page}
														title={`${document.title}, page ${index + 1}`}
														snippet={match.snippet}
														onPress={() =>
															openNote(document.id, { page: page.id, q: query })
														}
													/>
												))}
											</View>
										),
								)}
								{titles.length === 0 && hits.length === 0 && (
									<AppText tone="muted" className="px-4 py-16 text-center">
										Nothing found for “{query}”
									</AppText>
								)}
							</>
						)}
					</ScrollView>
				)}
			</HeaderScreen>
		</View>
	);
};

export default SearchScreen;
