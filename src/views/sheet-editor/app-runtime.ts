import { Layer } from "effect";

import { createAppRuntime } from "@/shared/lib/effect";

import { LibraryLive } from "@/entities/library";

import { AppUpdateLive } from "./app-update";

export const appRuntime = createAppRuntime(Layer.mergeAll(LibraryLive, AppUpdateLive));
