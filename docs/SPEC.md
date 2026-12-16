# Calcout specification

This document describes the current behavior of Calcout. Terms follow the [glossary](GLOSSARY.md). [Help](../src/views/help.astro) is the user reference. The [plan](plan.md) lists open work. The [architecture guide](architecture.md) describes the source.

## Product

Calcout is an offline notepad calculator. The user writes prose and math in a Sheet. Calcout shows a Result for each Line that has a value.

- Calcout runs in the browser. It has no server, no accounts, no telemetry, and no analytics.
- Calcout stores the Library in IndexedDB in the browser profile.
- Calcout works offline after the first visit.
- The site serves Calcout at `/calcout/`, Help at `/calcout/help/`, and Privacy at `/calcout/privacy/`.

## Sheet language

Calcout evaluates the whole Sheet on every edit. A Line that Calcout cannot read shows no Result. It does not affect other Lines.

### Values and display

- Numbers use a point for decimals. Do not group thousands.
- Calcout computes with 64 significant digits.
- A Result shows up to 15 significant digits. Integers show in full up to 21 digits.
- Money Mode shows two decimal places. Aggregates use the full values.
- Line numbers is a Display Setting. It shows each Line number at the start of the Line. A click on a Line number inserts the Line reference `@n` at the cursor.
- Font size is a Display Setting for the Sheet editor text. It goes from 9 px to 32 px and starts at 18 px. A click on the small "A" makes it 1 px smaller. A click on the large "A" makes it 1 px larger.
- Copy actions on one Result copy the full-precision value.
- Division by zero gives `Infinity` or `NaN`.

### Line kinds

| Kind | Example | Behavior |
| --- | --- | --- |
| Expression | `3 * 4` | Shows a Result. A bare number, such as `30`, is a Quiet Line. |
| Definition | `x = 5` | Defines a Variable. A literal definition is a Quiet Line. |
| Label Line | `Rent: 1200` | Defines `Rent`. A literal value is quiet. |
| Forced Result | `2 + 2 = 9` | Shows the value after `=`, here 9. |
| Aggregate Line | `total` | Uses the Aggregate run above it. |
| Silenced Line | `# 3 * 4` | Shows no Result. Ends an Aggregate run. |
| User function | `f(x) = x * 2` | Defines a function. Calcout refuses recursion. |
| Prose | `Groceries` | Shows no Result. |

### Rules

- A Variable name is one word. It can contain letters in any script, digits, and underscores. Names are case-sensitive.
- A definition applies only to Lines below it. The nearest definition above a Line wins.
- A Line reference `@n` reads the value of Line `n`. It reads only Lines above it. Inserting a Line above the target changes what it reads.
- Reordering the same evaluated values within an Aggregate run leaves the Result unchanged. Calcout sums the values exactly and rounds the Result to 64 significant digits. An average divides the exact sum before rounding.
- Aggregate words are `total`, `sum`, `average`, and `count`. `sum(1, 2)` is the built-in function.
- `Subtotal: total` and `Subtotal = total` both define `Subtotal` from the Aggregate run and show its Result. The Line is an Aggregate Line, so it ends the run for a later aggregate. An aggregate word inside a larger expression, as in `x = total * 2`, is an unknown name.
- Operator words are `of`, `at`, `times`, `per`, `divided by`, `plus`, and `minus`. They ignore case.
- `a + n%` and `a - n%` take the percentage of `a`. Elsewhere a percentage is a fraction.
- Calcout does not supply `random` or `randomInt`.
- Help lists all Built-in functions.

## Screen

The wide layout shows the Library pane and the Sheet pane side by side. The narrow layout shows one pane at a time.

### Library pane

- The Sort order menu under "New Sheet" sorts the Library list: "Updated ↓" (newest change first, the default), "Updated ↑", "A–Z", and "Z–A". Calcout remembers the choice. The user cannot reorder Sheets by hand.
- A change is an edit to the Sheet's Lines, Title, or Display Settings. Opening a Sheet is not a change, and the open Sheet keeps its place in the list. The list scrolls to show the open Sheet.
- "A–Z" and "Z–A" sort by the displayed Title. They ignore case and compare numbers by value ("Sheet 2" before "Sheet 10"). Equal Titles sort newest change first.
- While focus is in the Library list, rows keep their places. The list sorts again when focus leaves it.
- "New Sheet" creates and opens an empty Sheet, even when the current Sheet is empty.
- "Search titles" filters by Title only. It starts as a search button beside "Clean library" in the Sort order row. The button grows into the field and the Sort order menu hides while the field is open. Escape, the clear button, or leaving an empty field closes it. The current Sort order applies to the results. With reduced motion, the field opens without animation.
- "Clean library" asks for confirmation before replacing all Sheets in this browser profile with one blank Sheet. The button hides during search. It does not change Theme, Sort order, exported files, or shared copies.
- Each Sheet row has the buttons "Duplicate" and "Delete". The open Sheet's row also has the Title field and always shows the buttons. Other rows show them on hover or keyboard focus, on devices that can hover.
- In About, "Backups & import" groups "Export Library" and the file picker. "Export Library" saves all Sheets to one Export File.
- The footer has "Load demo sheet" and the About button. Help and Privacy open from About and follow the same Theme as the app.

