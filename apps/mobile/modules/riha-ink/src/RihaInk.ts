import { NativeModule, requireNativeModule, requireNativeView } from "expo";
import type { ComponentType, Ref } from "react";
import { Platform, View, type ViewProps } from "react-native";

/** Mirrors `PageSpec` in PageRenderer.kt. */
export interface PageSpec {
	id: string;
	width: number;
	height: number;
	paper: string;
	/** Signed ARGB int. */
	color: number;
	/** Left out when there is none: on iPad, Expo cannot read null inside a list of records. */
	file?: string;
	/** -1 when `file` is a picture. */
	filePage: number;
}

/** Where the top left corner of the canvas is on a page, in points. */
export interface PagePosition {
	x: number;
	y: number;
	zoom: number;
}

export type ToolType =
	| "pen"
	| "highlighter"
	| "eraser"
	| "shape"
	| "lasso"
	| "picture"
	| "text"
	| "laser"
	| "hand";
export type PenStyle = "fountain" | "ball" | "brush" | "pencil";
export type EraserMode = "precision" | "standard" | "stroke";

/** Mirrors `ToolSpec.kt`. Anything left out keeps its native default. */
export interface ToolSpec {
	type: ToolType;
	pen?: PenStyle;
	color?: number;
	width?: number;
	stabilization?: number;
	pressure?: number;
	tip?: number;
	holdForShape?: boolean;
	straight?: boolean;
	eraser?: EraserMode;
	eraserSize?: number;
	highlighterOnly?: boolean;
	fillShapes?: boolean;
	/** Joins straight lines to stroke ends nearby. */
	snapEnds?: boolean;
	lassoInk?: boolean;
	lassoPictures?: boolean;
	lassoText?: boolean;
	laserTrail?: boolean;
	font?: number;
	fontSize?: number;
	bold?: boolean;
	italic?: boolean;
	align?: number;
	textBackground?: number;
}

export interface FoundText {
	text: string;
	alternatives: string[];
	source: "handwriting" | "typed" | "document" | "picture";
	x: number;
	y: number;
	width: number;
	height: number;
}

export interface Highlight {
	pageId: string;
	x: number;
	y: number;
	width: number;
	height: number;
}

export type SelectionEvent =
	| { active: false }
	| {
			active: true;
			x: number;
			y: number;
			width: number;
			height: number;
			count: number;
			hasInk: boolean;
			hasPicture: boolean;
			resizing: boolean;
	  };

export type TextEditingEvent = {
	active: boolean;
	color: number;
	fontSize: number;
	font: number;
	bold: boolean;
	italic: boolean;
	align: number;
	background: number;
};

export type SelectionAction =
	| "copy"
	| "cut"
	| "delete"
	| "duplicate"
	| "resize"
	| "front"
	| "back"
	| "recolor"
	| "clear";

export interface RihaInkRef {
	undo: () => Promise<void>;
	redo: () => Promise<void>;
	goToPage: (index: number, animated: boolean) => Promise<void>;
	clearPage: (inkOnly: boolean) => Promise<void>;
	zoomWindowStep: (direction: "forward" | "back" | "line") => Promise<void>;
	selectionAction: (name: SelectionAction, color: number | null) => Promise<void>;
	/** View position in dp, or null for the middle of the screen. */
	paste: (x: number | null, y: number | null) => Promise<void>;
	/** Colour on a page at a view position in dp, as ARGB, or null beside the pages. */
	colorAt: (x: number, y: number) => Promise<number | null>;
	insertPicture: (file: string, width: number, height: number) => Promise<void>;
	insertElement: (id: string) => Promise<void>;
	insertText: (text: string) => Promise<void>;
	saveSelectionAsElement: () => Promise<void>;
	/** File URI of a picture of the selection, or null if nothing is selected. */
	shareSelection: () => Promise<string | null>;
	readSelection: (language: string) => Promise<string>;
}

type Native<T> = (event: { nativeEvent: T }) => void;

export interface RihaInkViewProps extends ViewProps {
	ref?: Ref<RihaInkRef>;
	documentId: string;
	initialPage: number;
	/** Null opens at the top of `initialPage`. */
	initialPosition: PagePosition | null;
	pages: PageSpec[];
	vertical: boolean;
	tool: ToolSpec;
	fingerDraws: boolean;
	zoomWindow: boolean;
	/** Height of toolbars that float over the top and bottom. Notes start under the top one and can be pulled clear of it. */
	barTop: number;
	barBottom: number;
	/** When scrolling vertically, rests pages that fit in the middle of the view, for phones. */
	centered: boolean;
	highlights: Highlight[];
	accent: number;
	onHistoryChange?: Native<{ canUndo: boolean; canRedo: boolean }>;
	onPageChange?: Native<{ index: number }>;
	/** Scrolling and zooming came to rest. */
	onRest?: Native<PagePosition & { page: number }>;
	onPageSaved?: Native<{ id: string }>;
	onSelectionChange?: Native<SelectionEvent>;
	onEmptyTap?: Native<{ x: number; y: number; canPaste: boolean }>;
	onPullPastEnd?: Native<object>;
	onToolFinished?: Native<object>;
	onTap?: Native<object>;
	onTextEditing?: Native<TextEditingEvent>;
	onStylus?: Native<object>;
	/** A pen's side button asked to switch between the eraser and the last tool. */
	onEraserToggle?: Native<object>;
}

export interface ImportedPdf {
	file: string;
	title: string;
	pages: { width: number; height: number }[];
	outline: { title: string; page: number }[];
}

