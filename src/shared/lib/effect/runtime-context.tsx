import { createContext, useContext, type ReactNode } from "react";

import type { AppRuntime } from "./app-services";

const RuntimeContext = createContext<AppRuntime | null>(null);

export function EffectRuntimeProvider({
  runtime,
  children,
}: {
  runtime: AppRuntime;
  children: ReactNode;
}) {
  return <RuntimeContext value={runtime}>{children}</RuntimeContext>;
}

export function useAppRuntime(): AppRuntime {
  const runtime = useContext(RuntimeContext);
  if (runtime === null) throw new Error("useEffectTask needs an EffectRuntimeProvider above it.");
  return runtime;
}
