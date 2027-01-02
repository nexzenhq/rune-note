import { useRouter } from "expo-router";
import { type ComponentProps, useState } from "react";
import { type GestureResponderEvent, type LayoutChangeEvent, View } from "react-native";

import {
	AltArrowDownIcon,
	AltArrowUpIcon,
	CameraIcon,
	EraserIcon,
	FaceScanSquareIcon,
	GalleryIcon,
	HighlighterIcon,
	LassoIcon,
	MicroscopeIcon,
	PenLineIcon,
	RedoIcon,
	RoutingIcon,
	SelectionIcon,
	TextFormatIcon,
	UndoIcon,
} from "@/components/ui/icons";
import { MenuDivider, MenuItem, MenuList } from "@/components/ui/MenuItem";
import { type Anchor, Popover, useMeasure } from "@/components/ui/Popover";
import type { SolarIcon } from "@/components/ui/styled";
import type { ToolType } from "@/modules/riha-ink";
import { isInkTool, selectTool, useToolStore } from "@/stores/tool-store";

import { BarButton, BarDivider, BarScroll, Pill } from "./Bar";
import { BarSplit } from "./BarSplit";
import { ElementsPanel } from "./ElementsPanel";
import { ToolOptions } from "./ToolOptions";
import { TOOL_SETTINGS } from "./ToolSettings";
import { ToolStrip } from "./ToolStrip";

interface ToolBarProps {
	/** Full width under the brown bar, or floating at the top or bottom of the page. */
	place: "docked" | "top" | "bottom";
	/** Puts a few colours and widths next to the tools. */
	oneBar: boolean;
	/** Whether the second bar shows, with all of them. */
	more: boolean;
	/** Without this the button for the second bar is off. */
	onMore?: () => void;
	zoomWindow: boolean;
	onZoomWindow: () => void;
	canUndo: boolean;
	canRedo: boolean;
	onUndo: () => void;
	onRedo: () => void;
	onPicture: () => void;
	onCamera: () => void;
	onElement: (id: string) => void;
	onClearPage: () => void;
	/** Of the floating bar. */
	onLayout: (event: LayoutChangeEvent) => void;
}

type SlotId = ToolType | "elements";

const SLOTS: { id: SlotId; label: string; icon: SolarIcon }[] = [
	{ id: "pen", label: "Pen", icon: PenLineIcon },
	{ id: "eraser", label: "Eraser", icon: EraserIcon },
	{ id: "highlighter", label: "Highlighter", icon: HighlighterIcon },
	{ id: "lasso", label: "Lasso", icon: LassoIcon },
	{ id: "elements", label: "Elements", icon: FaceScanSquareIcon },
	{ id: "picture", label: "Picture", icon: GalleryIcon },
	{ id: "text", label: "Text", icon: TextFormatIcon },
	{ id: "shape", label: "Shapes", icon: SelectionIcon },
	{ id: "laser", label: "Laser pointer", icon: RoutingIcon },
];

/** The second floating bar, with all options of the active tool. */
export const MoreBar = (props: ComponentProps<typeof ToolOptions>) => {
	const scrollsItself = useToolStore((state) => isInkTool(state.active));
	return scrollsItself ? (
		<Pill className="max-w-full overflow-hidden px-0">
			<ToolOptions {...props} />
		</Pill>
	) : (
		<Pill className="max-w-full overflow-hidden px-0">
			<BarScroll>
				<ToolOptions {...props} />
			</BarScroll>
		</Pill>
	);
};

