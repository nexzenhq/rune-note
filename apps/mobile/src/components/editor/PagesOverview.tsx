import {
	AltArrowDownIcon,
	ArrowLeftIcon,
	ArrowRightIcon,
	BookmarkIcon,
	CheckCircleIcon,
	CloseIcon,
	CopyIcon,
	FileSendIcon,
	ListUnorderedIcon,
	TrashIcon,
} from "@/components/ui/icons";
import { useState } from "react";
import { FlatList, Pressable, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { PageThumb } from "@/components/PageThumb";
import { AppText } from "@/components/ui/AppText";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { HeaderScreen } from "@/components/ui/HeaderScreen";
import { IconButton } from "@/components/ui/IconButton";
import { MenuDivider, MenuItem } from "@/components/ui/MenuItem";
import { type Anchor, measure, Popover } from "@/components/ui/Popover";
import { PromptDialog } from "@/components/ui/PromptDialog";
import { Segmented } from "@/components/ui/Segmented";
import { Icon } from "@/components/ui/styled";
import { WindowControlsSpace } from "@/components/ui/WindowControlsSpace";
import { cn } from "@/lib/cn";
import { sharePdf } from "@/services/files";
import {
	deletePages,
	duplicatePages,
	movePage,
	updatePages,
} from "@/stores/library-store";
import { attempt, notify } from "@/stores/notice-store";
import type { NoteDocument, Page } from "@/types/library";

interface PagesOverviewProps {
	document: NoteDocument;
	current: number;
	onOpen: (index: number) => void;
	onClose: () => void;
}

type Tab = "all" | "bookmarks" | "outline";
const TABS: { value: Tab; label: string }[] = [
	{ value: "all", label: "Pages" },
	{ value: "bookmarks", label: "Bookmarks" },
	{ value: "outline", label: "Outline" },
];

interface TileProps {
	page: Page;
	index: number;
	width: number;
	current: boolean;
	selected?: boolean;
	onPress: () => void;
	onLongPress: () => void;
	onMenu?: (anchor: Anchor) => void;
}

const PageTile = ({
	page,
	index,
	width,
	current,
	selected,
	onPress,
	onLongPress,
	onMenu,
}: TileProps) => {
	return (
		<View className="items-center" style={{ width }}>
			<Pressable
				accessibilityRole="button"
				accessibilityLabel={`Page ${index + 1}`}
				accessibilityState={{ selected: selected ?? current }}
				onPress={onPress}
				onLongPress={onLongPress}
				className={cn(
					"rounded-lg border-2 p-0.5",
					current || selected ? "border-accent" : "border-transparent",
				)}
			>
				<PageThumb page={page} width={width - 24} />
				{page.bookmarked && (
					<View className="absolute top-0 right-2">
						<Icon icon={BookmarkIcon} size={22} colorClassName="accent-accent" />
					</View>
				)}
				{selected && (
					<View className="absolute right-2 bottom-2 rounded-full bg-accent">
						<Icon
							icon={CheckCircleIcon}
							size={26}
							colorClassName="accent-accent-foreground"
						/>
					</View>
				)}
			</Pressable>
			<Pressable
				accessibilityRole="button"
				accessibilityLabel={`Options for page ${index + 1}`}
				disabled={!onMenu}
				onPress={(event) => onMenu && measure(event, onMenu)}
				className="min-h-10 flex-row items-center gap-1 px-3"
			>
				<AppText variant="caption" tone={current ? "accent" : "muted"}>
					{index + 1}
				</AppText>
				{onMenu && (
					<Icon icon={AltArrowDownIcon} size={14} colorClassName="accent-accent" />
				)}
			</Pressable>
		</View>
	);
};

/** Grid of every page, with bookmarks and the outline one tap away. */
export const PagesOverview = ({
	document,
	current,
	onOpen,
	onClose,
}: PagesOverviewProps) => {
	const insets = useSafeAreaInsets();
	const window = useWindowDimensions();
	const [tab, setTab] = useState<Tab>("all");
	const [selection, setSelection] = useState<string[] | null>(null);
	const [menu, setMenu] = useState<{ page: Page; index: number; anchor: Anchor } | null>(
		null,
	);
	const [naming, setNaming] = useState<Page | null>(null);
	const [doomed, setDoomed] = useState<string[] | null>(null);

	const padding = 16;
	const available = window.width - insets.left - insets.right - padding * 2;
	const columns = Math.max(3, Math.floor(available / 170));
	const cell = available / columns;
	const numbered = document.pages.map((page, index) => ({ page, index }));
	const shown =
		tab === "bookmarks" ? numbered.filter(({ page }) => page.bookmarked) : numbered;
	const outline = numbered.filter(({ page }) => page.outline);

	const toggle = (id: string) =>
		setSelection((picked) =>
			picked?.includes(id)
				? picked.filter((other) => other !== id)
				: [...(picked ?? []), id],
		);
	const exportPages = (ids: string[]) => {
		notify("Preparing PDF");
		void attempt(() =>
			sharePdf(
				document,
				document.pages.filter((page) => ids.includes(page.id)),
			),
		);
	};
	const emptyText =
		tab === "bookmarks"
			? "Bookmarked pages show up here."
			: "Add a page to the outline from its menu.";

	return (
		<View className="absolute inset-0 bg-screen">
			<HeaderScreen
				header={
					<View className="flex-row items-center gap-1 px-2 pb-1">
						<WindowControlsSpace />
						<IconButton
							icon={CloseIcon}
							label={selection ? "Stop selecting" : "Close"}
							onPress={() => (selection ? setSelection(null) : onClose())}
						/>
						{selection ? (
							<>
								<AppText variant="headline" className="flex-1 px-2">
									{selection.length} selected
								</AppText>
								<IconButton
									icon={FileSendIcon}
									label="Export"
									disabled={selection.length === 0}
									onPress={() => exportPages(selection)}
								/>
								<IconButton
									icon={CopyIcon}
									label="Duplicate"
									disabled={selection.length === 0}
									onPress={() => {
										void attempt(() => duplicatePages(document.id, selection));
										setSelection(null);
									}}
								/>
								<IconButton
									icon={BookmarkIcon}
									label="Bookmark"
									disabled={selection.length === 0}
									onPress={() => {
										updatePages(document.id, selection, { bookmarked: true });
										setSelection(null);
									}}
								/>
								<IconButton
									icon={TrashIcon}
									label="Delete"
									disabled={selection.length === 0}
									onPress={() => setDoomed(selection)}
								/>
							</>
						) : (
							<>
								<View className="flex-1 items-center">
									<Segmented
										className="w-full max-w-sm"
										options={TABS}
										value={tab}
										onChange={setTab}
									/>
								</View>
								<IconButton
									icon={CheckCircleIcon}
									label="Select pages"
									onPress={() => setSelection([])}
								/>
							</>
						)}
					</View>
				}
			>
				{(top) =>
					tab === "outline" ? (
						<FlatList
							data={outline}
							keyExtractor={({ page }) => page.id}
							contentContainerClassName="w-full max-w-2xl self-center"
							contentContainerStyle={{ paddingTop: top + 8, paddingBottom: 8 }}
							ListEmptyComponent={
								<AppText tone="muted" className="py-20 text-center">
									{emptyText}
								</AppText>
							}
							renderItem={({ item: { page, index } }) => (
								<MenuItem
									icon={ListUnorderedIcon}
									label={page.outline ?? ""}
									detail={`Page ${index + 1}`}
									checked={index === current}
									onPress={() => onOpen(index)}
								/>
							)}
						/>
					) : (
						<FlatList
							key={columns}
							data={shown}
							numColumns={columns}
							keyExtractor={({ page }) => page.id}
							initialScrollIndex={
								tab === "all" && current >= columns * 2
									? // One row early, as the first one is under the header.
										Math.floor(current / columns) - 1
									: undefined
							}
							onScrollToIndexFailed={() => undefined}
							contentContainerStyle={{
								padding,
								paddingTop: top + padding,
								paddingLeft: padding + insets.left,
								paddingBottom: insets.bottom + 24,
							}}
							ListEmptyComponent={
								<AppText tone="muted" className="py-20 text-center">
									{emptyText}
								</AppText>
							}
							renderItem={({ item: { page, index } }) => (
								<PageTile
									page={page}
									index={index}
									width={cell}
									current={!selection && index === current}
									selected={selection?.includes(page.id)}
									onPress={() => (selection ? toggle(page.id) : onOpen(index))}
									onLongPress={() => toggle(page.id)}
									onMenu={
										selection ? undefined : (anchor) => setMenu({ page, index, anchor })
									}
								/>
							)}
						/>
					)
				}
			</HeaderScreen>
			{menu && (
				<Popover anchor={menu.anchor} onClose={() => setMenu(null)} width={250}>
					<MenuItem
						icon={BookmarkIcon}
						label={menu.page.bookmarked ? "Remove bookmark" : "Bookmark"}
						onPress={() => {
							updatePages(document.id, [menu.page.id], {
								bookmarked: !menu.page.bookmarked,
							});
							setMenu(null);
						}}
					/>
					<MenuItem
						icon={ListUnorderedIcon}
						label={menu.page.outline ? "Remove from outline" : "Add to outline"}
						onPress={() => {
							if (menu.page.outline)
								updatePages(document.id, [menu.page.id], { outline: undefined });
							else setNaming(menu.page);
							setMenu(null);
						}}
					/>
					<MenuItem
						icon={CopyIcon}
						label="Duplicate"
						onPress={() => {
							void attempt(() => duplicatePages(document.id, [menu.page.id]));
							setMenu(null);
						}}
					/>
					<MenuItem
						icon={ArrowLeftIcon}
						label="Move earlier"
						disabled={menu.index === 0}
						onPress={() => {
							movePage(document.id, menu.index, menu.index - 1);
							setMenu(null);
						}}
					/>
					<MenuItem
						icon={ArrowRightIcon}
						label="Move later"
						disabled={menu.index === document.pages.length - 1}
						onPress={() => {
							movePage(document.id, menu.index, menu.index + 1);
							setMenu(null);
						}}
					/>
					<MenuItem
						icon={FileSendIcon}
						label="Export as PDF"
						onPress={() => {
							exportPages([menu.page.id]);
							setMenu(null);
						}}
					/>
					<MenuDivider />
					<MenuItem
						icon={TrashIcon}
						danger
						label="Delete"
						onPress={() => {
							setDoomed([menu.page.id]);
							setMenu(null);
						}}
					/>
				</Popover>
			)}
			{naming && (
				<PromptDialog
					title="Name this section"
					action="Add"
					onSubmit={(outlineTitle) =>
						updatePages(document.id, [naming.id], { outline: outlineTitle })
					}
					onClose={() => setNaming(null)}
				/>
			)}
			{doomed && (
				<ConfirmDialog
					title={
						doomed.length === 1 ? "Delete this page?" : `Delete ${doomed.length} pages?`
					}
					message={`You can bring ${doomed.length === 1 ? "it" : "them"} back from the trash.`}
					action="Delete"
					onConfirm={() => {
						deletePages(document.id, doomed);
						setSelection(null);
					}}
					onClose={() => setDoomed(null)}
				/>
			)}
		</View>
	);
};
