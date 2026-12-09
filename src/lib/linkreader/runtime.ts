import "server-only";
import { linkReaderOn } from "./flag";

/** On by default; set ENABLE_LINK_READER=false to switch the server's page fetching off (address words only). */
export const linkReaderEnabled = () => linkReaderOn(process.env.ENABLE_LINK_READER);
