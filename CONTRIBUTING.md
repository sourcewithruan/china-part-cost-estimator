# Contributing

## Wrong reading or wrong price

Use the form [Wrong reading or wrong price](https://github.com/sourcewithruan/china-part-cost-estimator/issues/new?template=wrong-result.yml). It asks for the version, the request, the result and the correct value with its reason. A small file that shows the fault is worth more than a large one: remove everything that the fault does not need.

## Real quotation

Use the form [Real quotation to compare](https://github.com/sourcewithruan/china-part-cost-estimator/issues/new?template=real-quotation.yml). Needed: process, material, dimensions, finish, quantity, unit price, currency, what the price includes, month, and whether an online platform or a factory gave it. The name of the seller is not needed.

A quotation is compared with the estimate of the current version, and the difference is written into the issue. It may be used to test or to set a rate. The issue says which of the two.

## What to leave out

Issues are public and stay in the history. Leave out names, addresses, telephone numbers, e-mail addresses, order numbers and bank details. Attach a drawing only if you may publish it. A project record (`project.json`) holds the words of buyers and suppliers: write a new small record with invented names in its place.

## Pull requests

1. Open an issue first, except for corrections of text.
2. A pull request from outside does one thing. It names the issue.
3. Every changed result has a test that fails on the version before and passes after the change.
4. A changed rate or duration names a public page and the date on which it was read. Without a page it is marked as a guess.
5. The description lists every price or date that changes, with the old value, the new value and the reason.

Contributions are accepted under the license of the file that they change: MIT for code and rate tables, CC BY 4.0 for the text of `check-china-factory-order`.

The maintainers work in a private copy of the project and export each round of changes to this repository as one pull request, which can correct several issues. A contribution that is merged here is also carried over to that copy, so that the next export keeps it.

## Build and test

Needed: Node.js 22 or newer (24 is used here), and Google Chrome or Microsoft Edge for the page tests. `BROWSER=/path/to/browser` chooses another Chromium browser.

```
npm ci
npm run build
npm run package
npm test
```

| Command | Result |
|---|---|
| `npm run build` | `ruan.mjs`, `ruan-mcp.mjs` and the three web pages at the top of the repository. Not committed |
| `npm run package` | `schema/`, `examples/` and `skills/`. Committed, except the skill ZIPs |
| `npm test` | All 36 test files, one after another, 5 to 10 minutes. One more test of the maintainers needs private part files and is not in this repository |
| `npm run format` | Formats `src/` with Prettier |
| `node known-faults/check.mjs` | Runs the known faults and compares each result with the correct one. Fails only when a corrected fault is back |

Six result files under `examples/` name the age of the duty rates in days once the rates are older than 30 days. These lines change with the date and are not committed on their own.

| Folder | Content |
|---|---|
| `src/` | Source. `cost-*.mjs`: costs and rates. `plan-*.mjs`: dates. `geo-*.mjs`: STEP and DXF. `map-*.mjs`: decision map. `cli.mjs`, `mcp.mjs`: the two programs |
| `src/test/` | Tests and drawings |
| `src/skill-sources/` | Text of the skills |
| `src/vendor/` | STEP reader and typeface, with their own licenses |
| `known-faults/` | Small files and requests that show each known fault |
