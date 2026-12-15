import { Context, Data, Deferred, Effect, Layer, References, type Scope } from "effect";

import { Library, type LibraryWriteFailed } from "@/entities/library";

export const ACTIVATION_TIMEOUT = "10 seconds";

export class ServiceWorkerUnsupported extends Data.TaggedError("ServiceWorkerUnsupported") {}

export class ServiceWorkerRegistrationFailed extends Data.TaggedError(
  "ServiceWorkerRegistrationFailed",
)<{ readonly cause: unknown }> {}

export class WorkerActivationTimeout extends Data.TaggedError("WorkerActivationTimeout") {}

export type WatchUpdateError = ServiceWorkerUnsupported | ServiceWorkerRegistrationFailed;

export type ApplyUpdateError = LibraryWriteFailed | WorkerActivationTimeout;

export class AppUpdate extends Context.Service<
  AppUpdate,
  {
    readonly container: ServiceWorkerContainer | undefined;
    readonly scriptUrl: string;
    readonly scope: string;
    readonly reload: Effect.Effect<void>;
  }
>()("calcout/AppUpdate") {}

export const AppUpdateLive = Layer.sync(AppUpdate, () => ({
  container: "serviceWorker" in navigator ? navigator.serviceWorker : undefined,
  scriptUrl: `${import.meta.env.BASE_URL}service-worker.js`,
  scope: import.meta.env.BASE_URL,
  reload: Effect.sync(() => window.location.reload()),
}));

declare module "@/shared/lib/effect/app-services" {
  interface AppServiceRegistry {
    AppUpdate: AppUpdate;
  }
}

function listen(
  target: EventTarget,
  type: string,
  listener: () => void,
): Effect.Effect<void, never, Scope.Scope> {
  return Effect.acquireRelease(
    Effect.sync(() => target.addEventListener(type, listener)),
    () => Effect.sync(() => target.removeEventListener(type, listener)),
  );
}

export type UpdateWatcher = {
  readonly onRegistered: (registration: ServiceWorkerRegistration) => void;
  readonly onWaiting: (worker: ServiceWorker) => void;
};

export function watchForUpdate({
  onRegistered,
  onWaiting,
}: UpdateWatcher): Effect.Effect<never, WatchUpdateError, AppUpdate> {
  return Effect.gen(function* () {
    const { container, scriptUrl, scope } = yield* AppUpdate;
    if (container === undefined) return yield* new ServiceWorkerUnsupported();
    const registration = yield* Effect.tryPromise({
      try: () => container.register(scriptUrl, { scope }),
      catch: (cause) => new ServiceWorkerRegistrationFailed({ cause }),
    });
    onRegistered(registration);

    const announceWaiting = () => {
      if (registration.waiting !== null && container.controller !== null) {
        onWaiting(registration.waiting);
      }
    };
    let installing: ServiceWorker | null = null;
    const observeInstalling = () => {
      installing?.removeEventListener("statechange", announceWaiting);
      installing = registration.installing;
      installing?.addEventListener("statechange", announceWaiting);
      announceWaiting();
    };
    yield* Effect.addFinalizer(() =>
      Effect.sync(() => installing?.removeEventListener("statechange", announceWaiting)),
    );
    yield* listen(registration, "updatefound", observeInstalling);
    observeInstalling();
    return yield* Effect.never;
  }).pipe(Effect.scoped);
}

function activateWorker(
  container: ServiceWorkerContainer,
  worker: ServiceWorker,
): Effect.Effect<void, WorkerActivationTimeout> {
  return Effect.gen(function* () {
    const settled = yield* Deferred.make<void>();
    const settle = () => Deferred.doneUnsafe(settled, Effect.void);
    yield* listen(container, "controllerchange", settle);
    yield* listen(worker, "statechange", () => {
      if (worker.state === "redundant") settle();
    });
    worker.postMessage({ type: "SKIP_WAITING" });
    yield* Deferred.await(settled).pipe(
      Effect.timeoutOrElse({
        duration: ACTIVATION_TIMEOUT,
        orElse: () => Effect.fail(new WorkerActivationTimeout()),
      }),
    );
  }).pipe(Effect.scoped);
}

export function applyUpdate(
  registration: ServiceWorkerRegistration | null,
): Effect.Effect<void, ApplyUpdateError, AppUpdate | Library> {
  return Effect.gen(function* () {
    const library = yield* Library;
    const { container, reload } = yield* AppUpdate;
    yield* library.flush;
    const waiting = registration?.waiting;
    if (container !== undefined && waiting?.state === "installed") {
      yield* activateWorker(container, waiting);
      yield* library.flush;
    }
    yield* reload;
  }).pipe(Effect.provideService(References.PreventSchedulerYield, true));
}
