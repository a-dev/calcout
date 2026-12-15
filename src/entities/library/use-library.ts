import { useSyncExternalStore } from "react";

import { libraryStore, type LibrarySnapshot } from "./library-store";

function serverSnapshot(): LibrarySnapshot {
  return libraryStore.snapshot();
}

export function useLibrary(): LibrarySnapshot {
  return useSyncExternalStore(libraryStore.subscribe, libraryStore.snapshot, serverSnapshot);
}
