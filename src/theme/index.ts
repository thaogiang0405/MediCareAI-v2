export const colors = {
  primary: "#147D86",
  primaryDark: "#0E626B",
  soft: "#E7F5F5",
  background: "#F5F9FB",
  surface: "#FFFFFF",
  text: "#18343D",
  muted: "#627A83",
  border: "#DCE8EC",
  softMint: "#EDF9F7",
  softWarm: "#FFF8EF",
  borderMint: "#CFE8E5",
  borderWarm: "#F0E4D2",
  iconMint: "#D4EFEC",
  iconWarm: "#FCEBD8",
  warning: "#A96A16",
  white: "#FFFFFF",
} as const;

export const typography = {
  screenTitle: {
    fontSize: 34,
    lineHeight: 42,
    fontWeight: "800" as const,
  },
  cardTitle: {
    fontSize: 25,
    lineHeight: 32,
    fontWeight: "800" as const,
  },
  body: {
    fontSize: 18,
    lineHeight: 26,
    fontWeight: "500" as const,
  },
  action: {
    fontSize: 19,
    lineHeight: 26,
    fontWeight: "700" as const,
  },
  supporting: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: "500" as const,
  },
} as const;
