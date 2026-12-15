import { ManagedRuntime, type Layer } from "effect";

// oxlint-disable-next-line typescript/no-empty-object-type -- Slices augment this interface.
export interface AppServiceRegistry {}

export type AppServices = AppServiceRegistry[keyof AppServiceRegistry];

export type AppRuntime = ManagedRuntime.ManagedRuntime<AppServices, never>;

export function createAppRuntime(layer: Layer.Layer<AppServices>): AppRuntime {
  return ManagedRuntime.make(layer);
}
