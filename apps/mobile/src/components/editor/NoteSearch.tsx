import { useState } from "react";
import { FlatList, Pressable, useWindowDimensions, View } from "react-native";

import { PageThumb } from "@/components/PageThumb";
import { AppText } from "@/components/ui/AppText";
import { AltArrowDownIcon, AltArrowUpIcon, CloseIcon } from "@/components/ui/icons";
import { MenuDivider } from "@/components/ui/MenuItem";
import { Panel, PANEL_GAP } from "@/components/ui/Panel";
import { type Anchor, PANEL_LEAD } from "@/components/ui/Popover";
import { TextField } from "@/components/ui/TextField";
import type { PageMatch } from "@/lib/search";
import type { NoteDocument, Page } from "@/types/library";

import { BarButton } from "./Bar";

interface NoteSearchProps {
	document: NoteDocument;
	query: string;
	matches: PageMatch[];
	/** Which of `matches` is showing. */
	position: number;
	/** The search button. */
	anchor: Anchor;
	onChange: (query: string) => void;
	onStep: (direction: 1 | -1) => void;
	onOpen: (index: number) => void;
	onClose: () => void;
}

const WIDTH = 383;
const MARGIN = 12;
const CROP = 96;
/** Page width in the results, large enough to read the word that was found. */
const ZOOMED = 260;

/** The part of a page around its first match, with the matches marked. */
const MatchCrop = ({ page, match }: { page: Page; match: PageMatch }) => {
	const scale = ZOOMED / page.width;
	const first = match.highlights[0];
	const offset = (start: number, size: number) =>
		-Math.min(Math.max(0, start * scale - CROP / 3), Math.max(0, size * scale - CROP));
	return (
		<View
			className="overflow-hidden rounded-md bg-white"
			style={{ width: CROP, height: CROP }}
		>
			<View
				style={{
					left: offset(first?.x ?? 0, page.width),
					top: offset(first?.y ?? 0, page.height),
				}}
			>
				<PageThumb page={page} width={ZOOMED} className="rounded-none" />
				{match.highlights.map(({ x, y, width, height }, index) => (
					<View
						key={index}
						className="absolute rounded-sm bg-amber-400/40"
						style={{
							left: x * scale,
							top: y * scale,
							width: width * scale,
							height: height * scale,
						}}
					/>
				))}
			</View>
		</View>
	);
};

/**
 * Find in this note: handwriting, typed text and PDF text. Not a popover, so the page can be
 * scrolled and written on while the matches are marked.
 */
export const NoteSearch = ({
	document,
	query,
	matches,
	position,
	anchor,
	onChange,
	onStep,
	onOpen,
	onClose,
}: NoteSearchProps) => {
	const window = useWindowDimensions();
	const [height, setHeight] = useState(0);
	/** Opening a match folds the list away, as it would cover what was found. */
	const [folded, setFolded] = useState(query !== "");
	const width = Math.min(WIDTH, window.width - MARGIN * 2);
	const center = anchor.x + anchor.width / 2;
	const left = Math.min(
		Math.max(MARGIN, center - PANEL_LEAD),
		window.width - width - MARGIN,
	);
	const edge = anchor.y + anchor.height + PANEL_GAP;
	const searched = query.trim() !== "";
	const total = matches.length;
	const numbers = new Map(document.pages.map((page, index) => [page.id, index]));
	return (
		<Panel
			left={left}
			top={edge}
			width={width}
			height={height}
			maxHeight={(window.height - edge) * 0.8}
			target={center}
			live
			onLayout={(event) => setHeight(event.nativeEvent.layout.height)}
		>
			<View className="h-[69px] flex-row items-center pr-2 pl-[17px]">
				<TextField
					autoFocus={query === ""}
					className="mr-1 min-h-9 flex-1 rounded-lg py-0"
					value={query}
					onChangeText={(text) => {
						setFolded(false);
						onChange(text);
					}}
					onFocus={() => setFolded(false)}
					placeholder="Search pages"
					autoCorrect={false}
					returnKeyType="search"
					onSubmitEditing={() => {
						setFolded(true);
						onStep(1);
					}}
				/>
				{total > 0 && (
					<>
						<BarButton
							icon={AltArrowDownIcon}
							label="Next match"
							onPress={() => onStep(1)}
						/>
						<BarButton
							icon={AltArrowUpIcon}
							label="Previous match"
							onPress={() => onStep(-1)}
						/>
					</>
				)}
				<BarButton icon={CloseIcon} label="Close search" onPress={onClose} />
			</View>
			{searched && !folded && total > 0 && (
				<FlatList
					data={matches}
					keyExtractor={({ pageId }) => pageId}
					keyboardShouldPersistTaps="handled"
					className="shrink grow-0"
					ItemSeparatorComponent={MenuDivider}
					initialNumToRender={6}
					renderItem={({ item }) => {
						const index = numbers.get(item.pageId) ?? 0;
						const page = document.pages[index];
						return page ? (
							<Pressable
								accessibilityRole="button"
								accessibilityLabel={`Page ${index + 1}, ${item.snippet}`}
								onPress={() => {
									setFolded(true);
									onOpen(index);
								}}
								className="flex-row items-center gap-4 px-4 py-2.5 active:bg-raised"
							>
								<View className="flex-1 gap-1">
									<AppText className="text-base">Page {index + 1}</AppText>
									<AppText tone="muted" numberOfLines={3}>
										{item.snippet}
									</AppText>
								</View>
								<MatchCrop page={page} match={item} />
							</Pressable>
						) : null;
					}}
				/>
			)}
			{searched && (
				<AppText tone="muted" className="px-5 pt-1 pb-3.5">
					{total === 0
						? "No matches"
						: folded
							? `${position + 1} of ${total} ${total === 1 ? "page" : "pages"}`
							: `Found on ${total} ${total === 1 ? "page" : "pages"}`}
				</AppText>
			)}
		</Panel>
	);
};
