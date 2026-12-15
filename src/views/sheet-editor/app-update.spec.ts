import { Cause, Effect, Exit, Fiber, Layer, Option } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Library, LibraryWriteFailed } from "@/entities/library";

import { AppUpdate, applyUpdate, watchForUpdate } from "./app-update";

class Target extends EventTarget {
  listeners = 0;
  override addEventListener(...args: Parameters<EventTarget["addEventListener"]>) {
    this.listeners++;
    super.addEventListener(...args);
  }
  override removeEventListener(...args: Parameters<EventTarget["removeEventListener"]>) {
    this.listeners--;
    super.removeEventListener(...args);
  }
}

class FakeWorker extends Target {
  state: ServiceWorkerState = "installed";
  readonly messages: unknown[] = [];
  postMessage(message: unknown) {
    this.messages.push(message);
  }
  become(state: ServiceWorkerState) {
    this.state = state;
    this.dispatchEvent(new Event("statechange"));
  }
}

class FakeRegistration extends Target {
  installing: FakeWorker | null = null;
  waiting: FakeWorker | null = null;
}

class FakeContainer extends Target {
  controller: object | null = {};
  readonly registration = new FakeRegistration();
  register = vi.fn<(url: string, options: object) => Promise<FakeRegistration>>(
    async () => this.registration,
  );
}

function asRegistration(registration: FakeRegistration) {
  return registration as unknown as ServiceWorkerRegistration;
}

function appUpdate(container: FakeContainer | undefined, log: string[] = []) {
  return Layer.succeed(AppUpdate, {
    container: container as unknown as ServiceWorkerContainer | undefined,
    scriptUrl: "/calcout/service-worker.js",
    scope: "/calcout/",
    reload: Effect.sync(() => log.push("reload")),
  });
}

function library(log: string[], failures: boolean[] = []) {
  return Layer.succeed(Library, {
    importSheets: () => Effect.succeed({ persisted: true }),
    flush: Effect.suspend(() => {
      log.push("flush");
      return failures.shift()
        ? Effect.fail(new LibraryWriteFailed({ cause: new Error("Write failed") }))
        : Effect.void;
    }),
  });
}

function errorTag<A, E extends { _tag: string }>(exit: Exit.Exit<A, E>) {
  if (Exit.isSuccess(exit)) return "Success";
  const error = Exit.findErrorOption(exit);
  return Option.isSome(error) ? error.value._tag : Cause.pretty(exit.cause);
}

afterEach(() => vi.useRealTimers());

describe("watchForUpdate", () => {
  const ignore = { onRegistered: () => {}, onWaiting: () => {} };

  it("fails with ServiceWorkerUnsupported without service workers", async () => {
    const exit = await Effect.runPromiseExit(
      watchForUpdate(ignore).pipe(Effect.provide(appUpdate(undefined))),
    );
    expect(errorTag(exit)).toBe("ServiceWorkerUnsupported");
  });

  it("fails with ServiceWorkerRegistrationFailed when registration rejects", async () => {
    const container = new FakeContainer();
    const refused = new Error("Registration refused");
    container.register.mockRejectedValue(refused);
    const exit = await Effect.runPromiseExit(
      watchForUpdate(ignore).pipe(Effect.provide(appUpdate(container))),
    );
    expect(errorTag(exit)).toBe("ServiceWorkerRegistrationFailed");
    expect(Exit.isFailure(exit) && Exit.findErrorOption(exit)).toMatchObject(
      Option.some({ cause: refused }),
    );
    expect(container.register).toHaveBeenCalledWith("/calcout/service-worker.js", {
      scope: "/calcout/",
    });
  });

  it("reports waiting workers while a worker controls the tab and removes its listeners on interrupt", async () => {
    const container = new FakeContainer();
    const { registration } = container;
    const first = new FakeWorker();
    registration.waiting = first;
    const waiting: FakeWorker[] = [];
    const registered: unknown[] = [];
    const fiber = Effect.runFork(
      watchForUpdate({
        onRegistered: (value) => registered.push(value),
        onWaiting: (worker) => waiting.push(worker as unknown as FakeWorker),
      }).pipe(Effect.provide(appUpdate(container))),
    );
    await vi.waitFor(() => expect(waiting).toEqual([first]));
    expect(registered).toEqual([registration]);

    const second = new FakeWorker();
    second.state = "installing";
    registration.installing = second;
    registration.dispatchEvent(new Event("updatefound"));
    registration.installing = null;
    registration.waiting = second;
    second.become("installed");
    expect(waiting).toEqual([first, first, second]);
    expect(second.listeners).toBe(1);

    await Effect.runPromise(Fiber.interrupt(fiber));
    expect(registration.listeners).toBe(0);
    expect(second.listeners).toBe(0);
  });

  it("does not report a waiting worker on first install, when no worker controls the tab", async () => {
    const container = new FakeContainer();
    container.controller = null;
    container.registration.waiting = new FakeWorker();
    const onWaiting = vi.fn<(worker: ServiceWorker) => void>();
    const fiber = Effect.runFork(
      watchForUpdate({ onRegistered: () => {}, onWaiting }).pipe(
        Effect.provide(appUpdate(container)),
      ),
    );
    await vi.waitFor(() => expect(container.registration.listeners).toBe(1));
    expect(onWaiting).not.toHaveBeenCalled();
    await Effect.runPromise(Fiber.interrupt(fiber));
  });
});

