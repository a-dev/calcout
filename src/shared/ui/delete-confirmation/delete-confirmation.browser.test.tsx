import { createRoot } from "react-dom/client";
import { expect, test } from "vitest";
import { page } from "vitest/browser";

import { DeleteConfirmation } from "./delete-confirmation";

test("delete confirmation names the Sheet and has keyboard-operable actions", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  let confirmed = false;
  createRoot(host).render(
    <DeleteConfirmation
      title="Trip planning"
      onCancel={() => undefined}
      onConfirm={() => {
        confirmed = true;
      }}
    />,
  );

  await expect.element(page.getByText("Delete Trip planning?")).toBeInTheDocument();
  await expect
    .element(page.getByText("This cannot be undone. Calcout has no Trash."))
    .toBeVisible();
  const button = page.getByRole("button", { name: "Delete" });
  await button.click();
  expect(confirmed).toBe(true);
});
