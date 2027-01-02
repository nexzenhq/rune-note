import { CloseIcon } from "@/components/ui/icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { PaperPicker } from "@/components/library/PaperPicker";
import { PageThumb } from "@/components/PageThumb";
import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { HeaderScreen } from "@/components/ui/HeaderScreen";
import { IconButton } from "@/components/ui/IconButton";
import { Segmented } from "@/components/ui/Segmented";
import { SwitchRow } from "@/components/ui/SwitchRow";
import { TextField } from "@/components/ui/TextField";
import { WindowControlsSpace } from "@/components/ui/WindowControlsSpace";
import { cn } from "@/lib/cn";
import { COVER_COLORS } from "@/lib/design-tokens";
import {
	type CoverId,
	COVERS,
	pageFromCover,
	pageFromPaper,
	PAPER_SIZES,
	type PaperColor,
	type PaperSize,
} from "@/lib/papers";
import { createDocument } from "@/stores/library-store";
import { updateSettings, useSettingsStore } from "@/stores/settings-store";

const COLOR_OPTIONS: { value: PaperColor; label: string }[] = [
	{ value: "white", label: "White" },
	{ value: "cream", label: "Cream" },
	{ value: "dark", label: "Dark" },
];
const SIZE_OPTIONS = (Object.keys(PAPER_SIZES) as PaperSize[]).map((value) => ({
	value,
	label: value,
}));

const NewNotebookScreen = () => {
	const router = useRouter();
	const insets = useSafeAreaInsets();
	const { folder } = useLocalSearchParams<{ folder?: string }>();
	const [title, setTitle] = useState("");
	const [hasCover, setHasCover] = useState(true);
	const [cover, setCover] = useState<CoverId>("stitch");
	const [coverColor, setCoverColor] = useState<string>(COVER_COLORS[0]);
	const [paper, setPaper] = useState(useSettingsStore.getState().lastPaper);

	const handleCreate = () => {
		updateSettings({ lastPaper: paper });
		const pages = [
			...(hasCover ? [pageFromCover(cover, coverColor, paper)] : []),
			pageFromPaper(paper),
		];
		// Open on the first writing page; the cover shows in the library.
		const document = createDocument(
			title.trim() || "Untitled notebook",
			folder ?? null,
			pages,
			pages.length - 1,
		);
		router.replace({ pathname: "/note/[id]", params: { id: document.id } });
	};

	return (
		<>
			<HeaderScreen
				header={
					<View className="flex-row items-center px-2 pb-1">
						<WindowControlsSpace />
						<IconButton icon={CloseIcon} label="Cancel" onPress={() => router.back()} />
						<AppText variant="headline" className="flex-1 px-2">
							New notebook
						</AppText>
						<Button
							label="Create"
							tone="primary"
							className="mr-2"
							onPress={handleCreate}
						/>
					</View>
				}
			>
				{(top) => (
					<ScrollView
						keyboardShouldPersistTaps="handled"
						contentContainerClassName="w-full max-w-4xl self-center gap-5 p-5"
						contentContainerStyle={{
							paddingTop: top + 20,
							paddingBottom: insets.bottom + 40,
						}}
					>
						<TextField
							value={title}
							onChangeText={setTitle}
							placeholder="Untitled notebook"
							accessibilityLabel="Notebook name"
						/>
						<View className="overflow-hidden rounded-2xl bg-card">
							<SwitchRow label="Cover" value={hasCover} onChange={setHasCover} />
							{hasCover && (
								<View className="gap-4 px-4 pt-1 pb-4">
									<ScrollView horizontal showsHorizontalScrollIndicator={false}>
										<View className="flex-row gap-3">
											{COVERS.map((id) => (
												<Pressable
													key={id}
													accessibilityRole="radio"
													accessibilityLabel={`${id} cover`}
													accessibilityState={{ checked: id === cover }}
													onPress={() => setCover(id)}
													className={cn(
														"rounded-lg border-2 p-0.5",
														id === cover ? "border-accent" : "border-transparent",
													)}
												>
													<PageThumb
														page={{
															...pageFromCover(id, coverColor, paper),
															id: `cover-${id}`,
															bookmarked: false,
														}}
														width={92}
													/>
												</Pressable>
											))}
										</View>
									</ScrollView>
									<View className="flex-row flex-wrap gap-2">
										{COVER_COLORS.map((color) => (
											<Pressable
												key={color}
												accessibilityRole="radio"
												accessibilityLabel={`Cover colour ${color}`}
												accessibilityState={{ checked: color === coverColor }}
												onPress={() => setCoverColor(color)}
												className={cn(
													"size-11 items-center justify-center rounded-full border-2",
													color === coverColor ? "border-accent" : "border-transparent",
												)}
											>
												<View
													className="size-8 rounded-full border border-muted/50"
													style={{ backgroundColor: color }}
												/>
											</Pressable>
										))}
									</View>
								</View>
							)}
						</View>
						<View className="gap-4 rounded-2xl bg-card p-4">
							<AppText variant="headline">Paper</AppText>
							<Segmented
								options={COLOR_OPTIONS}
								value={paper.color}
								onChange={(color) => setPaper({ ...paper, color })}
							/>
							<Segmented
								options={SIZE_OPTIONS}
								value={paper.size}
								onChange={(size) => setPaper({ ...paper, size })}
							/>
							<Segmented
								options={[
									{ value: "portrait", label: "Portrait" },
									{ value: "landscape", label: "Landscape" },
								]}
								value={paper.landscape ? "landscape" : "portrait"}
								onChange={(value) =>
									setPaper({ ...paper, landscape: value === "landscape" })
								}
							/>
							<PaperPicker value={paper} onChange={setPaper} />
						</View>
					</ScrollView>
				)}
			</HeaderScreen>
		</>
	);
};

export default NewNotebookScreen;
