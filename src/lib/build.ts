/**
 * Which deployment this code belongs to (D-033). Set once at build time in next.config.ts and inlined into both the
 * browser bundle and the server functions, so an installed app can tell that a newer deployment is live. A build-time
 * constant, not runtime config, which is why it is read here and not through src/lib/config.ts.
 */
export const BUILD_ID: string = process.env.NEXT_PUBLIC_BUILD_ID || "dev";

/** True when the server runs a different, real deployment than the code in this browser. "dev" never triggers. */
export function isNewBuild(running: string, server: string | null | undefined): boolean {
  return !!server && server !== "dev" && running !== "dev" && server !== running;
}

/** After this long in the background a resumed app reloads by itself; a shorter switch shows a banner instead, so a
 * caption being typed (e.g. while copying text from another app) is never thrown away. */
export const AUTO_RELOAD_AFTER_HIDDEN_MS = 10 * 60_000;

export function shouldAutoReload(hiddenForMs: number): boolean {
  return hiddenForMs >= AUTO_RELOAD_AFTER_HIDDEN_MS;
}
