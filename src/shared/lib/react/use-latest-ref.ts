import { useLayoutEffect, useRef, type RefObject } from "react";

/** React can discard a render. This hook writes the ref in a layout effect and not during render. */
export function useLatestRef<Value>(value: Value): RefObject<Value> {
  const ref = useRef(value);
  useLayoutEffect(() => {
    ref.current = value;
  }, [value]);
  return ref;
}
