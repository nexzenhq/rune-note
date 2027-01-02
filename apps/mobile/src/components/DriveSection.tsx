import { CloudDownloadIcon, CloudUploadIcon, LogoutIcon } from "@/components/ui/icons";
import { useState } from "react";
import { ScrollView } from "react-native";

import { AppText } from "@/components/ui/AppText";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Dialog } from "@/components/ui/Dialog";
import { MenuDivider, MenuItem } from "@/components/ui/MenuItem";
import { type DriveBackup, RihaInk } from "@/modules/riha-ink";
import {
	backUpToDrive,
	disconnectDrive,
	logInAndBackUp,
	restoreFromDrive,
	useDriveStore,
} from "@/services/drive";
import { notify } from "@/stores/notice-store";

interface DriveSectionProps {
	busy: boolean;
	/** Runs a task while showing that the screen is busy, and shows its error. */
	run: (name: string, task: () => Promise<unknown>) => () => void;
}

const when = (time: number) =>
	new Date(time).toLocaleString(undefined, {
		day: "numeric",
		month: "short",
		hour: "2-digit",
		minute: "2-digit",
	});

const contents = ({ notes, size }: DriveBackup) =>
	`${notes} ${notes === 1 ? "note" : "notes"}, ${Math.max(size / 1e6, 0.1).toFixed(1)} MB`;

export const DriveSection = ({ busy, run }: DriveSectionProps) => {
	const { email, lastAt, problem } = useDriveStore();
	const [backups, setBackups] = useState<DriveBackup[] | null>(null);
	const [chosen, setChosen] = useState<DriveBackup | null>(null);
	const [leaving, setLeaving] = useState(false);

	const logIn = run("drive", logInAndBackUp);

	if (!email)
		return (
			<MenuItem
				icon={CloudUploadIcon}
				label="Back up to Google Drive"
				detail="Log in once, then it backs up every day on Wi-Fi"
				disabled={busy}
				onPress={logIn}
			/>
		);

	const last = lastAt > 0 ? `Last backup ${when(lastAt)}` : "No backup yet";
	return (
		<>
			{problem ? (
				<MenuItem
					icon={CloudUploadIcon}
					danger
					label="Google Drive backup stopped"
					detail={`${problem}. Tap to log in and try again.`}
					disabled={busy}
					onPress={logIn}
				/>
			) : (
				<MenuItem
					icon={CloudUploadIcon}
					label="Back up to Google Drive now"
					detail={`${last}. Runs every day on Wi-Fi.`}
					disabled={busy}
					onPress={run("drive", async () => {
						await backUpToDrive();
						notify("Backed up to Google Drive");
					})}
				/>
			)}
			<MenuItem
				icon={CloudDownloadIcon}
				label="Restore from Google Drive"
				detail="Choose one of the last backups"
				disabled={busy}
				onPress={run("drive", async () => {
					const found = await RihaInk.driveBackups();
					if (found.length > 0) setBackups(found);
					else notify("There are no backups in this Google Drive yet");
				})}
			/>
			<MenuDivider />
			<MenuItem
				icon={LogoutIcon}
				label="Log out of Google Drive"
				detail={email}
				disabled={busy}
				onPress={() => setLeaving(true)}
			/>
			{backups && (
				<Dialog title="Restore from Google Drive" onClose={() => setBackups(null)}>
					<ScrollView className="max-h-96">
						{backups.map((backup) => (
							<MenuItem
								key={backup.id}
								label={when(backup.at)}
								detail={contents(backup)}
								onPress={() => {
									setBackups(null);
									setChosen(backup);
								}}
							/>
						))}
					</ScrollView>
					<AppText variant="caption" tone="muted">
						Newest first. They are in the Riha Notes folder of your Google Drive.
					</AppText>
				</Dialog>
			)}
			{chosen && (
				<ConfirmDialog
					title={`Restore ${when(chosen.at)}?`}
					message="Notes in this backup go back to how they were then, and anything written in them since is lost. Notes that are not in it stay."
					action="Restore"
					onConfirm={run("drive", async () => {
						await restoreFromDrive(chosen.id);
						notify("Backup restored");
					})}
					onClose={() => setChosen(null)}
				/>
			)}
			{leaving && (
				<ConfirmDialog
					title="Log out of Google Drive?"
					message="Automatic backups stop. The ones already in your Google Drive stay there."
					action="Log out"
					onConfirm={run("drive", disconnectDrive)}
					onClose={() => setLeaving(false)}
				/>
			)}
		</>
	);
};
