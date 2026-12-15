import { Effect, Layer } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { Library, LibraryWriteFailed } from "../../../entities/library";
import type { Sheet } from "../../../entities/sheet";
import {
  createAppRuntime,
  EffectRuntimeProvider,
  type AppServices,
} from "../../../shared/lib/effect";
import { ImportSheets } from "./import-sheets";

type OnImport = (sheets: Sheet[]) => Promise<{ persisted: boolean }>;

function renderImportSheets(onImport: OnImport) {
  const runtime = createAppRuntime(
    Layer.succeed(Library, {
      importSheets: (sheets) =>
        Effect.tryPromise({
          try: () => onImport(sheets),
          catch: (cause) => new LibraryWriteFailed({ cause }),
        }),
      flush: Effect.void,
    }) as Layer.Layer<AppServices>,
  );
  return page.render(
    <EffectRuntimeProvider runtime={runtime}>
      <ImportSheets onExportLibrary={vi.fn<() => void>()} />
    </EffectRuntimeProvider>,
  );
}

function exportFile(sheetCount: number): string {
  const now = "2026-11-25T00:00:00.000Z";
  return JSON.stringify({
    schema: 1,
    exportedAt: now,
    sheets: Array.from({ length: sheetCount }, (_, index) => ({
      schema: 1,
      id: `sheet-${index}`,
      title: `Sheet ${index}`,
      createdAt: now,
      updatedAt: now,
      display: { moneyMode: false },
      lines: [{ id: `line-${index}`, text: `${index} + 1` }],
    })),
  });
}

afterEach(() => vi.restoreAllMocks());

it("keeps the newest file preview when reads finish out of order", async () => {
  const firstRead = Promise.withResolvers<string>();
  const secondRead = Promise.withResolvers<string>();
  vi.spyOn(File.prototype, "text").mockImplementation(function (this: File) {
    return this.name === "first.json" ? firstRead.promise : secondRead.promise;
  });
  const onImport = vi.fn<(sheets: Sheet[]) => Promise<{ persisted: boolean }>>(async (_sheets) => ({
    persisted: true,
  }));
  const screen = await renderImportSheets(onImport);
  const input = screen.getByLabelText("Choose an Export File");

  await userEvent.upload(input, new File([""], "first.json", { type: "application/json" }));
  await userEvent.upload(input, new File([""], "second.json", { type: "application/json" }));
  secondRead.resolve(exportFile(1));

  await expect.element(screen.getByRole("button", { name: "Import 1 Sheet" })).toBeInTheDocument();
  firstRead.resolve(exportFile(2));

  await userEvent.click(screen.getByRole("button", { name: "Import 1 Sheet" }));
  await expect.element(screen.getByRole("status")).toHaveTextContent("Imported 1 Sheet.");
  expect(onImport).toHaveBeenCalledOnce();
  expect(onImport.mock.calls[0]?.[0]).toHaveLength(1);
});

it("keeps a failed candidate available for retry and disables file selection while importing", async () => {
  const importAttempt = Promise.withResolvers<{ persisted: boolean }>();
  const onImport = vi
    .fn<(sheets: Sheet[]) => Promise<{ persisted: boolean }>>()
    .mockImplementationOnce(() => importAttempt.promise)
    .mockResolvedValueOnce({ persisted: true });
  const screen = await renderImportSheets(onImport);
  const input = screen.getByLabelText("Choose an Export File");

  await userEvent.upload(
    input,
    new File([exportFile(1)], "sheets.json", { type: "application/json" }),
  );
  await expect.element(screen.getByRole("button", { name: "Import 1 Sheet" })).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Import 1 Sheet" }));

  await expect.element(input).toBeDisabled();
  importAttempt.reject(new Error("Storage is unavailable."));
  await expect.element(screen.getByRole("status")).toHaveTextContent("Storage is unavailable.");
  await expect.element(input).toBeEnabled();
  await userEvent.click(screen.getByRole("button", { name: "Import 1 Sheet" }));

  await expect.element(screen.getByRole("status")).toHaveTextContent("Imported 1 Sheet.");
  expect(onImport).toHaveBeenCalledTimes(2);
  expect(onImport.mock.calls[1]?.[0]).toHaveLength(1);
});

it.each([
  ["invalid JSON", new File(["{not json"], "bad.json"), "This file is not valid JSON."],
  [
    "an invalid Export File",
    new File(["[]"], "array.json"),
    "An Export File must be a JSON object.",
  ],
])("shows the exact message for %s", async (_name, file, message) => {
  const onImport = vi.fn<(sheets: Sheet[]) => Promise<{ persisted: boolean }>>();
  const screen = await renderImportSheets(onImport);

  await userEvent.upload(screen.getByLabelText("Choose an Export File"), file);

  await expect.poll(() => screen.getByRole("status").element().textContent).toBe(message);
  expect(onImport).not.toHaveBeenCalled();
});

it("rejects a file over 50 MB before reading it", async () => {
  // The browser upload drops own properties, and real bytes take too long.
  vi.spyOn(Blob.prototype, "size", "get").mockReturnValue(50 * 1024 * 1024 + 1);
  const read = vi.spyOn(File.prototype, "text");
  const screen = await renderImportSheets(vi.fn<OnImport>());

  await userEvent.upload(
    screen.getByLabelText("Choose an Export File"),
    new File([""], "big.json"),
  );

  await expect
    .poll(() => screen.getByRole("status").element().textContent)
    .toBe("This file is larger than 50 MB and was not imported.");
  expect(read).not.toHaveBeenCalled();
});

it("shows the browser's message when the file cannot be read", async () => {
  vi.spyOn(File.prototype, "text").mockRejectedValue(
    new DOMException("Read failed.", "NotReadableError"),
  );
  const onImport = vi.fn<OnImport>();
  const screen = await renderImportSheets(onImport);

  await userEvent.upload(screen.getByLabelText("Choose an Export File"), new File([""], "a.json"));

  await expect.poll(() => screen.getByRole("status").element().textContent).toBe("Read failed.");
  expect(onImport).not.toHaveBeenCalled();
});

it("warns when imported Sheets cannot be saved in this browser", async () => {
  const screen = await renderImportSheets(async () => ({ persisted: false }));

  await userEvent.upload(
    screen.getByLabelText("Choose an Export File"),
    new File([exportFile(2)], "sheets.json", { type: "application/json" }),
  );
  await userEvent.click(screen.getByRole("button", { name: "Import 2 Sheets" }));

  await expect
    .element(screen.getByRole("status"))
    .toHaveTextContent("Imported 2 Sheets in this tab. They cannot be saved in this browser.");
});

it("interrupts a pending read when the selection is cleared", async () => {
  const read = Promise.withResolvers<string>();
  vi.spyOn(File.prototype, "text").mockReturnValue(read.promise);
  const screen = await renderImportSheets(vi.fn<OnImport>());
  const input = screen.getByLabelText("Choose an Export File");

  await userEvent.upload(input, new File([""], "slow.json", { type: "application/json" }));
  await userEvent.upload(input, []);
  read.resolve(exportFile(1));

  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(screen.getByRole("button", { name: "Import 1 Sheet" }).query()).toBeNull();
});
