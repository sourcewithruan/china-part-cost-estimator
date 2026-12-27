# Known faults: files and requests

Each folder holds the small drawings, project records and requests that show one known fault. The number of the folder is the number of the issue. `cases.json` names the correct result of every request.

## How to run them

The commands here and in the issues run from the top folder of a clone and use `ruan.mjs`. A fresh clone does not have this file, because built files are not committed. The release ZIP holds `ruan.mjs`, but not the folder `known-faults/`. There are two ways to run the commands in a clone. Both need Node.js 22 or newer:

- **Build it:** run `npm ci`, then `npm run build`.
- **Without a build:** write `skills/estimate-part-cost-china/scripts/ruan.mjs` in place of `ruan.mjs`. It is the same program, minified.

```
npm ci
npm run build
node known-faults/check.mjs
```

```
node known-faults/check.mjs skills/estimate-part-cost-china/scripts/ruan.mjs
```

The program prints one line per request, `right` or `WRONG` with the difference. A case with `fixed_in` in `cases.json` belongs to a corrected fault. The exit code is 1 when such a fault is back. The path as argument chooses another `ruan.mjs`, also one from a release.

One request alone:

```
node ruan.mjs estimate_cost known-faults/02-bend-layer-named-window/window-frame-bend.request.json --format md
```

Faults 9, 17 and 33 are seen only in a web page, faults 7, 8, 29 and 32 in a web page and on the command line. Their issues name the page and the file to open. The two requests of fault 7 are not in `cases.json`, because a file that 7.0.0 has saved cannot show if a later version saves correctly.

Faults 1 to 20 are corrected in 7.1.0. Version 7.1.1 corrects only texts and packaging. Faults 21 to 24 and 26 to 35 are not planned for a version yet. Number 25 is the pull request of version 7.1.0.

Faults 29, 30 and 32 to 35 came with version 7.1.0, and so did the case with a window in fault 26. The others were in 7.0.0 too.

## Other known faults, without an issue

These were found in checks of 7.0.0 and 7.1.0. The list holds what we know, not everything that is wrong. If one of them is in your way, open an issue. The column "Since" names the first public version with the fault.

| Where | Fault | Since |
|---|---|---|
| `estimate_cost`, DXF | With `"body": 2` the other plates of the drawing are left out, and the result does not say so | 7.0.0 |
| `estimate_cost` | For a country without a stored duty rate there is no price. The error does not say that a request with `"freight": "ex_works"` gives the factory price | 7.0.0 |
| `estimate_cost` | A bought item named lithium battery does not lead to the question how the battery travels | 7.0.0 |
| `estimate_cost` | The text says that the platform price does not count holes. For a STEP file it changes with the holes | 7.0.0 |
| `estimate_cost` | The number of custom parts in one product leaves out a part without a price | 7.0.0 |
| `estimate_cost` | In the JSON result, a custom part without a process is named as a bought item without a price | 7.0.0 |
| `estimate_cost` | A note says that the published prices are mostly for 10 to 100 products. It is about half of them | 7.0.0 |
| `estimate_cost` | For a sheet metal part without a material the program can choose aluminum 6061 and then warn that 6061 cracks in a bend | 7.0.0 |
| `estimate_cost` | In the text result (`--format md`), the advice of an error can hold a translated name in place of the value or field to write: "Write process: sheet metal" for `sheet_metal`, and since 7.1.0 "the thickness: 3" for `"thickness_mm": 3`. The JSON result has the right names | 7.0.0 |
| `estimate_cost`, DXF | A drawing with 1,000 different plates takes 40 to 45 seconds | 7.0.0 |
| `estimate_cost`, STEP | Countersinks are left out without a word when the plate is priced as laser-cut plastic or as milled | 7.0.0 |
| `estimate_cost`, STEP | A thin bent part of POM is priced as milled. The result does not say that the reason is the missing sheet metal price for POM | 7.1.0 |
| `estimate_cost` | The line with the price for 3D printing does not say that the stated material is replaced when another part has no material | 7.1.0 |
| `estimate_cost`, STEP | For a solid block of aluminum 5052 or SPCC steel with `"process": "cnc_milling"`, the error says "Write process: sheet_metal". For a block of 20 mm this gives a price as sheet, with two warnings that no sheet of this thickness is listed. For typed sizes 7.0.0 said the same, for a STEP file it said "If it is sheet metal". Aluminum 6061 and C45 steel have a milling price | 7.1.0 |
| `estimate_cost`, DXF | With `close_gaps_mm`, a relief notch that sticks out past the edge by more than the stated gap still becomes a second part. The result says that the file holds two different bodies | 7.0.0 |
| `plan_schedule` | A product that has only laser-cut plastic or wooden parts is refused | 7.0.0 |
| `plan_schedule` | A country in its own language or a city alone, for example `Deutschland`, `Hamburg` or `Chicago, IL`, is reported as not recognized although the saved port fits. For `Lebanon, PA` the message says that no times are stored for the place, for `Vancouver, WA` that it does not fit the US West Coast. The dates are right | 7.1.0 |
| `plan_schedule` | For `USA West Coast`, `USA (west)` or `美国西海岸` the error asks for the coast, although the text names it. The error of 7.0.0 suggested the right value. `US West Coast` is read | 7.1.0 |
| `plan_schedule` | With a saved port that does not fit the country of the record, for example Italy with the US West Coast, there are dates for the port and a message in the first line. 7.0.0 gave an error | 7.1.0 |
| `plan_schedule` | For a country without stored times, the message names the saved port by its code, for example `US_WEST` | 7.1.0 |
| `list_assumptions` | The table of `--format md` does not show sources and dates. In the JSON result, the 13 factors for the spread of published prices carry a page date without a page: 12 were calculated here from those prices, and the 13th, for vacuum casting by an online platform, is partly a guess | 7.0.0 |
| All functions | The short result is sometimes longer than 4,000 characters | 7.0.0 |
| Cost page | In the built-in example, printing and the CSV file do nothing | 7.0.0 |
| Cost page | For a country that it does not know, the page shows a price, and the text of "Copy for AI" says that there is no result | 7.0.0 |
| Project records | A number that was only said goes before a settled one when it stands first | 7.0.0 |
| Project records | A unit such as `mm x mm x mm` or `mm (after finish)` is reported as not known. The numbers are read as millimeters, which is right | 7.1.0 |
| Project records | With the settled quantity `1,000` in the record and 30 typed on the cost page, the command line prices 1,000 and does not name the 30. The page says so when it saves the file. For a settled number, 7.0.0 did the same | 7.1.0 |
| Project records | `50 sets` is read by `estimate_cost`, but not by `plan_schedule`. The delivery date page shows the text and asks for the number | 7.0.0 |
| Project records | A country in English and in Chinese, `Japan` and `日本`, is reported as two values | 7.0.0 |
| Project records | `not_chosen` holds only the names of the fields. After a value is changed by hand in the file, the message that nobody chose it stays | 7.1.0 |
| Delivery date page | The copied text does not say that the marked contents and the start date of today are defaults | 7.0.0 |
| Decision map | Step 3 does not show that somebody objected to a settled answer | 7.0.0 |

All parts and records are invented. A `*.project.json` file is a project record. Files named `saved-by-7.0.0.project.json` were written by the web page of that version.
