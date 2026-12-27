---
name: estimate-part-cost-china
description: Estimates the factory price and delivered cost of custom parts made in China, for 1 to 1,000 products, from STEP or DXF files or from dimensions. Covers sheet metal, CNC milling and turning, 3D printing, vacuum casting, injection molding with an aluminum tool, and laser-cut plastic or wood, with finish, courier, air or sea freight, import duty and first-order costs. Use it when someone asks what a part, enclosure, bracket or small batch costs, asks for the landed cost or tariff effect on custom parts, attaches a STEP or DXF file and asks for a price, or wants to judge one factory price. Do not use it for finished consumer goods, catalog parts, delivery dates, or the comparison of several real quotations (check-china-factory-order).
license: MIT, Copyright (c) 2026 Ruan. The STEP reader is Open CASCADE Technology under LGPL 2.1, see LICENSE-opencascade.txt.
compatibility: Needs Node.js 22 or newer. Works offline.
metadata:
  version: "7.1.1"
---

# Cost of custom parts from China

The program `scripts/ruan.mjs` calculates. You read the request, fill in the facts, and explain the result.

## Before the first call

Run `node --version`. Version 22 or newer is needed. If Node is missing, say that the tool was not run, and ask the person to run it on a computer with Node. A price of your own is then your own estimate: call it that.

## Steps

1. Collect the facts: file or dimensions, process, material, finish, pieces per product, quantity, destination country, freight mode, and who makes the parts, if that is known.
2. With a file, look at it first:
   `node scripts/ruan.mjs read_part_file request.json` with `{"file": "/full/path/part.step"}`
3. Write the request to a file and run it:
   `node scripts/ruan.mjs estimate_cost request.json`
4. Exit code 2 means that a word or field is wrong. The result lists every fault with a pointer and the allowed words. Correct them and run again. Exit code 4 means that the geometry has no price here, for example bends in 25 mm steel. Say why, and do not replace the refusal with a price. When only some parts have no price, the rest is priced and `without_price` names the others.
5. Answer the person in the form below.

The folder of this skill is `${CLAUDE_SKILL_DIR}` in Claude Code. In other programs, use the full path of this folder.

## Example

Three sheet metal trays from a file, 50 and 100 products, to Germany by air:

```json
{
  "name": "Sensor tray",
  "parts": [{ "file": "tray.step", "material": "5052", "finish": "powder_coat", "quantity_per_product": 3 }],
  "quantities": [50, 100],
  "destination": "DE",
  "freight": { "mode": "air_freight" }
}
```

A milled part without a file:

```json
{
  "parts": [{ "process": "cnc_milling", "length_mm": 80, "width_mm": 50, "height_mm": 20, "volume_percent": 45, "holes": 4, "tapped_holes": 2, "sides_machined": 2, "material": "6061", "finish": "anodize_clear" }],
  "quantities": [50],
  "destination": "US",
  "freight": { "mode": "courier" }
}
```

All fields: `references/inputs.md`, or `node scripts/ruan.mjs estimate_cost --help`.

## Two sellers

The same part has two prices in China. `seller` says which one is meant:

- `online_platform`: orders of many customers are pooled and the price appears at once (JLCCNC, JLC3DP, PCBWay). Small orders are cheap.
- `factory`: a shop that sets up its machines for this order, or a print service that quotes each order. Small orders carry a setup charge.

When nobody has said which one, leave `seller` out. The result then holds both, `answer.online_platform` and `answer.factory`. Give both prices, never only one.

## Facts that you may not fill in yourself

- For sheet metal, `length_mm` and `width_mm` are the flat size before bending. When a person gives one size for a bent part, ask which one it is, or say which one you used. The size after bending goes into `folded_size_mm`.
- The process, when only a file is given. A sheet part, a turned part or a printing material settles it. When the shape does not, the result holds `answer.process_prices`: the same product milled, printed or made from sheet. For aluminum, brass, copper and carbon steel no printing price is stored, and a warning says so. Give these prices side by side and ask how the part is made. When the person has said it, write it into `process`: it is obeyed.
- Quantity, destination, material and finish. When one is missing, ask. If the person wants a first idea, choose one, and say in the answer that you chose it.
- "By air" can mean courier or air freight. Ask, or run both.
- A price of a bought part. Leave `unit_price_usd` null. It is then listed as unknown and is in no total.
- A duty rate from memory. The tool holds dated rates for the US, the EU and the UK. For other countries a customs broker gives `customs.duty_rate_percent`: 40 means 40 %, and 0.4 means 0.4 %.
- What a freight quote contains. `freight.quote_includes` says whether customs clearance and duty are in it, and `quoted_for_quantity` for how many products it was given. It is used for that quantity only.
- Lithium batteries. Set `freight.lithium_battery`. Air and sea freight for them is not priced as ordinary goods.

## How to read the result

| Field | Meaning |
|---|---|
| `answer.online_platform`, `answer.factory` | Without `seller`: the two prices. Each holds the fields below. With `seller` these fields stand in `answer` itself |
| `delivered_per_product` | Delivered cost for one product, with `low` and `high`. Import tax is not in it |
| `delivered_order` | The whole order |
| `reference_only` | `true`: the typical error against published prices is 1.50 times or more, or there was no unseen price to test it. Say right after the price that it is only a reference and no better than your own estimate |
| `answer.check_first` | Faults or limits of the shape that can make the price wrong. They come before the price |
| `answer.process_prices` | Only when no process was stated and the shape does not settle it: the price for each process that is possible |
| `without_price` | Parts without a price, by name. The total is then not the whole product |
| `answer.lines_without_price` | Bought items that are in no total |
| `top_uncertainties` | The numbers that move the result most, and how to settle each |
| `alternatives` | The same order with each freight mode |
| `first_order` | Prototype, fixtures, inspection and other one-time costs. `unknown` lists those without a number |
| `savings` | Single changes that lower the cost |
| `assumptions` | Defaults that nobody stated |
| `accuracy` | Comparison with published prices, by process and quantity |
| `freight_weight` | Gross weight, volume weight, and the one that is billed |

## Form of the answer

1. The delivered cost for one product and for the whole order, from a platform and from a factory, with the range, the quantity, the country and the freight mode. The price comes first. When `reference_only` is true or something has no price, say so in the next sentence.
2. What it holds and what it leaves out, in one or two sentences.
3. The two or three weakest numbers and how to settle them.
4. The questions that are still open.

`node scripts/ruan.mjs estimate_cost request.json --format md --lang en` (or `--lang zh`) writes this page. You may pass it on.

Always say that this is an estimate from published prices and not a quotation. The tool was tested with public quotations and payment records, not yet with a factory quotation for our own drawings. Do not round the range away, and do not present the middle value as the price.

## Replies, quotations, orders, payments

This program reads none of them. Read them yourself. The skill `check-china-factory-order`, when it is installed, lists what to check before a text is sent or an order is agreed, paid or shipped.

## Delivery dates

When the goods can arrive, and what to change when they come too late, is worked out by the skill `plan-china-delivery-dates`, when it is installed.

## Check a number

`node scripts/ruan.mjs list_assumptions request.json` with `{"tool": "cost", "evidence": "guess"}` lists the numbers that are guesses. Put a better value into `rate_overrides` of the request, by its id.
