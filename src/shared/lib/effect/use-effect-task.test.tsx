import { Effect, Layer } from "effect";
import { expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { createAppRuntime, type AppServices } from "./app-services";
import { EffectRuntimeProvider } from "./runtime-context";
import { useEffectTask, type TaskResult } from "./use-effect-task";

const runtime = createAppRuntime(Layer.empty as Layer.Layer<AppServices>);

type Step = { gate: PromiseWithResolvers<string>; interrupted: boolean };

function describe(result: TaskResult<string, string> | undefined): string {
  if (result === undefined) return "none";
  if (result._tag === "Success") return `value ${result.value}`;
  if (result._tag === "Failure") return `error ${result.error}`;
  return "defect";
}

function Harness({ steps, onExit }: { steps: Step[]; onExit?: () => void }) {
  const task = useEffectTask(
    (index: number) => {
      const step = steps[index]!;
      return Effect.promise(() => step.gate.promise).pipe(
        Effect.flatMap((value) =>
          value === "fail"
            ? Effect.fail("expected")
            : value === "die"
              ? Effect.die(new Error("bug"))
              : Effect.succeed(value),
        ),
        Effect.onInterrupt(() => Effect.sync(() => (step.interrupted = true))),
      );
    },
    onExit ? { onExit } : {},
  );
  return (
    <>
      <button onClick={() => task.run(0)}>first</button>
      <button onClick={() => task.run(1)}>second</button>
      <button onClick={task.reset}>reset</button>
      <button
        onClick={() => {
          if (!task.isRunning()) task.run(0);
        }}
      >
        guarded
      </button>
      <output>
        {task.running ? "running" : "idle"}, {describe(task.result)}
      </output>
    </>
  );
}

function newSteps(count: number): Step[] {
  return Array.from({ length: count }, () => ({
    gate: Promise.withResolvers<string>(),
    interrupted: false,
  }));
}

async function render(steps: Step[], onExit?: () => void) {
  return page.render(
    <EffectRuntimeProvider runtime={runtime}>
      <Harness steps={steps} {...(onExit ? { onExit } : {})} />
    </EffectRuntimeProvider>,
  );
}

it.each([
  ["ok", "idle, value ok"],
  ["fail", "idle, error expected"],
  ["die", "idle, defect"],
])("maps the exit of %s to a result", async (value, text) => {
  const steps = newSteps(1);
  const onExit = vi.fn<() => void>();
  const screen = await render(steps, onExit);
  await userEvent.click(screen.getByRole("button", { name: "first" }));
  await expect.element(screen.getByRole("status")).toHaveTextContent("running, none");
  steps[0]!.gate.resolve(value);
  await expect.element(screen.getByRole("status")).toHaveTextContent(text);
  expect(onExit).toHaveBeenCalledOnce();
});

it("interrupts the current run when a new run supersedes it", async () => {
  const steps = newSteps(2);
  const onExit = vi.fn<() => void>();
  const screen = await render(steps, onExit);
  await userEvent.click(screen.getByRole("button", { name: "first" }));
  await userEvent.click(screen.getByRole("button", { name: "second" }));
  await vi.waitFor(() => expect(steps[0]!.interrupted).toBe(true));
  steps[0]!.gate.resolve("stale");
  steps[1]!.gate.resolve("fresh");
  await expect.element(screen.getByRole("status")).toHaveTextContent("idle, value fresh");
  expect(onExit).toHaveBeenCalledOnce();
});

it("keeps the last result while a new run is pending", async () => {
  const steps = newSteps(2);
  const screen = await render(steps);
  await userEvent.click(screen.getByRole("button", { name: "first" }));
  steps[0]!.gate.resolve("fail");
  await expect.element(screen.getByRole("status")).toHaveTextContent("idle, error expected");
  await userEvent.click(screen.getByRole("button", { name: "second" }));
  await expect.element(screen.getByRole("status")).toHaveTextContent("running, error expected");
});

it("interrupts the current run and clears the result on reset", async () => {
  const steps = newSteps(1);
  const onExit = vi.fn<() => void>();
  const screen = await render(steps, onExit);
  await userEvent.click(screen.getByRole("button", { name: "first" }));
  await userEvent.click(screen.getByRole("button", { name: "reset" }));
  await vi.waitFor(() => expect(steps[0]!.interrupted).toBe(true));
  steps[0]!.gate.resolve("late");
  await expect.element(screen.getByRole("status")).toHaveTextContent("idle, none");
  expect(onExit).not.toHaveBeenCalled();
});

it("interrupts the current run on unmount", async () => {
  const steps = newSteps(1);
  const onExit = vi.fn<() => void>();
  const screen = await render(steps, onExit);
  await userEvent.click(screen.getByRole("button", { name: "first" }));
  await screen.unmount();
  await vi.waitFor(() => expect(steps[0]!.interrupted).toBe(true));
  steps[0]!.gate.resolve("late");
  await Promise.resolve();
  expect(onExit).not.toHaveBeenCalled();
});

it("reports a run as current before the next render", async () => {
  const steps = newSteps(1);
  const onExit = vi.fn<() => void>();
  const screen = await render(steps, onExit);
  const guarded = screen.getByRole("button", { name: "guarded" }).element() as HTMLButtonElement;
  guarded.click();
  guarded.click();
  steps[0]!.gate.resolve("once");
  await expect.element(screen.getByRole("status")).toHaveTextContent("idle, value once");
  expect(steps[0]!.interrupted).toBe(false);
  expect(onExit).toHaveBeenCalledOnce();
});

it("requires a provider", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  await expect(page.render(<Harness steps={[]} />)).rejects.toThrow(
    "useEffectTask needs an EffectRuntimeProvider above it.",
  );
});
