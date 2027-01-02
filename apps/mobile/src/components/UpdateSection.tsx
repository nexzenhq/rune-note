import { RefreshIcon } from "@/components/ui/icons";
import Constants from "expo-constants";

import { MenuItem } from "@/components/ui/MenuItem";
import { SwitchRow } from "@/components/ui/SwitchRow";
import { updateStatus } from "@/lib/update-status";
import {
	applyOtaUpdate,
	checkForUpdate,
	setAutoUpdates,
	updateNow,
	useAutoUpdates,
	useUpdateStore,
} from "@/services/updates";
import { notify } from "@/stores/notice-store";

interface UpdateSectionProps {
	busy: boolean;
	/** Runs a task while showing that the screen is busy, and shows its error. */
	run: (name: string, task: () => Promise<unknown>) => () => void;
}

export const UpdateSection = ({ busy, run }: UpdateSectionProps) => {
	const { release, step, done, otaReady } = useUpdateStore();
	const automatic = useAutoUpdates();
	return (
		<>
			{release ? (
				<MenuItem
					icon={RefreshIcon}
					label={`Update to ${release.version}`}
					detail={updateStatus(release, step, done)}
					disabled={busy || step !== null}
					onPress={run("update", updateNow)}
				/>
			) : otaReady ? (
				<MenuItem
					icon={RefreshIcon}
					label="Restart to finish update"
					detail="A small update is downloaded and ready"
					disabled={busy}
					onPress={run("update", applyOtaUpdate)}
				/>
			) : (
				<MenuItem
					icon={RefreshIcon}
					label="Check for updates"
					detail={`Version ${Constants.expoConfig?.version} is installed`}
					disabled={busy}
					onPress={run("update", async () => {
						const found = await checkForUpdate().catch(() => {
							throw new Error(
								"Could not check for updates. Check your internet connection.",
							);
						});
						if (found === "ota") notify("A small update is ready. Tap to restart.");
						else if (found === "none") notify("You have the newest version");
					})}
				/>
			)}
			<SwitchRow
				label="Update automatically"
				detail="Backs up to Google Drive, then updates on Wi-Fi while you are not using the app"
				value={automatic}
				onChange={(on) => run("update", () => setAutoUpdates(on))()}
			/>
		</>
	);
};