/** Tools, then the active tool's presets. Tap an active tool for its settings. */
export const ToolBar = ({
	place,
	oneBar,
	more,
	onMore,
	zoomWindow,
	onZoomWindow,
	canUndo,
	canRedo,
	onUndo,
	onRedo,
	onPicture,
	onCamera,
	onElement,
	onClearPage,
	onLayout,
}: ToolBarProps) => {
	const router = useRouter();
	const active = useToolStore((state) => state.active);
	const [panel, setPanel] = useState<{ id: SlotId; anchor: Anchor } | null>(null);
	const docked = place === "docked";
	const Settings =
		panel && panel.id in TOOL_SETTINGS ? TOOL_SETTINGS[panel.id as ToolType] : undefined;
	const closePanel = () => setPanel(null);
	const measure = useMeasure();

	const handlePress = (id: SlotId, event: GestureResponderEvent) => {
		const again = id === active;
		if (id !== "elements") selectTool(id);
		if (id === "elements" || id === "picture" || (again && TOOL_SETTINGS[id]))
			measure(event, (anchor) => setPanel({ id, anchor }), 32);
	};

	// Keyed by tool, as Android keeps a row scrolled when what is in it gets shorter.
	const options = docked
		? {
				id: "dockedOptions" as const,
				// As wide whatever the tool, so the tools stay where they are. Gives way before they do.
				className: "min-w-40 shrink-100 grow basis-114",
				fills: true,
				content: (
					<BarScroll key={active}>
						<ToolOptions />
					</BarScroll>
				),
			}
		: oneBar
			? {
					id: "options" as const,
					content: (
						<BarScroll key={active}>
							<ToolOptions few />
						</BarScroll>
					),
				}
			: undefined;

	const row = (
		<>
			<BarSplit
				start={{
					id: "history",
					content: (
						<BarScroll>
							<BarButton
								icon={MicroscopeIcon}
								label="Zoom window"
								selected={zoomWindow}
								onPress={onZoomWindow}
							/>
							<BarButton
								icon={UndoIcon}
								label="Undo"
								disabled={!canUndo}
								onPress={onUndo}
							/>
							<BarButton
								icon={RedoIcon}
								label="Redo"
								disabled={!canRedo}
								onPress={onRedo}
							/>
						</BarScroll>
					),
				}}
				end={options}
			>
				<ToolStrip tools={SLOTS} active={active} onPress={handlePress} />
			</BarSplit>
			{!docked && !oneBar && <BarDivider />}
			{!docked && (
				<BarButton
					icon={place === "bottom" ? AltArrowUpIcon : AltArrowDownIcon}
					label={more ? "Hide all options" : "Show all options"}
					selected={more}
					disabled={!onMore}
					onPress={() => onMore?.()}
				/>
			)}
		</>
	);

	return (
		<>
			{docked ? (
				<View className="h-[47px] flex-row items-center border-b border-border bg-bar pr-2">
					<View className="grow" />
					{row}
				</View>
			) : (
				<Pill className="min-w-0 shrink overflow-hidden pl-0" onLayout={onLayout}>
					{row}
				</Pill>
			)}
			<Popover anchor={panel?.anchor ?? null} onClose={closePanel} width={330}>
				{panel?.id === "eraser" && (
					<>
						<MenuItem
							label="Clear page"
							danger
							onPress={() => {
								closePanel();
								onClearPage();
							}}
						/>
						<MenuDivider />
					</>
				)}
				{Settings && (
					<>
						<Settings />
						<MenuDivider />
						<MenuItem
							label="Stylus and palm rejection"
							onPress={() => {
								closePanel();
								router.push("/settings");
							}}
						/>
					</>
				)}
				{panel?.id === "picture" && (
					<MenuList>
						<MenuItem
							icon={GalleryIcon}
							label="Choose a picture"
							onPress={() => {
								closePanel();
								onPicture();
							}}
						/>
						<MenuItem
							icon={CameraIcon}
							label="Take a photo"
							onPress={() => {
								closePanel();
								onCamera();
							}}
						/>
					</MenuList>
				)}
				{panel?.id === "elements" && (
					<ElementsPanel
						onPick={(id) => {
							closePanel();
							onElement(id);
						}}
					/>
				)}
			</Popover>
		</>
	);
};
