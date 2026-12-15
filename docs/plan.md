# Remaining work

This file lists open work only. Remove a task after you verify it. Help links here for planned language features.

## Release checks

For each manual check, record the build, the device, the browser version, and the outcome. Do the install and offline checks again after you change the service worker or the manifest.

- [ ] Check the deployed app at `/calcout/`. Check the assets, the manifest, the worker scope, and a hard reload of Help. Check that the app makes no external requests after the browser caches it.
- [ ] Check that GitHub Pages receives the build artifact and that `/calcout/` and Help load.
- [ ] Test the editor on iOS Safari and on Chrome for Android. Check caret placement, selection, autocorrect, input methods, and Result flicker. On Android, hold Backspace beside a Result, then tap a Result. Check the keyboard behavior in both cases.
- [ ] Check scrolling on a narrow screen with Results below their Lines. Check that the keyboard does not hide the active Line.
- [ ] Check storage retention in Safari. Find out if Safari deletes browser storage after seven days, and if installation or persistent storage changes this. Update the storage message if necessary.
- [ ] Install Calcout on iOS and Android. Check that it opens standalone. Close it and open it again with an existing Sheet. Check the Android launcher icon. On iOS, check the space between the home indicator and the About button or a Toast.
- [ ] Open the installed app offline on both devices. Open a stored Sheet and type `2 + 2`. Open Help from About. Check the top and bottom links against the safe areas. Use "Back to Calcout" to return.
- [ ] Test VoiceOver on macOS and iOS. Check for duplicate Result announcements. Check if a Toast with `aria-hidden` has controls that can get focus.
- [ ] Test Share links on real iOS and Android devices. Measure password derivation at 600,000 PBKDF2 iterations. Send a link through a messaging app and open it. Use the results to confirm the work factor and the 2,000-character limit.

## Performance

- [ ] Measure the production JavaScript bundle. The limit is 300 KB gzipped. Record the current size before you make changes.
- [ ] Measure the time from a keystroke to an updated Result. The targets are less than 16 ms for 200 Lines and less than 50 ms for 1,000 Lines.
- [ ] Measure a full evaluation of 1,000 Lines. The target is less than 5 ms.
- [ ] Measure cold load to interactive on a mid-range phone. The targets are less than 2.5 seconds on the first visit and less than 1 second after installation.
- [ ] Stop incremental evaluation early. After an edit, Calcout evaluates every Line from the edited Line to the end of the Sheet. Stop when a Line's source, value, and bindings match the previous evaluation, because the Lines below it then cannot change. Measure before and after.
- [ ] Enforce the performance budgets in CI.

## Future language features

These features come after v1.0.0. Before you implement a feature, define it in Help and in the evaluator fixtures. Measure any new parser work on the typing path, because Calcout evaluates the Sheet on every keystroke.

### Currency

Let a value carry a currency, such as `$20`, `20 USD`, or `€15.50`.

- Accept currency symbols as prefixes (`$`, `€`, `£`) and ISO codes as suffixes (`USD`, `EUR`).
- Show the currency in the Result, and keep it through addition, subtraction, and multiplication or division by a plain number.
- Decide what happens when a Line mixes currencies. Calcout is offline, so it has no exchange rates. Either show an error or let the user define rates as Variables, such as `EUR = 1.08 USD`.
- Specify how currency changes Money Mode. A currency value could show two decimal places even when Money Mode is off, or Money Mode could stay the only control for decimal places.
- Aggregates over Lines with one currency keep that currency. Decide what an aggregate does over mixed currencies.

### Units and conversions

Let a value carry a unit, such as `5 km`, `3 kg`, or `90 min`, and convert with `in` or `to`, as in `5 km in mi`.

- Support length, mass, volume, time, temperature, and data size first.
- Add and subtract compatible units (`1 m + 20 cm`). Show an error for incompatible units (`1 m + 1 kg`).
- Keep `min` as the Built-in function when it comes before parentheses, as in `min(3, 4)`. Elsewhere, such as `90 min`, `min` is minutes.
- Check that unit names do not collide with existing Variables. Decide whether a Variable or a unit wins when both use the same name.
- Keep BigNumber precision in conversions. Conversion factors must be exact decimals, not floats.

### Date and time arithmetic

Find out if dates and times are worth their parsing cost before you design them.

- Candidates: `today`, `now`, `today + 3 weeks`, `2026-03-01 - 2026-01-15`, and durations like `2h 30min`.
- Time syntax uses `:` (`14:30`). Label Lines also use `:` (`Rent: 1200`). Check if `14:30` or `Meeting: 14:30` would parse as a Label Line, and define the rule that separates them.
- `today` and `now` change over time. Decide if a stored Sheet shows a new Result each time it opens.

### Line references that follow Line identity

Today `@n` reads the value of Line `n` by position. Inserting a Line above the target changes what the reference reads.

- Give each Line a stable identity, so that `@n` keeps pointing at the same Line after edits above it.
- Decide how the reference shows in the text. The number could update automatically as Lines move, or the reference could use a hidden identity.
- Decide what happens when the user deletes the target Line.
- Specify how to migrate stored Sheets and Share links that use position-based references, so that existing Sheets keep their Results.
