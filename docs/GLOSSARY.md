# Calcout glossary

Calcout is a notepad calculator. It evaluates sheets in the browser.

Use these terms in code, docs, Help, and UI text. Each entry lists words to avoid.

## Data

**sheet**:
A stored sequence of Lines. The user can name, open, and edit a sheet. Use lowercase “sheet” and “sheets” in prose unless they begin a sentence.
_Avoid_: Calculation, note, document, file

**Library**:
The full set of sheets in a browser profile.
_Avoid_: Workspace, collection

**Line**:
One line of a sheet. A Line can contain prose and math, and can produce a Result.
_Avoid_: Row, expression

**Title**:
The name of a sheet. Until the user renames the sheet, the Title is its first Line with text. An empty sheet is "Untitled".
_Avoid_: Name, heading

**Display Settings**:
A sheet's presentation settings: Money Mode, Line numbers, and Font size. They change how Calcout displays the sheet. They travel with the sheet on export.
_Avoid_: sheet settings, preferences, config, options, formatting

**Money Mode**:
A Display Setting that shows Results with two decimal places. Calculations use the full-precision values.

**Theme**:
The app-wide color choice: "Light", "Dark", or "System". The choice also applies to Help and Privacy.
_Avoid_: Color mode, skin

**Conflict copy**:
A new sheet that keeps a local edit when another tab changed the same sheet. Its Title ends with "(conflict copy)".
_Avoid_: Fork, merge, duplicate

**Export File**:
A JSON file with one or more sheets. Each imported sheet becomes a new sheet in the Library. See the [format reference](format.md).
_Avoid_: Backup, dump, archive, save file

**Share link**:
A URL that contains a copy of one sheet in its fragment. Opening it imports the sheet as a new sheet. A share link has a maximum of 2,000 characters.
_Avoid_: Permalink, public link, URL share

**Plain link**:
A Share link that anyone with the URL can read. The UI action is "Share sheet".

**Protected link**:
A Share link with a password-encrypted sheet. The UI action is "Share sheet securely". The password has at least 15 characters.
_Avoid_: Secret link, private link, encrypted link

## Sheet language

**Result**:
The value that Calcout displays for a Line. A Line can hold a value without a displayed Result, as in `x = 5`.
_Avoid_: Answer, output, calculation

**Quiet Line**:
A Line that holds a value but shows no Result. A bare number, such as `30`, and a literal definition, such as `x = 5` or `Rent: 1200`, are Quiet Lines. A Quiet Line counts in an Aggregate run.
_Avoid_: Hidden Line, silent Line

**Prose**:
Text in a Line that Calcout does not read as math. An unknown word is prose.
_Avoid_: Comment, note

**Variable**:
A named value that later Lines in the same sheet can use. Its name is one word and is case-sensitive.

**Label Line**:
A Line such as `Rent: 1200`. It defines a Variable when one name comes before a colon and a space, and the remaining text has a value.

**Line reference**:
An expression such as `@2` that reads the value of an earlier Line. The number is the Line's current position, starting at 1.
_Avoid_: Cell reference, back-reference, link, pointer

**Aggregate Line**:
A Line that uses `total`, `sum`, `average`, or `count` on the run of Lines with values directly above it. A Label Line or a definition can name the aggregate, as in `Subtotal: total` or `Subtotal = total`.
_Avoid_: Total Line, Summary Line, Sum Line

**Aggregate run**:
The consecutive Lines with values that an Aggregate Line uses. A blank Line between values or a Silenced Line ends the run. Prose Lines do not end it.

**Silenced Line**:
A Line that starts with `#`. It shows no Result and ends an Aggregate run.
_Avoid_: Commented-out Line, disabled Line

**Forced Result**:
A Result that a Line shows because it ends with `=` and an expression. Calcout shows the value after `=` and does not check the left side.
_Avoid_: Assertion, equation

**Operator word**:
A word that Calcout reads as an operator: `of`, `at`, `times`, `per`, `divided by`, `plus`, `minus`. Operator words ignore case.
_Avoid_: Keyword, natural-language operator

