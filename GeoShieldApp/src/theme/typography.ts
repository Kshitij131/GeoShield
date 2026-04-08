import { StyleSheet } from "react-native";
import { colors } from "./colors";

export const typography = StyleSheet.create({
  h1: {
    fontSize: 34,
    fontWeight: "700",
    color: colors.neutral.textPrimary,
    letterSpacing: 0.4,
  },
  h2: {
    fontSize: 28,
    fontWeight: "700",
    color: colors.neutral.textPrimary,
    letterSpacing: 0.4,
  },
  h3: {
    fontSize: 22,
    fontWeight: "600",
    color: colors.neutral.textPrimary,
    letterSpacing: 0.35,
  },
  body: {
    fontSize: 17,
    fontWeight: "400",
    color: colors.neutral.textPrimary,
    lineHeight: 22,
    letterSpacing: -0.4,
  },
  bodySecondary: {
    fontSize: 15,
    fontWeight: "400",
    color: colors.neutral.textSecondary,
    lineHeight: 20,
    letterSpacing: -0.24,
  },
  caption: {
    fontSize: 13,
    fontWeight: "400",
    color: colors.neutral.textSecondary,
    letterSpacing: -0.08,
  },
  buttonText: {
    fontSize: 17,
    fontWeight: "600",
    color: '#FFFFFF',
    letterSpacing: -0.4,
  },
});
