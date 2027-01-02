import { Easing } from "react-native-reanimated";

/** For something that moves to a new place, so that everything in the app moves alike. Reanimated skips it when the user asked for less motion. */
export const MOVE = { duration: 260, easing: Easing.out(Easing.cubic) };