export interface ImportedPicture {
	file: string;
	title: string;
	width: number;
	height: number;
}

export interface DriveStatus {
	/** Null while logged out. */
	email: string | null;
	/** 0 before the first backup. */
	lastAt: number;
	/** Why backups stopped, when only the user can fix it. */
	problem: string | null;
}

export interface DriveBackup {
	id: string;
	at: number;
	size: number;
	notes: number;
}

export interface Release {
	version: string;
	/** Of the download, in bytes. */
	size: number;
}

/**
 * When the app may update itself: only right after a Google Drive backup, also while logged out of
 * Drive, or not at all.
 */
export type AutoUpdate = "backedUp" | "always" | "never";

type RihaInkEvents = {
	/** iPad only. */
	onWindowControlsChange: () => void;
	/** Part of the update that is downloaded, from 0 to 1. */
	onUpdateProgress: (event: { done: number }) => void;
};

declare class RihaInkModule extends NativeModule<RihaInkEvents> {
	/**
	 * iPad only: the room to leave for the window buttons at the top left, and how far their middle
	 * is from the top of the window. Both 0 when there are none.
	 */
	windowControls: () => [width: number, middle: number];
	/** Saves any pending ink edits to disk immediately. */
	flushPages: () => Promise<void>;
	copyPages: (pairs: [from: string, to: string][]) => Promise<void>;
	/** Frees the undo history and pages of a note that is no longer open. */
	closeDocument: (id: string, pageIds: string[]) => Promise<void>;
	deletePages: (ids: string[]) => Promise<void>;
	deleteAssets: (names: string[]) => Promise<void>;
	thumbnail: (page: PageSpec, width: number) => Promise<string>;
	importPdf: (uri: string) => Promise<ImportedPdf>;
	importPicture: (uri: string) => Promise<ImportedPicture>;
	exportPdf: (pages: PageSpec[], title: string) => Promise<string>;
	exportPicture: (page: PageSpec, title: string) => Promise<string>;
	isLanguageReady: (tag: string) => Promise<boolean>;
	downloadLanguage: (tag: string) => Promise<void>;
	/** Typed text, PDF text and text in pictures. */
	readPrinted: (page: PageSpec) => Promise<FoundText[]>;
	readHandwriting: (pageId: string, tag: string) => Promise<FoundText[]>;
	listElements: () => Promise<{ id: string; preview: string; mine: boolean }[]>;
	deleteElement: (id: string) => Promise<void>;
	/** The iPad asks where in Files to put it, and returns once that is closed. */
	saveToDownloads: (uri: string, mimeType: string) => Promise<void>;
	createBackup: (library: string, title: string) => Promise<string>;
	restoreBackup: (uri: string) => Promise<string>;
	driveStatus: () => Promise<DriveStatus>;
	/** False when the login was closed. */
	connectDrive: () => Promise<boolean>;
	disconnectDrive: () => Promise<void>;
	/** Schedules the next automatic backup of this library. */
	planDriveBackup: (library: string) => Promise<void>;
	/** Uploads the library that was planned last. */
	backUpToDrive: () => Promise<void>;
	driveBackups: () => Promise<DriveBackup[]>;
	restoreFromDrive: (id: string) => Promise<string>;
	/** Null when this is the newest version. */
	newerVersion: () => Promise<Release | null>;
	/** Schedules the next automatic update. */
	planUpdates: (mode: AutoUpdate) => Promise<void>;
	/** Opens Android's switch for installing updates from this app, unless it is on. */
	allowUpdates: () => Promise<void>;
	/** Closes the app when it works. Otherwise returns once Android asks for a confirmation. */
	installUpdate: () => Promise<void>;
}

/** Page files, imports, exports and text recognition. All work happens off the JS thread. */
export const RihaInk = requireNativeModule<RihaInkModule>("RihaInk");

/** The note canvas. Ink stays native; JS only sends settings and hears about results. */
export const RihaInkView: ComponentType<RihaInkViewProps> =
	requireNativeView<RihaInkViewProps>("RihaInk");

interface IconViewProps extends ViewProps {
	/** In the format of `scripts/icons.ts`. */
	shapes: string;
	/** ARGB. */
	color: number;
}

/** One icon. Use `Icon` from `ui/styled.ts`, which takes a `className` colour. */
export const IconView: ComponentType<IconViewProps> = requireNativeView<IconViewProps>(
	"RihaInk",
	"Icon",
);

/** The app behind a menu, out of focus. On Android only for inside a `Modal`, as it does not follow changes there. */
interface BackdropBlurProps extends ViewProps {
	/** iPad only: how much of the bottom goes from blurred to sharp. */
	fade?: number;
	/** iPad only: fades at the top instead of the bottom. */
	upwards?: boolean;
	/** iPad only: how far out of focus, in points. 7.7 when left out. */
	strength?: number;
}

export const BackdropBlur: ComponentType<BackdropBlurProps> =
	requireNativeView<BackdropBlurProps>("RihaInk", "BackdropBlur");

interface EdgeBlurProps extends ViewProps {
	/** In dp, or 0 for none. */
	topHeight: number;
	/** How much of that, on the side of the middle, goes from blurred to sharp. */
	topFade: number;
	bottomHeight: number;
	bottomFade: number;
	/** How far out of focus. */
	strength: number;
}

/** Blurs the top and bottom of its children on Android. On an iPad it is a plain view, as `BackdropBlur` can do it from above. */
export const EdgeBlur: ComponentType<EdgeBlurProps> =
	Platform.OS === "android"
		? requireNativeView<EdgeBlurProps>("RihaInk", "EdgeBlur")
		: View;
