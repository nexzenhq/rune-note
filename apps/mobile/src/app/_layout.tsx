import "@/global.css";

import {
	AtkinsonHyperlegibleNext_400Regular,
	AtkinsonHyperlegibleNext_500Medium,
	AtkinsonHyperlegibleNext_600SemiBold,
	AtkinsonHyperlegibleNext_700Bold,
	useFonts,
} from "@expo-google-fonts/atkinson-hyperlegible-next";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { useColorScheme } from "react-native";

import { UpdateDialog } from "@/components/UpdateDialog";
import { NoticeHost } from "@/components/ui/NoticeHost";
import { THEME_COLORS } from "@/lib/design-tokens";
import { isIpad } from "@/lib/ipad";
import { keepDriveBackedUp } from "@/services/drive";
import { prepareLanguages } from "@/services/indexer";
import { keepUpdated } from "@/services/updates";

SplashScreen.preventAutoHideAsync();

const RootLayout = () => {
	const [fontsLoaded, fontError] = useFonts({
		AtkinsonHyperlegibleNext_400Regular,
		AtkinsonHyperlegibleNext_500Medium,
		AtkinsonHyperlegibleNext_600SemiBold,
		AtkinsonHyperlegibleNext_700Bold,
	});
	const ready = fontsLoaded || fontError !== null;
	const dark = useColorScheme() === "dark";
	const theme = dark ? DarkTheme : DefaultTheme;
	const { screen } = THEME_COLORS[dark ? "dark" : "light"];

	// oxlint-disable-next-line riha/no-unreasoned-state-sync -- hides the native splash and starts background indexing, backups and updates once
	useEffect(() => {
		if (!ready) return;
		SplashScreen.hide();
		// Offline on first launch is fine: Settings offers the download again.
		prepareLanguages().catch(() => undefined);
		// The iPad has no Drive backup yet, and Apple does not let apps install their own updates.
		if (isIpad) return;
		const stops = [keepDriveBackedUp(), keepUpdated()];
		return () => stops.forEach((stop) => stop());
	}, [ready]);

	// If a font fails to load, carry on with the system font rather than hang on the splash.
	if (!ready) return null;

	return (
		<ThemeProvider
			value={{
				...theme,
				colors: { ...theme.colors, background: screen, card: screen },
			}}
		>
			<StatusBar style="auto" />
			<Stack
				screenOptions={{
					headerShown: false,
					animation: "fade_from_bottom",
					// The iPad takes 500 by itself. Android always takes 350.
					animationDuration: 350,
				}}
			>
				{/* iPadOS would take strokes that start near the edge for a swipe back. */}
				<Stack.Screen name="note/[id]" options={{ gestureEnabled: false }} />
				<Stack.Screen name="folder/[id]" options={{ animation: "slide_from_right" }} />
			</Stack>
			<UpdateDialog />
			<NoticeHost />
		</ThemeProvider>
	);
};

export default RootLayout;
