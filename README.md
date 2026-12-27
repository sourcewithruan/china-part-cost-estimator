# China part cost estimator

Estimates what a custom part costs to make in China and to ship to you, from a STEP or DXF file.

The results are estimates, not quotations. Version 7.1.1 is a pre-release with [14 known faults](#known-faults) and smaller ones. [中文](README.zh-CN.md)

<a href="docs/cost-page-en.gif"><picture><source media="(prefers-reduced-motion: reduce) and (max-width: 679px), (prefers-reduced-motion: reduce) and (min-width: 768px) and (max-width: 939px)" srcset="docs/cost-page-en-still.png" width="100%"><source media="(prefers-reduced-motion: reduce)" srcset="docs/cost-page-en-still.png"><source media="(max-width: 679px), (min-width: 768px) and (max-width: 939px)" srcset="docs/cost-page-en.gif" width="100%"><img align="right" width="310" src="docs/cost-page-en.gif" alt="Recording of the cost page. The file enclosure.step is dropped on the page and its drawing appears. Material, finish, quantities, destination and freight are chosen. The page shows $21.50 for one product at 50, delivered, between $14.63 and $32.40, and $4.94 before freight."></picture></a>

**Example:** a bent aluminum cover, powder coated, 50 pieces. The estimated factory price is **$4.94** each. Delivered by courier to a door in the United States, it is **$21.50** each, with a range of $14.63 to $32.40.

The difference is freight ($12.32), import duty ($3.83) and customs clearance ($0.41). The part is invented for this example, and the freight is the DHL list price without a discount. [Full example](#worked-example)

- **Does my drawing leave my computer?** Not through this program. It and its web pages do not use the network. An AI assistant that you connect to it follows its own rules.
- **How accurate is it?** Half of the estimates for [44 real prices](#accuracy) were off by a factor of 1.36 or less, and 41 prices were inside the range. Milling and most other processes are only a reference. The tool was tested with public quotations and payment records, not yet with a factory quotation for our own drawings.
- **Who made it?** [Ruan](https://sourcewithruan.com/?utm_source=github&utm_medium=referral&utm_campaign=part-cost-estimator), which helps people get small batches made in China and is paid for that.

**Try it:** download `china-part-cost-estimator.zip` from the [release page](https://github.com/sourcewithruan/china-part-cost-estimator/releases/tag/v7.1.1), unpack it and open `part-cost-estimate.html` in a browser. Drop your own file or `examples/enclosure/enclosure.step` on the page. The page needs no installation.

<br clear="right">

## Status

| Item | State of version 7.1.1 |
|---|---|
| Version | 7.1.1, pre-release |
| Outside users | None known |
| Tested with | The tool was tested with public quotations and payment records, not yet with a factory quotation for our own drawings. See [Accuracy](#accuracy) |
| Known faults | 14 with an open issue, and smaller ones in a list, see [Known faults](#known-faults) |
| Tested on | Windows 11, Node.js 24 (the command line and the MCP server also with 22), Microsoft Edge. Ubuntu 24.04: only the automatic tests, nobody has looked at the web pages there |

## Functions

The program estimates costs and plans delivery dates for small batches. It runs on your own computer: as a command line program, as an MCP server for AI assistants, as a skill, and as three offline web pages. The estimates come from published prices.

| Function | Input | Result |
|---|---|---|
| `read_part_file` | STEP or DXF file | Parts, process, thickness, bends, holes, flat size, volume |
| `estimate_cost` | Part files or dimensions, material, finish, quantity, destination, freight | Price per product from an online platform and from a factory, each with a range; freight, import duty, first-order costs; the weakest numbers and whom to ask |
| `plan_schedule` | Date needed, processes, prototype rounds, destination, freight | Date of every step, arrival with and without reserve, changes that win back days |
| `list_assumptions` | `cost` or `schedule`, a group or single ids | Every stored rate and duration with its range and evidence; with `"detail": "detailed"` also source and date |

Processes: sheet metal, CNC milling and turning, 3D printing, vacuum casting, injection molding with an aluminum tool, laser-cut plastic and wood. Quantity: 1 to 1,000 products. About half of the published prices behind the rates are for 10 to 100 pieces, most of the others for less.

Not read: PDF drawings, and tolerances, threads and notes in a STEP file.

Units: STEP and DXF files in millimeters or inches are read. For a DXF file without a unit, the program chooses one from the size and says so in a warning. Dimensions in a request are in millimeters; another unit is refused, and the error gives the converted number. The cost page takes both. In a project record each size can have its own unit: mm, cm, m, in, ft, mil or um. A size without a unit counts as millimeters.

The plan of `plan_schedule` counts an order with a factory, including the search for a supplier. For an order on an online platform, state `"order_style": "instant_quote_site"`. In the example of [issue 24](known-faults/24-schedule-does-not-name-the-way-of-ordering/) this changes the time from 134 to 69 days.

## Files

Download from the [release page of 7.1.1](https://github.com/sourcewithruan/china-part-cost-estimator/releases/tag/v7.1.1). The repository holds the source and the unpacked skills. The other built files are only on the release page.

| File | Content |
|---|---|
| `china-part-cost-estimator.zip` | `ruan.mjs` (command line), `ruan-mcp.mjs` (MCP server), the three web pages, the JSON Schemas, the examples, license texts |
| `estimate-part-cost-china.zip` | Skill for costs, with the program |
| `plan-china-delivery-dates.zip` | Skill for delivery dates, with the program |
| `check-china-factory-order.zip` | Skill without a program: a checklist for request, quotation, payment, inspection, shipping and customs |

The programs need [Node.js](https://nodejs.org/) 22 or newer. The web pages need only a browser.

A clone of the repository holds the command line program too. It runs without a build:

```
node skills/estimate-part-cost-china/scripts/ruan.mjs estimate_cost examples/enclosure/01-estimate_cost.request.json --format md
```

`npm ci` and `npm run build` make `ruan.mjs`, `ruan-mcp.mjs` and the web pages at the top of the clone. The programs in `skills/` are minified. `npm run package` makes them again from the source, byte for byte, and the test workflow checks this. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Worked example

Part: [`examples/enclosure/enclosure.step`](examples/enclosure/enclosure.step), a bent sheet metal cover. Material: aluminum 5052. Finish: powder coat. Quantity: 50. Destination: United States, by courier.

Request, stored as `request.json` in the unpacked folder of `china-part-cost-estimator.zip`:

```json
{
  "parts": [
    { "file": "examples/enclosure/enclosure.step", "material": "AL_5052", "finish": "powder_coat" }
  ],
  "quantities": [50],
  "destination": "US",
  "freight": "courier"
}
```

Command:

```
node ruan.mjs estimate_cost request.json --format md
```

Output of version 7.1.1, shortened where marked:

```text
**Online platform $17.70 per product (range $11.68 to $26.08, whole order $885); factory $21.50 per product (range $14.63 to $32.40, whole order $1,075).** 50 products, delivered to the United States by courier. An estimate from published prices, not a quotation.

**What was priced**

- enclosure: Sheet metal, Aluminum 5052, 1.5 mm, flat size 204.7 × 154.7 mm, 4 bends, 4 holes, powder coat. $4.62 each at the factory
- Packing at the factory: $0.32 per product

[...]

With the factory, of the $21.50 per product: factory $4.94, freight $12.32, import duty $3.83 (rate 77.5%), customs clearance $0.41. If every rate is unfavorable: $78.79 per product.

[...]

**Weakest numbers**

- Spread of published prices, sheet metal, factory: published prices of other parts lie above and below this method. From this alone, a real quotation can lie between $17.99 and $27.64 per product. Ask one factory for a quotation of this order.
```

How to read it:

- **Read from the file:** thickness, bends, holes and flat size.
- **Freight:** $12.32 of each price. This is the DHL list price for 8 kg with the fuel surcharge, without a discount. The price of a forwarder for the whole order replaces it: `"freight": { "mode": "courier", "quoted_usd": 300, "quote_includes": "freight_only" }`.
- **Range:** the one in the first line is the range to plan with. "If every rate is unfavorable" adds up the worst value of every rate at once. The ranges under "Weakest numbers" show the effect of one number alone.

Three invented projects with every request and result are in [`examples/`](examples/).

## Use

### Command line

```
node ruan.mjs --help
node ruan.mjs estimate_cost --help
node ruan.mjs estimate_cost request.json --format md
```

Requests for the other functions, each stored as a file:

```json
{ "file": "examples/enclosure/enclosure.step" }
```

```json
{
  "start_date": "2027-03-01",
  "needed_by": "2027-09-01",
  "quantity": 50,
  "product": { "sheet_metal": true, "surface_finish": true },
  "destination": "US_EAST",
  "freight_mode": "courier",
  "order_style": "factory"
}
```

```json
{ "tool": "cost", "ids": ["dUSalum"], "detail": "detailed" }
```

```
node ruan.mjs read_part_file part.json --format md
node ruan.mjs plan_schedule plan.json --format md
node ruan.mjs list_assumptions rate.json
```

The destination of a plan names a coast or region, for example `US_EAST` or `US_WEST`, in place of `US`. The result of `list_assumptions` is best read as JSON: it holds the links and reading dates, here of the US duty on aluminum parts. With `--format md` they are missing. The cost page shows them under "Rates and sources".

Without `--format md` the result is JSON for programs. File paths inside a request count from the folder of the request file. JSON Schemas are in [`schema/`](schema/).

### MCP server

`ruan-mcp.mjs` is a local server over standard input and output. It reads the files that a request names, writes nothing and uses no network. Entry for a client that reads the `mcpServers` format, with the full path of the file on your computer:

```json
{
  "mcpServers": {
    "china-part-cost-estimator": {
      "command": "node",
      "args": ["/full/path/to/ruan-mcp.mjs"]
    }
  }
}
```

### Skill

Unpack a skill ZIP into the skill folder of the assistant and keep the folder name. From a clone, copy a folder of [`skills/`](skills/).

| Program | Folder in a project | Folder for all projects |
|---|---|---|
| Claude Code | `.claude/skills/` | `~/.claude/skills/` |
| Codex and others that follow the Agent Skills format | `.agents/skills/` | `~/.agents/skills/` |

### Web pages

Open the file in a browser. Nothing is installed, and the pages block every network connection, so a part file does not leave the computer. Languages: English and Chinese.

| File | Purpose |
|---|---|
| `part-cost-estimate.html` | Part files or dimensions to price, for sheet metal, milling, turning and 3D printing, with a request for quotation without prices |
| `delivery-date-planner.html` | Date needed to start dates, with a message for the supplier and calendar export |
| `decision-map.html` | Open and settled questions of a specification, with who said what and when |

![Step 4 of the cost page with the worked example: cost lines, price of one product and largest uncertainties](docs/cost-page.png)

The page with the enclosure of the worked example, an invented part. Material, finish, quantities, destination and freight of the example were chosen on the page.

## Accuracy

The tool was tested with public quotations and payment records, not yet with a factory quotation for our own drawings.

**Prices that the authors of the program had not seen:** 44 real prices from public quotations and payment records, among them price examples that shops publish, were kept apart and used only for testing. Typical error: 1.36 times, which means that half of the estimates are off by a factor of 1.36 or less. 41 of the 44 lie inside the stated range. By kind: 28 sheet metal prices with 1.36, 8 milling prices of platforms with 1.25, 5 milling prices of factories with 1.77, 3 printing prices with 1.06. The same prices have tested several versions, and the result was known after each. They show that a version is not worse; they are not new evidence. Versions 7.1.0 and 7.1.1 give the same results as 7.0.0 for all of them. These parts and their sources are not published, so that they can test later versions too.

**Prices left out when the rates were fitted:** 132 published prices from 24 websites are in [`src/cost-calibration.mjs`](src/cost-calibration.mjs). 24 of them did not set a rate. All 24 lie inside the range.

| Process and seller | Prices not used for the rates | Typical error, times |
|---|---|---|
| Sheet metal, factory | 11 | 1.10 |
| Sheet metal, online platform | 3 | 1.05 |
| 3D printing, online platform | 4 | 1.10 |
| Milling, factory | 3 | 1.89 |
| Milling, online platform | 2 | 1.65 |
| Vacuum casting, factory | 1 | 2.73 |

Limits:

- The table is too favorable. The 14 sheet metal prices come from the same websites as the prices that set the rates, and they had been seen when the method was chosen.
- The ranges are wide. Without freight, the high end is about 4 to 5 times the low end for sheet metal, about 10 times for milling, about 15 times for 3D printing by a factory and up to 24 times for laser-cut plastic.
- Milling, turning, vacuum casting, injection molding, laser-cut plastic and 3D printing by a factory are a reference only: the typical error against published prices is 1.5 times or more, or no price was left to test it. The first lines of the result say "only a reference, no better than the estimate of an AI model".
- Of 286 stored numbers for costs, 145 come from a public page, 12 were calculated here from published prices, 58 are partly a guess, 40 are a guess and 31 are fixed values, among them 27 densities without a source. The 12 belong to the 13 factors for the spread of published prices. The 13th, for vacuum casting by an online platform, is partly a guess and counts among the 58. `list_assumptions` counts the 145 and the 12 together as sourced. Of 84 numbers for dates, 52 come from a public page, 18 are partly a guess and 14 are a guess.
- No order made with a plan of `plan_schedule` has been followed to its arrival.
- In our test, AI models with the checklist `check-china-factory-order` did not give better answers than without it. The test was small: two answers for each task and model.

## Known faults

14 faults have an open issue with the label [`known-fault`](https://github.com/sourcewithruan/china-part-cost-estimator/issues?q=is%3Aopen+label%3Aknown-fault). Version 7.1.0 corrected 20 faults of 7.0.0. 6 of the 14 came with 7.1.0, and one case of #26. Version 7.1.1 changed only texts and packaging. The others were in 7.0.0 too. The files to repeat them are in [`known-faults/`](known-faults/). The same folder lists other known faults that have no issue. Examples that give a wrong price:

- Bend lines drawn as one rectangle on a DXF layer such as `WINDOW` or `CUTOUTS` are also cut out when they do not meet the cut corners. Put bend lines on a layer named `BEND`.
- Lines from edge to edge that are not bends, such as the center line of the plate or a saw cut, are counted as bends on a layer such as `BEND_HOLES` or `BEND_CUT`. State the layer: `"dxf_layers": {"BEND_HOLES": "cut"}`.
- Holes and windows of a tray become separate parts when the bend lines are on the layer of the outline. Put bend lines on a layer of their own.
- Arrows, angle arcs and single window lines on a bend layer are counted as bends. State `bends`. Draw a window as a closed shape on a layer `CUT`, otherwise it is not in the price.
- In a project record, two sizes with the same numbers, one in inches and one without a unit, are taken as the same. The first one is used, without a warning. Give every size a unit.

For every sheet metal part, compare the number of bends and of cutouts in the result with the drawing.

**Files saved by 7.0.0:** when a project has sizes in inches or centimeters, make the file again from the original project file. The page of 7.0.0 saved the numbers as millimeters, and a later version cannot see that.

## Reports

- [Wrong reading or wrong price](https://github.com/sourcewithruan/china-part-cost-estimator/issues/new?template=wrong-result.yml)
- [Real quotation to compare](https://github.com/sourcewithruan/china-part-cost-estimator/issues/new?template=real-quotation.yml): the most useful report, because the 44 prices of the accuracy test have been used several times.

[CONTRIBUTING.md](CONTRIBUTING.md) says what to leave out of a public report.

## Maintainer

[Ruan](https://sourcewithruan.com/?utm_source=github&utm_medium=referral&utm_campaign=part-cost-estimator) maintains this repository. The address carries a tag that shows Ruan that a visit comes from this page. Ruan also offers sourcing: it finds factories in China for prototypes and small batches, and is paid for that. The program recommends no supplier and sends nothing to Ruan. Every rate that was taken from a page names that page.

Related repositories: [china-factory-rfq-kit](https://github.com/sourcewithruan/china-factory-rfq-kit) (forms for a request for quotation in English and Chinese) and [run-china-custom-order](https://github.com/sourcewithruan/run-china-custom-order) (an order in five steps).

## License

Code and rate tables: [MIT](LICENSE). Text of the skill `check-china-factory-order`: [CC BY 4.0](licenses/CC-BY-4.0.txt). The STEP reader is Open CASCADE Technology under LGPL 2.1. All parts of others are listed in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md). The name Ruan and the Ruan logo are not covered by these licenses.

[中文说明](README.zh-CN.md)
