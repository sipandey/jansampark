"use client";
import { UserButton } from "@clerk/nextjs";

/** Clerk's account menu (sign out, manage account). Only rendered when Clerk is configured. */
export function AccountButton() {
  return <UserButton />;
}
