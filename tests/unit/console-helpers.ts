import { e164 } from "@/core/profiles/schemas";

export * from "@/core/profiles/schemas";
export const e164Check = (s: string) => e164.safeParse(s).success;