describe("applyUpdate", () => {
  function run(
    registration: FakeRegistration | null,
    log: string[],
    { failures = [] as boolean[], container = new FakeContainer() } = {},
  ) {
    return Effect.runFork(
      applyUpdate(registration && asRegistration(registration)).pipe(
        Effect.provide(Layer.mergeAll(appUpdate(container, log), library(log, failures))),
      ),
    );
  }

  it("flushes, activates the waiting worker, flushes again, and reloads", async () => {
    const container = new FakeContainer();
    const worker = new FakeWorker();
    container.registration.waiting = worker;
    const log: string[] = [];
    const fiber = run(container.registration, log, { container });
    await vi.waitFor(() => expect(worker.messages).toEqual([{ type: "SKIP_WAITING" }]));
    expect(log).toEqual(["flush"]);
    container.dispatchEvent(new Event("controllerchange"));
    expect(errorTag(await Effect.runPromise(Fiber.await(fiber)))).toBe("Success");
    expect(log).toEqual(["flush", "flush", "reload"]);
    expect(container.listeners).toBe(0);
    expect(worker.listeners).toBe(0);
  });

  it("reloads when the waiting worker becomes redundant", async () => {
    const container = new FakeContainer();
    const worker = new FakeWorker();
    container.registration.waiting = worker;
    const log: string[] = [];
    const fiber = run(container.registration, log, { container });
    await vi.waitFor(() => expect(worker.messages).toHaveLength(1));
    worker.become("redundant");
    expect(errorTag(await Effect.runPromise(Fiber.await(fiber)))).toBe("Success");
    expect(log).toEqual(["flush", "flush", "reload"]);
  });

  it("flushes and reloads when no worker waits, such as after another tab activated it", async () => {
    const log: string[] = [];
    const exit = await Effect.runPromise(Fiber.await(run(new FakeRegistration(), log)));
    expect(errorTag(exit)).toBe("Success");
    expect(log).toEqual(["flush", "reload"]);
  });

  it("fails with LibraryWriteFailed before activation and keeps the waiting worker", async () => {
    const container = new FakeContainer();
    const worker = new FakeWorker();
    container.registration.waiting = worker;
    const log: string[] = [];
    const fiber = run(container.registration, log, { container, failures: [true] });
    expect(errorTag(await Effect.runPromise(Fiber.await(fiber)))).toBe("LibraryWriteFailed");
    expect(log).toEqual(["flush"]);
    expect(worker.messages).toEqual([]);
  });

  it("fails with LibraryWriteFailed after activation without reloading", async () => {
    const container = new FakeContainer();
    const worker = new FakeWorker();
    container.registration.waiting = worker;
    const log: string[] = [];
    const fiber = run(container.registration, log, { container, failures: [false, true] });
    await vi.waitFor(() => expect(worker.messages).toHaveLength(1));
    container.dispatchEvent(new Event("controllerchange"));
    expect(errorTag(await Effect.runPromise(Fiber.await(fiber)))).toBe("LibraryWriteFailed");
    expect(log).toEqual(["flush", "flush"]);
  });

  it("fails with WorkerActivationTimeout when the worker never takes control", async () => {
    vi.useFakeTimers();
    const container = new FakeContainer();
    const worker = new FakeWorker();
    container.registration.waiting = worker;
    const log: string[] = [];
    const fiber = run(container.registration, log, { container });
    await vi.advanceTimersByTimeAsync(9_999);
    expect(fiber.pollUnsafe()).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(errorTag(await Effect.runPromise(Fiber.await(fiber)))).toBe("WorkerActivationTimeout");
    expect(log).toEqual(["flush"]);
    expect(container.listeners).toBe(0);
    expect(worker.listeners).toBe(0);
  });

  it("never reloads once interrupted, and removes its listeners", async () => {
    const container = new FakeContainer();
    const worker = new FakeWorker();
    container.registration.waiting = worker;
    const log: string[] = [];
    const fiber = run(container.registration, log, { container });
    await vi.waitFor(() => expect(worker.messages).toHaveLength(1));
    await Effect.runPromise(Fiber.interrupt(fiber));
    container.dispatchEvent(new Event("controllerchange"));
    expect(log).toEqual(["flush"]);
    expect(container.listeners).toBe(0);
    expect(worker.listeners).toBe(0);
  });
});
