import { createRoot } from "react-dom/client";
import { expect, test } from "vitest";
import { page } from "vitest/browser";

import { LiveRegion } from "./live-region";

test("polite live region exposes the current Result outside the editor", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  createRoot(host).render(<LiveRegion>Result: 512.7</LiveRegion>);

  const region = page.getByRole("status");
  await expect.element(region).toHaveTextContent("Result: 512.7");
  expect(region.element().getAttribute("aria-live")).toBe("polite");
});
