import { useState } from "react";
import { Pressable, View } from "react-native";

import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import {
	DownloadIcon,
	FileSendIcon,
	FileStackIcon,
	FileTextIcon,
	FolderUpIcon,
	GalleryIcon,
	InboxOutIcon,
} from "@/components/ui/icons";
import { MenuHeading, MenuItem, MenuList } from "@/components/ui/MenuItem";
import { Icon, type SolarIcon } from "@/components/ui/styled";
import { TextField } from "@/components/ui/TextField";
import { cn } from "@/lib/cn";
import { isIpad } from "@/lib/ipad";
import { parsePageRange } from "@/lib/page-range";
import { savePdf, sharePdf, sharePicture } from "@/services/files";
import { attempt, notify } from "@/stores/notice-store";
import type { NoteDocument } from "@/types/library";

import { BarMenu } from "./Bar";

interface ShareMenuProps {
	document: NoteDocument;
	current: number;
}

type Format = "pdf" | "picture";

const FORMATS: { value: Format; label: string; detail: string; icon: SolarIcon }[] = [
	{ value: "pdf", label: "PDF", detail: "One file", icon: FileTextIcon },
	{ value: "picture", label: "Picture", detail: "This page", icon: GalleryIcon },
];

const ShareItems = ({
	document,
	current,
	close,
}: ShareMenuProps & { close: () => void }) => {
	const [format, setFormat] = useState<Format>("pdf");
	/** Null until "Export range" is picked. */
	const [range, setRange] = useState<string | null>(null);
	const page = document.pages[current];
	const count = document.pages.length;
	const picked = parsePageRange(range ?? "", count);
	const run = (task: () => Promise<void>) => () => {
		close();
		notify("Preparing");
		void attempt(task);
	};
	return (
		<View className="pb-1">
			<MenuHeading>Export</MenuHeading>
			<View accessibilityRole="radiogroup" className="flex-row gap-2.5 px-4 py-1">
				{FORMATS.map(({ value, label, detail, icon }) => {
					const selected = value === format;
					return (
						<Pressable
							key={value}
							accessibilityRole="radio"
							accessibilityLabel={label}
							accessibilityState={{ checked: selected }}
							onPress={() => setFormat(value)}
							className={cn(
								"h-16 flex-1 justify-between rounded-lg border p-2",
								selected ? "border-danger bg-danger" : "border-foreground",
							)}
						>
							<AppText
								variant="callout"
								className={cn("font-sans-semibold", selected && "text-white")}
							>
								{label}
							</AppText>
							<View className="flex-row items-end justify-between">
								<AppText
									variant="label"
									tone="muted"
									className={cn(selected && "text-white")}
								>
									{detail}
								</AppText>
								<Icon
									icon={icon}
									size={16}
									colorClassName={selected ? "accent-white" : "accent-foreground"}
								/>
							</View>
						</Pressable>
					);
				})}
			</View>
			{format === "picture" ? (
				page && (
					<MenuItem
						icon={FileSendIcon}
						label="Export this page"
						onPress={run(() => sharePicture(page, `${document.title} ${current + 1}`))}
					/>
				)
			) : (
				<MenuList>
					{page && (
						<MenuItem
							icon={FileSendIcon}
							label="Export this page"
							onPress={run(() => sharePdf(document, [page]))}
						/>
					)}
					<MenuItem
						icon={FolderUpIcon}
						label="Export all"
						onPress={run(() => sharePdf(document))}
					/>
					{range === null ? (
						<MenuItem
							icon={FileStackIcon}
							label="Export range"
							value={`1 to ${count}`}
							onPress={() => setRange("")}
						/>
					) : (
						<View className="flex-row items-center gap-2 px-4 py-2">
							<TextField
								autoFocus
								accessibilityLabel="Pages to export"
								className="flex-1"
								keyboardType="numbers-and-punctuation"
								placeholder="1-3, 7"
								value={range}
								onChangeText={setRange}
							/>
							<Button
								label="Export"
								tone="primary"
								disabled={!picked}
								onPress={run(() =>
									sharePdf(
										document,
										document.pages.filter((_, index) => picked?.includes(index)),
									),
								)}
							/>
						</View>
					)}
					<MenuItem
						icon={DownloadIcon}
						label={`Save all to ${isIpad ? "Files" : "Downloads"}`}
						onPress={run(async () => {
							await savePdf(document);
							// The iPad shows the folder itself, and closing that is not a save.
							if (!isIpad) notify("Saved to Downloads");
						})}
					/>
				</MenuList>
			)}
		</View>
	);
};

export const ShareMenu = (props: ShareMenuProps) => (
	<BarMenu icon={InboxOutIcon} label="Export">
		{(close) => <ShareItems {...props} close={close} />}
	</BarMenu>
);
