"use client";
import { createContext, useContext, useMemo } from "react";
import { DEFAULT_LOCALE, t as translate, type Locale, type MessageKey } from "./index";

const Ctx = createContext<Locale>(DEFAULT_LOCALE);

export function I18nProvider({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  return <Ctx.Provider value={locale}>{children}</Ctx.Provider>;
}

export function useT() {
  const locale = useContext(Ctx);
  return useMemo(
    () => ({
      locale,
      t: (key: MessageKey, vars?: Record<string, string | number>) => translate(key, locale, vars),
    }),
    [locale],
  );
}
