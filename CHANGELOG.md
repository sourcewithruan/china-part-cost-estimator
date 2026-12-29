# Changelog

From 7.0.0 on, the version number follows [Semantic Versioning](https://semver.org/): the first number changes when a field or a function is removed or renamed, the second when results change or something is added, the third for corrections of text and packaging.

## Unreleased

- DXF trays with four bend lines joining the cut corners on the outline layer now keep their holes and windows. The drawings in #26 give one tray each, at the same prices as when the bend lines are on the BEND layer.

## 7.1.1 - 2026-12-27

Corrects texts and packaging. No price, date, rate or duration changed, and drawings are read as in 7.1.0. The 14 faults with an open issue are still there.

- The first step of the cost page, its exported tables and its print page now count 132 rates from public sources and 12 that were calculated here from published prices. 7.1.0 gave 144 from public sources. The table of `list_assumptions` marks the 12 in the same way.
- The results, the skill `estimate-part-cost-china` and the README say in the same words what the tool was tested with: public quotations and payment records, not yet a factory quotation for our own drawings.
- `china-part-cost-estimator.zip` and the two skills with a program now hold the folder `schema/`. `--help` and the MCP server name the schema files by their full path, and only when the files are there. In 7.1.0 they named files that the downloads did not hold.
- In `china-part-cost-estimator.zip`, links of the README to files that the ZIP does not hold now lead to the same version on GitHub. In 7.1.0 they led nowhere.
- `known-faults/README.md` says how to get `ruan.mjs` in a fresh clone.
- The README, its Chinese version, `THIRD-PARTY-NOTICES.md` and `known-faults/README.md` give the same count of the factors for the spread of published prices: 13, of which 12 were calculated here and one is partly a guess.
- The picture of the cost page in the README shows the worked example with its values chosen on the page. Before, the page named four of them as assumed.

## 7.1.0 - 2026-12-26

Corrects 20 faults of 7.0.0. No rate and no duration was changed.

**Make project files with sizes in inches again.** The web page of 7.0.0 saved a size of 4 × 2 × 1 inches as 4 × 2 × 1 millimeters. Such a file stays wrong in 7.1.0. Open the original project file in the new page and save it again, or correct the size in the page. The same applies to files in which 7.0.0 has saved its own default values: nothing in them says which values somebody chose.

### Results that change

- A straight line from edge to edge counts as a bend when the name of its DXF layer contains a word for bends and also a word such as window, slot, cut, relief or hole (#2). It does not count when another layer holds only bends, when the layer also holds the outline, when the material is laser cut, when it crosses another line inside the plate, when it is the center line of a hole of 6 mm or more and has the type CENTER or runs past the edge, or when `bends` or `dxf_layers` is stated.
- A closed shape on a layer named after openings, such as window, cutout or opening, is a cutout, also near the bends (#3). A rectangle on such a layer is read as four bend lines when at least three of its corners lie within 2 mm of the cut corners of the outline, or when its line has the type CENTER, DASHED or similar.
- Countersinks as deep as the sheet are priced (#10).
- Thin parts with sharp bends get a milling price when their material has no sheet metal price, for example POM or brass (#11).
- The row for another quantity counts every part that has a price at that quantity, and names the added part (#12).
- Sizes and thicknesses in a project record are converted from their unit (#18).
- A relief notch drawn past the edge of a plate no longer makes separate parts, when `close_gaps_mm` covers the overshoot (#19).
- A quantity such as `50 sets` or `1,000` in a project record is read by `estimate_cost`. For `5,10` and `50,100` it asks which quantity is meant. 7.0.0 gave no price for any of them.
- `plan_schedule` plans `US_WEST` as delivery country of a project record for the West Coast. 7.0.0 planned it for the East Coast.
- `plan_schedule` gives dates for Belgium, and for a saved port also when the record names a country without stored times, for example Poland. The result then names both. 7.0.0 gave an error.

### Messages that change

- `plan_schedule` names a country without stored times first, when the dates are for a port that is saved in the record. Without such a port, or when nobody has chosen it, there are no dates (#8). The same message stands above right dates when the text of the record is a city or a country in its own language, for example `Hamburg` with the port for Germany.
- For a destination such as `USA, Chicago`, which names the country but no coast, or `USA / Germany`, which names two countries, the error of `plan_schedule` asks which one is meant. 7.0.0 said that it does not know the text. A record that says only `USA` is planned for the East Coast, as in 7.0.0.
- The result says which lines were counted as bends on a layer with a mixed name, and how to change it. When the sheet is too thick for these bends, the error says the same (#2).
- The result asks for the process when a part of aluminum 6061 with thin walls and sharp bends may be milled (#1).
- A rectangle on a cut layer that is read as four bend lines is named, with the way to change it. So is a rectangle that is cut although bends are stated (#3).
- An error names laser cutting for a flat plastic plate up to 6 mm, milling for a thicker block, and a material that can be turned for a round bar (#4, #15).
- The price for 3D printing names the printing material (#5).
- An open outline is also reported when the part fills less than half of its bounding box (#6).
- Two ways to write the same material, finish, quantity or courier are no longer two values (#13).
- An open window in the middle of a plate and a notch at its edge are named separately (#14).
- A unit of length in a project record that the program does not know is named. The number counts as millimeters, as in 7.0.0 (#18).
- The example in an error message keeps the field names (#16).
- The reason for the price gap of small vacuum casting orders names the master model and the molds (#20).

### Web pages

- A saved project keeps the list of values that nobody has chosen, in the new field `not_chosen`. The pages and the command line name them. The button "Keep this value" turns a default into a choice (#7).
- The delivery date page names a country without stored times and does not replace it (#8).
- The decision map reads more ways to write the date of an objection, and says so when it cannot read one (#9).
- Step 4 of the cost page names parts that are not in the price (#17).

### Added

- `not_chosen` in the project record, `also_counts` for other quantities in the result of `estimate_cost`.

### Worse than in 7.0.0

Each of these has an open issue.

- A window in a tray becomes a second part when the bend lines are on the layer of the outline (#26). Holes on that layer do the same, as in 7.0.0.
- Contradicting finishes with colons, and freight lines that differ only in brackets, are not reported (#29).
- For an acrylic or MDF disc of more than 6 mm the error suggests another material (#30).
- The cost page asks for the country again when the record names a city and the port was chosen on the delivery date page (#32).
- Step 4 of the cost page is cut off at the bottom when two messages stand above the table (#33).
- Bend lines drawn as one rectangle on a layer such as `WINDOW` are also cut out when they do not meet the cut corners (#34).
- Single lines from edge to edge that are not bends are counted as bends on a layer such as `BEND_HOLES` (#35).

### Known faults

14 faults have an open issue: #21 to #24 and #26 to #35. `known-faults/README.md` lists smaller ones, with the first version that has them.

## 7.0.0 - 2026-12-26

First public version. Versions 1 to 6 were internal steps, made on December 24 and 25, 2026. They were not published.

### Content

- Four functions: `read_part_file`, `estimate_cost`, `plan_schedule`, `list_assumptions`. The command line program, the MCP server and the web pages use the same code.
- Three offline web pages in English and Chinese: part cost, delivery dates, decision map.
- Three skills: two with the program, and the checklist `check-china-factory-order` without a program.

### Known faults

24 faults have an issue and files in `known-faults/`. `known-faults/README.md` lists other known faults without an issue.
