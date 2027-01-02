import {
	ArrowLeftIcon,
	DownloadIcon,
	TrashIcon,
	UploadIcon,
} from "@/components/ui/icons";
import { useRouter } from "expo-router";
import { type ReactNode, useState } from "react";
import { ActivityIndicator, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { DriveSection } from "@/components/DriveSection";
import { UpdateSection } from "@/components/UpdateSection";
import { AppText } from "@/components/ui/AppText";
import { HeaderScreen } from "@/components/ui/HeaderScreen";
import { IconButton } from "@/components/ui/IconButton";
import { MenuDivider, MenuHeading, MenuItem } from "@/components/ui/MenuItem";
import { Segmented } from "@/components/ui/Segmented";
import { SwitchRow } from "@/components/ui/SwitchRow";
import { WindowControlsSpace } from "@/components/ui/WindowControlsSpace";
import { isIpad } from "@/lib/ipad";
import { LANGUAGES } from "@/lib/languages";
import { RihaInk } from "@/modules/riha-ink";
import { useDriveStore } from "@/services/drive";
import { pickBackup, shareBackup } from "@/services/files";
import { addLanguage, removeLanguage } from "@/services/indexer";
import { attempt, notify } from "@/stores/notice-store";
import {
	type FingerMode,
	updateSettings,
	useSettingsStore,
} from "@/stores/settings-store";

const FINGER_OPTIONS: { value: FingerMode; label: string }[] = [
	{ value: "auto", label: "Automatic" },
	{ value: "draw", label: "Draws" },
	{ value: "scroll", label: "Scrolls" },
];

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
	<View>
		<MenuHeading>{title}</MenuHeading>
		<View className="overflow-hidden rounded-2xl bg-card">{children}</View>
	</View>
);

const SettingsScreen = () => {
	const router = useRouter();
	const insets = useSafeAreaInsets();
	const { vertical, fingerMode, languages, tabs, openTabs } = useSettingsStore();
	const backedUp = useDriveStore((state) => state.email !== null);
	const [busy, setBusy] = useState<string | null>(null);

	const run = (name: string, task: () => Promise<unknown>) => () => {
		setBusy(name);
		void attempt(task).finally(() => setBusy(null));
	};
	const toggleLanguage = (tag: string) =>
		run(tag, async () => {
			if (languages.includes(tag)) {
				if (languages.length === 1) throw new Error("Keep at least one language");
				await removeLanguage(tag);
				return;
			}
			await addLanguage(tag).catch(() => {
				throw new Error("Connect to the internet once to download this language");
			});
			notify("Ready. Your notes are being read in the background.");
		});

	return (
		<>
			<HeaderScreen
				header={
					<View className="flex-row items-center px-2 pb-1">
						<WindowControlsSpace />
						<IconButton
							icon={ArrowLeftIcon}
							label="Back"
							tone="accent"
							onPress={() => router.back()}
						/>
						<AppText variant="headline" className="flex-1 px-2">
							Settings
						</AppText>
						{busy && (
							<ActivityIndicator className="mr-4" colorClassName="accent-accent" />
						)}
					</View>
				}
			>
				{(top) => (
					<ScrollView
						contentContainerClassName="w-full max-w-2xl gap-3 self-center p-4"
						contentContainerStyle={{
							paddingTop: top + 16,
							paddingBottom: insets.bottom + 40,
						}}
					>
						<Section title="Writing">
							<View className="gap-3 p-4">
								<AppText>One finger on the page</AppText>
								<Segmented
									options={FINGER_OPTIONS}
									value={fingerMode}
									onChange={(value) => updateSettings({ fingerMode: value })}
								/>
								<AppText variant="caption" tone="muted">
									Automatic draws with a finger until a stylus is used, then a finger
									scrolls and your palm is ignored. Two fingers always scroll and zoom.
								</AppText>
								<AppText variant="caption" tone="muted">
									{isIpad
										? "Double-tap the Apple Pencil to switch between the pen and the eraser."
										: "Xiaomi pen buttons: one switches between the pen and the eraser, the other undoes."}
								</AppText>
								<AppText>Scroll direction</AppText>
								<Segmented
									options={[
										{ value: "vertical", label: "Vertical" },
										{ value: "horizontal", label: "Page by page" },
									]}
									value={vertical ? "vertical" : "horizontal"}
									onChange={(value) => updateSettings({ vertical: value === "vertical" })}
								/>
							</View>
							<MenuDivider />
							<SwitchRow
								label="Tabs"
								detail="Keeps notes open side by side, with their undo history. Uses more memory."
								value={tabs}
								onChange={(value) => {
									for (const id of openTabs) void RihaInk.closeDocument(id, []);
									updateSettings({ tabs: value, openTabs: [] });
								}}
							/>
						</Section>
						{!isIpad && (
							<>
								<Section title="Handwriting languages">
									<AppText variant="caption" tone="muted" className="px-4 pt-3 pb-1">
										Choose every language you write in, so search can find it. Each one is
										a small download.
									</AppText>
									{LANGUAGES.map(({ tag, label, detail }) => (
										<MenuItem
											key={tag}
											label={label}
											detail={detail}
											checked={languages.includes(tag)}
											disabled={busy !== null}
											onPress={toggleLanguage(tag)}
										/>
									))}
								</Section>
								<Section title="Automatic backup">
									<DriveSection busy={busy !== null} run={run} />
								</Section>
							</>
						)}
						<Section title="Your notes">
							<MenuItem
								icon={UploadIcon}
								label="Back up everything"
								detail={
									isIpad
										? "Makes one file to save or send"
										: "Saves one file to Downloads and offers to send it"
								}
								disabled={busy !== null}
								onPress={run("backup", shareBackup)}
							/>
							<MenuItem
								icon={DownloadIcon}
								label="Restore a backup"
								detail="Adds the backup to what is here"
								disabled={busy !== null}
								onPress={run("restore", async () => {
									if (await pickBackup()) notify("Backup restored");
								})}
							/>
							<MenuDivider />
							<MenuItem
								icon={TrashIcon}
								label="Trash"
								onPress={() => router.push("/trash")}
							/>
						</Section>
						{!isIpad && (
							<Section title="App updates">
								<UpdateSection busy={busy !== null} run={run} />
							</Section>
						)}
						<AppText variant="caption" tone="muted" className="pt-4 text-center">
							{backedUp
								? "Your notes are on this device and in your own Google Drive."
								: "Everything stays on this device."}
						</AppText>
					</ScrollView>
				)}
			</HeaderScreen>
		</>
	);
};

export default SettingsScreen;