### Sheet pane

- The Sheet controls hold "Back to Library", the Sheet title, the Money Mode switch, and the Line numbers switch. They also hold the Font size buttons (a small "A" and a large "A"), a primary "Share" button, "Delete sheet", and a "Sheet actions" menu. The menu holds "Copy sheet as text" and "Download", which exports the Sheet.
- On narrow screens the Sheet controls show "Back to Library", the Sheet title, the Font size buttons, "Share", "Delete sheet", and the "Sheet actions" menu. The menu also holds Money Mode and Line numbers.
- The Sheet editor shows the Lines with Semantic highlight.
- While you type a Line, the text you already finished keeps its spacing and weight. An unfinished Line keeps its operators, Line References, Label, `=`, and Variable or Function Definition head. Its other text shows in the invalid color.
- A Result widget shows each Result beside its Line when it fits and below it otherwise. A click on it copies the value.
- An Unresolved mark shows a name that Calcout cannot resolve.

### Keyboard

| Keys | Action |
| --- | --- |
| `Cmd/Ctrl-K` | Open and focus "Search titles". |
| `Cmd/Ctrl-C` | With no selection, copy the current Result. With no Result, copy the Line. |
| `Cmd/Ctrl-S` | Export the current Sheet. |
| `Escape` | Leave the editor, or close the open panel or dialog. |

## Sheet lifecycle

- Calcout saves every edit. There is no Save command.
- The Title follows the first Line with text until the user renames the Sheet. Clearing the Title field restores this.
- "Duplicate" opens a copy. Its Title ends with "copy".
- "Delete" in the Library and "Delete sheet" in the editor ask for confirmation. Deletion is permanent. There is no Trash.
- The Library always has at least one Sheet. Deleting the last Sheet creates an empty Sheet.
- On the first start, Calcout creates an empty Sheet.
- "Load demo sheet" above the About button adds the Demo Sheet as a new Sheet and opens it.

## Two tabs

Tabs share storage. Each tab has its own editor. Tabs send updates on a `BroadcastChannel`. If two tabs change the same Sheet, Calcout keeps the later edit as a Conflict copy, opens it, and shows a Toast. Calcout does not merge or discard either version.

## Export and import

- "Download" in the Sheet controls and `Cmd/Ctrl-S` export one Sheet. "Export Library" exports all Sheets.
- The file name is `<slug>.calcout.json`. The [format reference](format.md) defines the schema.
- About imports Export Files. Import adds Sheets and never overwrites. Each imported Sheet gets a new ID.
- Calcout checks the whole file before it writes. It refuses a file with a newer schema and shows both versions.

## Share links

- The Share dialog makes a Plain link or a Protected link.
- The link holds a copy of the Sheet in the URL fragment. Later edits do not change the link.
- Share links contain the source text, Title, and display settings. Import creates fresh timestamps and IDs. Use an Export File to preserve additional metadata.
- Calcout uses raw DEFLATE when it shortens the snapshot, before encryption for Protected links. A snapshot can contain up to 256 KiB of uncompressed data and 10,000 Lines.
- A link has a maximum of 2,000 characters. If the Sheet is too large, Calcout shows a message and does not copy the link.
- "Generate" makes a password of seven random words from the EFF long word list. It uses Web Crypto and puts spaces between the words. Calcout loads the list when the user first selects "Generate" and caches it for offline use.
- The password field starts at two lines and grows with its text, in browsers that support CSS autosizing. A typed password is hidden. A generated password is visible. A toggle shows or hides it, and a count shows its length.
- "Copy password" copies only the password. Closing the dialog or changing the link type clears the password.
- The Import prompt tells the user that the copy stays in this browser profile and that they can export it. For a Protected link, it uses the same password field. Enter starts the import.
- A Protected link uses PBKDF2-SHA-256 and AES-256-GCM. The password has at least 15 characters. Calcout cannot recover a lost password.
- Opening a link shows the Import prompt. Import adds the Sheet as a new Sheet.

## About

On narrow screens, the “?” button in the bottom-right corner of the Sheet pane opens About.

About has two columns. The left column has Help, feature links, Privacy, the source, the license, and the author credit. The right column has Theme, the Storage status with offline and install information, and "Backups & import".

- About offers installation when the browser supports it. On iOS, it tells the user to use "Add to Home Screen".
- About requests persistent storage only when the user selects "Enable persistent storage". The browser decides whether to grant the request. About shows the result and offers a retry if the request fails or the browser declines it.
- About warns separately when browser storage is nearly full. Persistent storage prevents automatic deletion under storage pressure. Users can still clear site data.

## Offline and updates

- The service worker caches the app, Help, and Privacy. The build script makes the asset list.
- When a new version installs, the Update Toast asks the user to reload.

## Accepted limits

- Prose can look like math. `flight 447 at gate 12` multiplies. Silence such Lines.
- A numeric label such as `TODO: 3` defines a Variable.
- Line references follow position, not identity.
- The language supports numbers and percentages only.
- Errors are silent and local to their Line.

