import "server-only";

/** Opt-in: the server only fetches pages when ENABLE_LINK_READER=true. Off = address words only. */
export const linkReaderEnabled = () => process.env.ENABLE_LINK_READER === "true";
