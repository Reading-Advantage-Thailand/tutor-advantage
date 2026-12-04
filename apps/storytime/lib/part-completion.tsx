"use client";

import { createContext, useContext } from "react";

/** Student practice supplies a server-backed writer. Teacher preview has no progress writer. */
export const PartCompletion = createContext<(part: string | undefined) => void>(() => {});

/** Returns the completion writer for the current player. */
export function usePartCompletion() {
  return useContext(PartCompletion);
}
