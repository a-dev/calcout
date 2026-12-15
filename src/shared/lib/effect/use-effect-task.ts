import { useCallback, useEffect, useRef, useState } from "react";

import { Cause, Exit, Option, type Effect } from "effect";

import { useLatestRef } from "../react";
import type { AppServices } from "./app-services";
import { useAppRuntime } from "./runtime-context";

export type TaskResult<A, E> =
  | { readonly _tag: "Success"; readonly value: A }
  | { readonly _tag: "Failure"; readonly error: E }
  | { readonly _tag: "Defect"; readonly cause: Cause.Cause<unknown> };

export type EffectTask<Args extends readonly unknown[], A, E> = {
  readonly running: boolean;
  readonly result: TaskResult<A, E> | undefined;
  readonly isRunning: () => boolean;
  readonly run: (...args: Args) => void;
  readonly reset: () => void;
};

type State<A, E> = { running: boolean; result: TaskResult<A, E> | undefined };
type Attempt = { cancel?: () => void };

const IDLE: State<never, never> = { running: false, result: undefined };

function toTaskResult<A, E>(exit: Exit.Exit<A, E>): TaskResult<A, E> | null {
  if (Exit.isSuccess(exit)) return { _tag: "Success", value: exit.value };
  const error = Exit.findErrorOption(exit);
  if (Option.isSome(error)) return { _tag: "Failure", error: error.value };
  if (Cause.hasInterruptsOnly(exit.cause)) return null;
  return { _tag: "Defect", cause: exit.cause };
}

export function useEffectTask<Args extends readonly unknown[], A, E>(
  task: (...args: Args) => Effect.Effect<A, E, AppServices>,
  options: { onExit?: (result: TaskResult<A, E>) => void } = {},
): EffectTask<Args, A, E> {
  const runtime = useAppRuntime();
  const taskRef = useLatestRef(task);
  const onExitRef = useLatestRef(options.onExit);
  const current = useRef<Attempt | null>(null);
  const [state, setState] = useState<State<A, E>>(IDLE);

  const interrupt = useCallback(() => {
    const attempt = current.current;
    current.current = null;
    attempt?.cancel?.();
  }, []);

  useEffect(() => interrupt, [interrupt]);

  const run = useCallback(
    (...args: Args) => {
      interrupt();
      const attempt: Attempt = {};
      current.current = attempt;
      setState((previous) => ({ running: true, result: previous.result }));
      attempt.cancel = runtime.runCallback(taskRef.current(...args), {
        onExit: (exit) => {
          if (current.current !== attempt) return;
          current.current = null;
          const result = toTaskResult(exit);
          setState((previous) => ({ running: false, result: result ?? previous.result }));
          if (result) onExitRef.current?.(result);
        },
      });
    },
    [interrupt, runtime, taskRef, onExitRef],
  );

  const reset = useCallback(() => {
    interrupt();
    setState(IDLE);
  }, [interrupt]);

  const isRunning = useCallback(() => current.current !== null, []);

  return { running: state.running, result: state.result, isRunning, run, reset };
}
