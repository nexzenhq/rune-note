import { type ReactNode, type Ref, useState } from "react";
import { type HostInstance, Pressable, View } from "react-native";

import { AppText } from "@/components/ui/AppText";
import {
	AltArrowDownIcon,
	AltArrowUpIcon,
	ArrowLeftIcon,
	HeartIcon,
	HeartOutlineIcon,
	MagnifierIcon,
	WidgetIcon,
} from "@/components/ui/icons";
import { type Anchor, Popover, useMeasure } from "@/components/ui/Popover";
import { Icon } from "@/components/ui/styled";
import { WindowControlsSpace } from "@/components/ui/WindowControlsSpace";
import type { NoteDocument } from "@/types/library";

import { BarButton, NavTone } from "./Bar";
import { NoteDetails } from "./NoteDetails";

interface NavStartProps {
	onBack: () => void;
	onOverview: () => void;
	onSearch: () => void;
	/** Around the search button, for the panel that points at it. */
	searchRef: Ref<HostInstance>;
	shareMenu: ReactNode;
}

/** Back, pages, search and export. */
export const NavStart = ({
	onBack,
	onOverview,
	onSearch,
	searchRef,
	shareMenu,
}: NavStartProps) => (
	<>
		<BarButton icon={ArrowLeftIcon} label="Back to documents" onPress={onBack} />
		<BarButton icon={WidgetIcon} label="All pages" onPress={onOverview} />
		<View ref={searchRef} collapsable={false} className="h-full">
			<BarButton icon={MagnifierIcon} label="Search in this note" onPress={onSearch} />
		</View>
		{shareMenu}
	</>
);

interface NavEndProps {
	favourite: boolean;
	onFavourite: () => void;
	addMenu: ReactNode;
	viewMenu: ReactNode;
	moreMenu: ReactNode;
}

/** Favourite the note, add a page, layout and settings. */
export const NavEnd = ({
	favourite,
	onFavourite,
	addMenu,
	viewMenu,
	moreMenu,
}: NavEndProps) => (
	<>
		<BarButton
			icon={favourite ? HeartIcon : HeartOutlineIcon}
			label={favourite ? "Remove from favourites" : "Add to favourites"}
			onPress={onFavourite}
		/>
		{addMenu}
		{viewMenu}
		{moreMenu}
	</>
);

interface NavBarProps {
	document: NoteDocument;
	current: number;
	start: ReactNode;
	end: ReactNode;
	/** The buttons may have moved. */
	onMove: () => void;
}

/** The brown bar of the docked layout, with the note's name in the middle. */
export const NavBar = ({ document, current, start, end, onMove }: NavBarProps) => {
	const [anchor, setAnchor] = useState<Anchor | null>(null);
	const close = () => setAnchor(null);
	const measure = useMeasure();
	return (
		<View onLayout={onMove} className="h-[46px] flex-row items-center bg-nav px-3">
			<NavTone>
				<WindowControlsSpace />
				{/* The sides share the space left over, so a long title is what gives way. */}
				<View onLayout={onMove} className="h-full shrink-0 grow basis-40 flex-row">
					{start}
				</View>
				<Pressable
					accessibilityRole="button"
					accessibilityLabel={`${document.title}, page ${current + 1} of ${document.pages.length}`}
					onPress={(event) =>
						// Points at the chevron, which ends 12 before the button does.
						measure(event, ({ x, y, width, height }) =>
							setAnchor({
								x: x + width - 32,
								y: y + (height - 20) / 2,
								width: 20,
								height: 20,
							}),
						)
					}
					className="h-full shrink flex-row items-center gap-1.5 px-3 active:opacity-60"
				>
					<AppText
						variant="callout"
						numberOfLines={1}
						className="shrink font-sans-semibold text-nav-foreground"
					>
						{document.title}
					</AppText>
					<Icon
						icon={anchor ? AltArrowUpIcon : AltArrowDownIcon}
						colorClassName="accent-nav-foreground"
					/>
				</Pressable>
				<View className="h-full shrink-0 grow basis-40 flex-row justify-end">{end}</View>
			</NavTone>
			<Popover anchor={anchor} onClose={close} width={316}>
				<NoteDetails document={document} current={current} onClose={close} />
			</Popover>
		</View>
	);
};
