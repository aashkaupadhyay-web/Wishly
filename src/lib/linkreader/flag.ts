/**
 * The link reader is ON unless the ENABLE_LINK_READER environment variable is explicitly set to
 * "false" (or "0" / "off" / "no"). Unset or any other value means on.
 */
export const linkReaderOn = (value: string | undefined): boolean => !["false", "0", "off", "no"].includes((value ?? "").trim().toLowerCase());
