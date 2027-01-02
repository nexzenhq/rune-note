import * as Clipboard from "expo-clipboard";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { shareAsync } from "expo-sharing";
import { StatusBar } from "expo-status-bar";
import { useEffect, useMemo, useRef, useState } from "react";
import {
	BackHandler,
	type HostInstance,
	Pressable,
	useColorScheme,
	useWindowDimensions,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AddPageMenu } from "@/components/editor/AddPageMenu";
import { BarDivider, NarrowButtons, Pill } from "@/components/editor/Bar";
import { Eyedropper } from "@/components/editor/Eyedropper";
import { MoreMenu } from "@/components/editor/MoreMenu";
import { NavBar, NavEnd, NavStart } from "@/components/editor/NavBar";
import { NoteSearch } from "@/components/editor/NoteSearch";
import { PagesOverview } from "@/components/editor/PagesOverview";
import { SelectionMenu } from "@/components/editor/SelectionMenu";
import { ShareMenu } from "@/components/editor/ShareMenu";
import { TabStrip } from "@/components/editor/TabStrip";
import { MoreBar, ToolBar } from "@/components/editor/ToolBar";
import { ViewMenu } from "@/components/editor/ViewMenu";
import { stripHeight, ZoomWindowBar } from "@/components/editor/ZoomWindowBar";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { type Anchor, CloseOpenPanel, measure } from "@/components/ui/Popover";
import { Segmented } from "@/components/ui/Segmented";
import { TextField } from "@/components/ui/TextField";
import { EdgeFade } from "@/components/ui/EdgeFade";
import { useWindowControls } from "@/components/ui/WindowControlsSpace";
import { usePageTextSearch } from "@/hooks/usePageTextSearch";
import { toArgb } from "@/lib/color";
import { THEME_COLORS } from "@/lib/design-tokens";
import { arrangeEditor } from "@/lib/editor-layout";
import { isIpad } from "@/lib/ipad";
import { LANGUAGES } from "@/lib/languages";
import { nextPage } from "@/lib/next-page";
import { pageSpec } from "@/lib/page-spec";
import { matchPage } from "@/lib/search";
import {
	type ImportedPicture,
	RihaInk,
	type RihaInkRef,
	RihaInkView,
	type SelectionEvent,
	type TextEditingEvent,
} from "@/modules/riha-ink";
import { pickPictures, takePhoto } from "@/services/files";
import { pageEdited } from "@/services/indexer";
import { deferOtaReload } from "@/lib/ota";
import {
	getDocument,
	insertPages,
	setLastPage,
	setLastPosition,
	toggleStar,
	touchDocument,
	useLibraryStore,
} from "@/stores/library-store";
import { attempt, notify } from "@/stores/notice-store";
import { bumpPage } from "@/stores/page-revs-store";
import {
	closeTab,
	openTab,
	updateSettings,
	useSettingsStore,
} from "@/stores/settings-store";
import {
	addColor,
	type InkTool,
	isInkTool,
	selectTool,
	toolSpec,
	updateTool,
	useToolStore,
} from "@/stores/tool-store";
import type { NoteDocument } from "@/types/library";

const hexOf = (argb: number) => `#${(argb & 0xffffff).toString(16).padStart(6, "0")}`;

const NoteScreen = () => {
	const { id } = useLocalSearchParams<{ id: string }>();
	const document = useLibraryStore((state) => state.items[id]);
	if (document?.kind !== "document" || document.trashedAt !== null)
		return <Redirect href="/" />;
	return <Editor document={document} />;
};

