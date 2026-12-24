// For resorts whose report can't be read from public page source: no data, just the official link.
import { report } from "../lib.mjs";
export const run = async () => report({ mode: "alert" });
