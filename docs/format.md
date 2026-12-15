# Export File format

An Export File is a UTF-8 JSON object that holds one or more Sheets. Calcout writes `<slug>.calcout.json` files with the MIME type `application/json`. Calcout imports any file name that ends in `.json`.

## Envelope

```ts
type ExportFile = {
  schema: number;
  exportedAt: string;
  sheets: Sheet[]; // at least one Sheet
  // Calcout keeps unknown fields.
};
```

- The current `schema` is 1. A breaking change increases it. It does not change with the app version or the IndexedDB version.
- Calcout checks `schema` in the envelope and in each Sheet. A reader refuses a higher schema and shows the file version and the reader version.
- An empty `sheets` array is not valid.

## Sheet

```ts
type Sheet = {
  schema: number;
  id: string;
  title: string | null;
  createdAt: string;
  updatedAt: string;
  display: { moneyMode: boolean; lineNumbers?: boolean; fontSize?: number };
  lines: Array<{ id: string; text: string }>;
  // Calcout keeps unknown fields.
};
```

- If `title` is missing, `null`, or empty, the Title is the first Line with text.
- `display` holds the Display Settings. `moneyMode` shows Results with two decimal places. `lineNumbers` shows Line numbers. `fontSize` is the Sheet editor text size in pixels, from 9 to 32. The default is 18.
- Each Line holds source text only. The file has no Results. Calcout calculates them.

## Timestamps

`exportedAt`, `createdAt`, and `updatedAt` use the form `YYYY-MM-DDTHH:mm:ss[.fraction](Z|±HH:mm)`. The date and time must be valid. The time zone is necessary. Calcout writes UTC times with `Z`.

Sheets in IndexedDB can hold timestamps in other forms. Export Files use only the strict form.

## Import

- Calcout checks the whole file before it writes to the Library.
- Each imported Sheet and Line gets a new ID. Existing Sheets do not change.
- Calcout keeps `createdAt` and sets `updatedAt` to the import time.
- The file limit is 50 MiB. Import can copy unknown envelope fields into each Sheet. The total of these copies also has a 50 MiB limit.

## Unknown fields

A reader keeps unknown envelope and Sheet fields when it exports. Calcout also keeps them in local storage.

The envelope holds one value for each key. Sheets in a Library can have different values for the same unknown envelope key. Then Export Library uses the value from the first Sheet in Library order. A single Sheet keeps its values unchanged.

## Example

The import tests use [format-example.calcout.json](../tests/fixtures/export-files/format-example.calcout.json).