const Editor = ({ document }: { document: NoteDocument }) => {
	const router = useRouter();
	const insets = useSafeAreaInsets();
	const windowControls = useWindowControls();
	const window = useWindowDimensions();
	const params = useLocalSearchParams<{ page?: string; q?: string }>();
	const { id, pages } = document;
	const ink = useRef<RihaInkRef>(null);

	const { vertical, fingerMode, stylusSeen, languages, tabs, openTabs, editorLayout } =
		useSettingsStore();
	const toolState = useToolStore();
	const [reading, setReading] = useState(false);
	const [zoomWindow, setZoomWindow] = useState(false);
	/** Hides the toolbars. */
	const [focus, setFocus] = useState(false);
	/** Whether the second bar shows, with all colours and widths. */
	const [more, setMore] = useState(false);
	/** Middle of the floating tool bar, which the second bar lines up with. */
	const [toolsMiddle, setToolsMiddle] = useState<number | null>(null);
	/** The tool the eyedropper picks a colour for, while it is on. */
	const [picking, setPicking] = useState<InkTool | null>(null);
	if (picking && picking !== toolState.active) setPicking(null);
	const [overview, setOverview] = useState(false);
	const [query, setQuery] = useState<string | null>(params.q ?? null);
	const [current, setCurrent] = useState(document.lastPage);
	const [history, setHistory] = useState({ canUndo: false, canRedo: false });
	const [selection, setSelection] = useState<SelectionEvent>({ active: false });
	const [pasteAt, setPasteAt] = useState<{ x: number; y: number } | null>(null);
	const [converted, setConverted] = useState<string | null>(null);
	const searchButton = useRef<HostInstance>(null);
	/** Where the search button is, while the search is open. */
	const [searchAnchor, setSearchAnchor] = useState<Anchor | null>(null);
	const [canvas, setCanvas] = useState({ width: 0, height: 0 });

	const accent = toArgb(
		THEME_COLORS[useColorScheme() === "dark" ? "dark" : "light"].accent,
	);
	const fingerDraws = fingerMode === "draw" || (fingerMode === "auto" && !stylusSeen);
	const specs = useMemo(() => pages.map(pageSpec), [pages]);
	const tool = useMemo(
		() => (reading ? ({ type: "hand" } as const) : toolSpec(toolState)),
		[reading, toolState],
	);
	const requested = params.page ? pages.findIndex((page) => page.id === params.page) : -1;
	const [initialPage] = useState(requested >= 0 ? requested : document.lastPage);
	const [initialPosition] = useState(
		requested >= 0 ? null : (document.lastPosition ?? null),
	);
	const found = usePageTextSearch(query ?? "");
	const matches = useMemo(() => {
		const lines = new Map(found.rows.map((row) => [row.pageId, row.lines]));
		return pages.flatMap(
			(page) => matchPage(page.id, lines.get(page.id) ?? [], found.query) ?? [],
		);
	}, [found.query, found.rows, pages]);
	const highlights = useMemo(
		() => matches.flatMap((match) => match.highlights),
		[matches],
	);
	const matchIndex = Math.max(
		0,
		matches.findIndex((match) => match.pageId === pages[current]?.id),
	);

	const items = useLibraryStore((state) => state.items);
	const tabNotes = openTabs.flatMap((tab) => {
		const item = items[tab];
		return item?.kind === "document" && item.trashedAt === null ? [item] : [];
	});

	const tabStrip = tabs && tabNotes.length > 1 && !reading && !focus;
	const strip = zoomWindow ? stripHeight(canvas.height) : 0;
	const { layout, phone, top, bottom, barTop, barBottom, oneBar } = arrangeEditor({
		width: window.width,
		// The tab strip already keeps clear of the status bar and the window buttons.
		insets: tabStrip ? { ...insets, top: 0 } : insets,
		// A full-screen iPad has no window buttons, but the bars stay at the height they have in a window.
		controls: tabStrip ? 0 : windowControls.middle || (isIpad ? insets.top + 22 : 0),
		choice: focus ? "focus" : editorLayout,
		strip,
		more,
		reading,
	});
	const docked = layout === "docked";
	// On an iPad past the first bar, as the clock is up there too. On Android only a short one, and none while
	// picking a colour, which is read from the screen.
	const androidFade = picking ? 0 : 56;
	const fade = docked || tabStrip ? 0 : isIpad ? top + 56 : androidFade;
	/** The window buttons sit left of the floating bars. */
	const besideControls = windowControls.width > 0 && !tabStrip;
	const barsLeft = (besideControls ? windowControls.width : 0) + 12;
	// oxlint-disable-next-line riha/no-unreasoned-state-sync -- records the open note in persisted settings
	useEffect(() => {
		if (!tabs) return;
		for (const closed of openTab(id)) void RihaInk.closeDocument(closed, []);
	}, [id, tabs]);
	// oxlint-disable-next-line riha/no-unreasoned-state-sync -- frees native memory once the note is left, unless it stays open as a tab
	useEffect(
		() => () => {
			const settings = useSettingsStore.getState();
			if (settings.tabs && settings.openTabs.includes(id)) return;
			const pageIds = getDocument(id)?.pages.map((page) => page.id) ?? [];
			void RihaInk.closeDocument(id, pageIds);
		},
		[id],
	);
	// oxlint-disable-next-line riha/no-unreasoned-state-sync -- keeps background OTA reloads from wiping the open editor's undo stack
	useEffect(() => deferOtaReload(), []);
	// oxlint-disable-next-line riha/no-unreasoned-state-sync -- Android's back button is outside React
	useEffect(() => {
		if (!overview && !focus) return;
		const handler = BackHandler.addEventListener("hardwareBackPress", () => {
			setOverview(false);
			setFocus(false);
			return true;
		});
		return () => handler.remove();
	}, [overview, focus]);

	const goTo = (index: number) => {
		setOverview(false);
		void ink.current?.goToPage(index, true);
	};
	// New pages reach the native view on the next render, so wait a beat before going there.
	const goToNew = (index: number) => setTimeout(() => goTo(index), 80);
	const stepMatch = (direction: 1 | -1) => {
		const onMatch = matches[matchIndex]?.pageId === pages[current]?.id;
		const next = onMatch
			? (matchIndex + direction + matches.length) % matches.length
			: matchIndex;
		const index = pages.findIndex((page) => page.id === matches[next]?.pageId);
		if (index >= 0) goTo(index);
	};
	// oxlint-disable-next-line riha/no-unreasoned-state-sync -- scrolls the native view to the first match of a new search
	useEffect(() => {
		if (matches.length === 0) return;
		if (matches.some((match) => match.pageId === pages[current]?.id)) return;
		const index = pages.findIndex((page) => page.id === matches[0]?.pageId);
		if (index >= 0) void ink.current?.goToPage(index, true);
		// oxlint-disable-next-line react-hooks/exhaustive-deps -- only a new result may move the page
	}, [found.rows]);
	const switchTo = (tab: string) => {
		if (tab !== id) router.replace({ pathname: "/note/[id]", params: { id: tab } });
	};
	const handleCloseTab = (tab: string) => {
		const others = tabNotes.filter((other) => other.id !== tab);
		if (tab === id) {
			const next = others.at(-1);
			if (next) switchTo(next.id);
			else router.back();
		} else void RihaInk.closeDocument(tab, []);
		closeTab(tab);
	};
	const placePicture = async (picture: ImportedPicture | null | undefined) => {
		if (!picture) return;
		selectTool("picture");
		await ink.current?.insertPicture(picture.file, picture.width, picture.height);
	};
	const handleTextEditing = (event: TextEditingEvent) => {
		// Opening an existing box loads its style into the toolbar.
		if (!event.active) return;
		updateTool("text", {
			color: hexOf(event.color),
			size: event.fontSize,
			font: event.font,
			bold: event.bold,
			italic: event.italic,
			align: event.align,
			background: event.background === 0 ? null : hexOf(event.background),
		});
	};
	/** The recognizer cannot tell languages apart, so it starts with the one used last. */
	const handleConvert = (language = languages[0] ?? "en-US") =>
		void attempt(async () => {
			// Opens the empty dialog on iPad, to try its design before reading works there.
			if (isIpad) return setConverted("");
			const text = await ink.current?.readSelection(language);
			// Even without a result, so another language can be tried.
			if (text || languages.length > 1) setConverted(text ?? "");
			else notify("No handwriting could be read here");
		});

	const closeSearch = () => {
		setQuery(null);
		setSearchAnchor(null);
	};
	const placeSearch = () =>
		searchButton.current &&
		measure({ currentTarget: searchButton.current }, setSearchAnchor, 20);
	/** The window can change size while the search is open, which moves its button. */
	const handleNavMove = () => {
		if (query !== null) placeSearch();
	};
	const viewMenu = (
		<ViewMenu
			layout={layout}
			phone={phone}
			reading={reading}
			onLayout={(next) => {
				setFocus(next === "focus");
				if (next !== "focus") return updateSettings({ editorLayout: next });
				setZoomWindow(false);
				closeSearch();
			}}
			onReading={(next) => {
				setReading(next);
				setZoomWindow(false);
			}}
		/>
	);
	const navStart = (
		<NavStart
			onBack={() => (router.canGoBack() ? router.back() : router.replace("/"))}
			onOverview={() => setOverview(true)}
			searchRef={searchButton}
			onSearch={() => {
				if (query !== null) return closeSearch();
				placeSearch();
				setQuery("");
			}}
			shareMenu={<ShareMenu document={document} current={current} />}
		/>
	);
	const navEnd = (
		<NavEnd
			favourite={document.starred}
			onFavourite={() => toggleStar(id)}
			addMenu={<AddPageMenu document={document} current={current} onAdded={goToNew} />}
			viewMenu={viewMenu}
			moreMenu={
				<MoreMenu
					document={document}
					current={current}
					fingerDraws={fingerDraws}
					withDetails={!docked}
					onGoTo={goTo}
					onClearPage={() => void ink.current?.clearPage(false)}
				/>
			}
		/>
	);
	// The other tools have nothing to add to what is next to the tools already.
	const hasMore = !oneBar || isInkTool(toolState.active) || toolState.active === "text";
	const middle = toolsMiddle ?? canvas.width / 2;
	/** From there to the nearest edge of the screen. */
	const reach = Math.min(middle, canvas.width - middle) - 12;
	const moreBar = !reading && more && hasMore && (
		<MoreBar
			eyedropper={{
				active: picking !== null,
				onPress: () =>
					setPicking(picking || !isInkTool(toolState.active) ? null : toolState.active),
			}}
		/>
	);
	const toolBar = !reading && (
		<ToolBar
			// A bar that moves closes its open panel, which would point at the old place.
			key={`${layout} ${oneBar}`}
			place={docked ? "docked" : phone ? "bottom" : "top"}
			oneBar={oneBar}
			more={more && hasMore}
			onMore={
				hasMore
					? () => {
							setMore(!more);
							setPicking(null);
						}
					: undefined
			}
			zoomWindow={zoomWindow}
			onZoomWindow={() => setZoomWindow(!zoomWindow)}
			canUndo={history.canUndo}
			canRedo={history.canRedo}
			onUndo={() => void ink.current?.undo()}
			onRedo={() => void ink.current?.redo()}
			onPicture={() =>
				void attempt(async () => placePicture((await pickPictures(false))[0]))
			}
			onCamera={() => void attempt(async () => placePicture(await takePhoto()))}
			onClearPage={() => void ink.current?.clearPage(false)}
			onLayout={({ nativeEvent: { layout: bar } }) =>
				setToolsMiddle(bar.x + bar.width / 2)
			}
			onElement={(element) =>
				void attempt(async () => ink.current?.insertElement(element))
			}
		/>
	);

	return (
		<CloseOpenPanel value={closeSearch}>
			<View className="flex-1 bg-canvas">
				<StatusBar
					style={docked && !overview ? "light" : "auto"}
					hidden={!docked && !tabStrip && !overview}
				/>
				{docked && (
					<View className="bg-nav" style={{ paddingTop: insets.top }}>
						<NavBar
							document={document}
							current={current}
							start={navStart}
							end={navEnd}
							onMove={handleNavMove}
						/>
					</View>
				)}
				{tabStrip && (
					<View className="bg-screen" style={{ paddingTop: docked ? 0 : insets.top }}>
						<TabStrip
							first={!docked}
							documents={tabNotes}
							activeId={id}
							onSelect={switchTo}
							onClose={handleCloseTab}
						/>
					</View>
				)}
				{docked && toolBar}
				<View
					className="flex-1 overflow-hidden"
					onLayout={({ nativeEvent: { layout: area } }) => {
						setCanvas({ width: area.width, height: area.height });
						setPasteAt(null);
					}}
				>
					<EdgeFade
						top={{ height: fade, fade, opacity: isIpad ? 0.7 : 0.5 }}
						blur={7.7}
						tint="bar"
						className="bg-canvas"
					>
						<RihaInkView
							ref={ink}
							style={{ flex: 1 }}
							documentId={id}
							initialPage={initialPage}
							initialPosition={initialPosition}
							pages={specs}
							vertical={vertical}
							tool={tool}
							fingerDraws={fingerDraws}
							barTop={barTop}
							barBottom={barBottom}
							centered={phone}
							zoomWindow={zoomWindow}
							highlights={highlights}
							accent={accent}
							onHistoryChange={(event) => setHistory(event.nativeEvent)}
							onPageChange={({ nativeEvent: { index } }) => {
								setCurrent(index);
								setLastPage(id, index);
							}}
							onRest={({ nativeEvent: { page, x, y, zoom } }) =>
								setLastPosition(id, page, { x, y, zoom })
							}
							onPageSaved={({ nativeEvent }) => {
								bumpPage(nativeEvent.id);
								pageEdited(nativeEvent.id);
								touchDocument(id);
							}}
							onSelectionChange={({ nativeEvent }) => {
								setSelection(nativeEvent);
								setPasteAt(null);
							}}
							onEmptyTap={({ nativeEvent: { x, y, canPaste } }) =>
								setPasteAt(canPaste && !pasteAt ? { x, y } : null)
							}
							onPullPastEnd={() => {
								const latest = getDocument(id);
								if (!latest) return;
								const end = latest.pages.length;
								insertPages(id, end, [nextPage(latest, end - 1)]);
								goToNew(end);
							}}
							onToolFinished={() => {
								const { eraser, active, previous } = useToolStore.getState();
								if (active === "eraser" && eraser.returnToPen) selectTool(previous);
							}}
							onTextEditing={({ nativeEvent }) => handleTextEditing(nativeEvent)}
							onEraserToggle={() => {
								const { active, previous } = useToolStore.getState();
								selectTool(active === "eraser" ? previous : "eraser");
							}}
							onStylus={() => {
								if (!stylusSeen) updateSettings({ stylusSeen: true });
							}}
						/>
					</EdgeFade>
					{picking && !reading && (
						<Eyedropper
							colorAt={async (x, y) => (await ink.current?.colorAt(x, y)) ?? null}
							onPick={(color) => {
								addColor(picking, color);
								setPicking(null);
							}}
						/>
					)}
					{selection.active && (
						<SelectionMenu
							selection={selection}
							canvas={canvas}
							barTop={barTop}
							onAction={(action, color) =>
								void ink.current?.selectionAction(action, color ?? null)
							}
							onConvert={() => handleConvert()}
							onShare={() =>
								void attempt(async () => {
									const uri = await ink.current?.shareSelection();
									if (uri) await shareAsync(uri, { mimeType: "image/png" });
								})
							}
							onSaveElement={() =>
								void attempt(async () => {
									await ink.current?.saveSelectionAsElement();
									notify("Saved to Elements");
								})
							}
						/>
					)}
					{pasteAt && (
						<Pressable
							accessibilityRole="button"
							onPress={() => {
								void ink.current?.paste(pasteAt.x, pasteAt.y);
								setPasteAt(null);
							}}
							className="absolute h-11 justify-center rounded-xl border border-border bg-bar px-4 shadow-xl"
							style={{
								left: Math.min(Math.max(8, pasteAt.x - 36), canvas.width - 84),
								top: Math.max(barTop + 8, pasteAt.y - 56),
							}}
						>
							<AppText variant="callout" className="font-sans-medium">
								Paste
							</AppText>
						</Pressable>
					)}
					{zoomWindow && (
						<ZoomWindowBar
							bottom={Math.max(strip + 8, barBottom)}
							onStep={(direction) => void ink.current?.zoomWindowStep(direction)}
							onClose={() => setZoomWindow(false)}
						/>
					)}
					{layout === "floating" &&
						(phone ? (
							<>
								<Pill
									className="absolute right-3 justify-between"
									style={{ top, left: barsLeft }}
									onLayout={handleNavMove}
								>
									<NarrowButtons value={besideControls}>
										{navStart}
										<BarDivider />
										{navEnd}
									</NarrowButtons>
								</Pill>
								<View
									pointerEvents="box-none"
									className="absolute inset-x-3 items-center gap-1"
									style={{ bottom }}
								>
									{moreBar}
									{toolBar}
								</View>
							</>
						) : (
							<View
								pointerEvents="box-none"
								className="absolute inset-x-0 gap-1"
								style={{ top }}
							>
								<View
									pointerEvents="box-none"
									className="flex-row justify-center gap-2 pr-3"
									style={{ paddingLeft: barsLeft }}
								>
									<Pill onLayout={handleNavMove}>{navStart}</Pill>
									{toolBar || <View pointerEvents="none" className="grow" />}
									<Pill>{navEnd}</Pill>
								</View>
								<View
									pointerEvents="box-none"
									className="items-center"
									style={{ marginLeft: middle - reach, width: reach * 2 }}
								>
									{moreBar}
								</View>
							</View>
						))}
					{layout === "focus" && (
						<Pill className="absolute right-6" style={{ top }}>
							{viewMenu}
						</Pill>
					)}
				</View>
				{query !== null && searchAnchor && (
					<NoteSearch
						document={document}
						query={query}
						matches={matches}
						position={matchIndex}
						anchor={searchAnchor}
						onChange={setQuery}
						onStep={stepMatch}
						onOpen={goTo}
						onClose={closeSearch}
					/>
				)}
				{overview && (
					<PagesOverview
						document={document}
						current={current}
						onOpen={goTo}
						onClose={() => setOverview(false)}
					/>
				)}
				{converted !== null && (
					<Dialog title="Handwriting to text" onClose={() => setConverted(null)}>
						{languages.length > 1 && (
							<Segmented
								options={LANGUAGES.filter(({ tag }) => languages.includes(tag)).map(
									({ tag, label }) => ({ value: tag, label }),
								)}
								value={languages[0] ?? ""}
								onChange={(tag) => {
									updateSettings({
										languages: [tag, ...languages.filter((other) => other !== tag)],
									});
									handleConvert(tag);
								}}
							/>
						)}
						<TextField
							multiline
							value={converted}
							onChangeText={setConverted}
							className="max-h-72 min-h-28"
							placeholder="No handwriting could be read"
							accessibilityLabel="Converted text"
						/>
						<View className="flex-row justify-end gap-2">
							<Button
								label="Copy"
								onPress={() => {
									void Clipboard.setStringAsync(converted);
									setConverted(null);
									notify("Copied");
								}}
							/>
							<Button
								label="Add to page"
								tone="primary"
								onPress={() => {
									void ink.current?.insertText(converted);
									setConverted(null);
								}}
							/>
						</View>
					</Dialog>
				)}
			</View>
		</CloseOpenPanel>
	);
};

export default NoteScreen;