**User function**:
A function that a Line defines, as in `f(x) = x * 2`. Calcout refuses recursive definitions.
_Avoid_: Custom function, macro

**Built-in function**:
A function that Calcout supplies, such as `min`, `round`, or `log`. Help lists all of them.

## Screen

**Library pane**:
The left pane. It shows "New Sheet", the Sort order menu, "Search titles", "Clean library", the Library list, "Load demo sheet", and the About button.
_Avoid_: Sidebar, drawer, navigation

**sheet pane**:
The right pane. It shows the sheet controls and the sheet editor for the selected sheet.
_Avoid_: Main area, content, canvas

**sheet row**:
One sheet in the Library list. It holds the Title field (open sheet only) and the "Duplicate" and "Delete" buttons.
_Avoid_: Card, list item, tile

**Search titles**:
The field that filters the Library list by Title. It does not search Line text. It shows as a search button until the user opens it. `Cmd/Ctrl-K` opens and focuses it.
_Avoid_: Search, filter box

**Sort order**:
The order of the Library list: "Updated ↓" (default), "Updated ↑", "A–Z", or "Z–A". "Updated" means the last change to the sheet's Lines, Title, or Display Settings, not the last time the user opened it.
_Avoid_: Sorting, order by

**sheet controls**:
The bar above the sheet editor. It holds "Back to Library", the Title, the Money Mode switch, the Line numbers switch, the Font size buttons, "Share", "Delete sheet", and the "Sheet actions" menu.
_Avoid_: Toolbar, header, action bar

**sheet editor**:
The CodeMirror editor that shows the Lines of the selected sheet.
_Avoid_: Text area, input, code editor

**Result widget**:
The element that shows a Result. It is next to its Line on a wide screen and under it on a narrow screen. It is not part of the document text or undo history. A click copies the full-precision value.
_Avoid_: Result cell, gutter value, annotation

**Semantic highlight**:
The color that the sheet editor gives to each part of a Line, such as numbers, operator words, Variables, labels, and prose.
_Avoid_: Syntax coloring, token color

**Unresolved mark**:
The mark on a name that Calcout cannot resolve on a Line.
_Avoid_: Error underline, squiggle

**Narrow layout**:
The phone layout. Calcout shows the Library pane and the sheet pane one at a time. "Back to Library" and "Back to Sheet" move between them.
_Avoid_: Mobile view, compact mode

**Toast**:
A message from Calcout. A message that requires action stays above the panes. The install suggestion and brief confirmations appear at the bottom.
_Avoid_: Notice, banner, alert, snackbar, notification

**Update Toast**:
The Toast that tells the user that a new version is ready. Its "Reload" action loads the new version.

**Delete confirmation**:
The dialog that asks the user to confirm before Calcout deletes a sheet. There is no Trash.
_Avoid_: Delete modal, alert

**Share dialog**:
The dialog that makes a Plain link or a Protected link and copies it.

**Import prompt**:
The dialog that opens for a Share link. It asks the user to confirm the import, and asks for the password of a Protected link.

## App

**About**:
The panel for installation, storage status, import, Theme, author credit, source, license, Privacy, and Help.
_Avoid_: Settings, preferences

**Storage status**:
The About line that tells the user whether the browser keeps sheets safely, may delete them, or is nearly full.
_Avoid_: Quota, disk info

**Help**:
The reference for the sheet language, app controls, and data at `/calcout/help/`.
_Avoid_: Docs, manual, guide, documentation, tutorial, onboarding

**Demo sheet**:
A sheet that shows the sheet language. It covers Label Lines, Definitions, Line references, aggregates, percentages, operator words, User functions, built-ins, and Forced Results. "Load demo sheet" adds a new copy each time.
_Avoid_: Sample sheet, template, welcome sheet

**Offline cache**:
The service worker cache of the app, Help, and Privacy. The build script makes its asset list.
_Avoid_: PWA cache, precache
