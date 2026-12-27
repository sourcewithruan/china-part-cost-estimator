---
name: plan-china-delivery-dates
description: Calculates if a small batch of custom products made in China can arrive by a date, from drawings and quotations over prototypes, payment, production, finish and assembly to freight and customs. Counts Chinese New Year, Golden Week, the holidays of the destination and closing days of a factory. Use it when someone asks for the lead time, the latest start or order date, whether a launch, fair or campaign date can be met, what a second prototype round costs in time, or how to win back days. Covers the US, EU, UK, Canada and Australia, by courier, air, sea or rail. Do not use it for prices, or for tracking a parcel that is already on its way.
license: MIT, Copyright (c) 2026 Ruan. The STEP reader inside the program is Open CASCADE Technology under LGPL 2.1, see LICENSE-opencascade.txt.
compatibility: Needs Node.js 22 or newer. Works offline.
metadata:
  version: "7.1.1"
---

# Delivery dates for small batches from China

The program `scripts/ruan.mjs` counts the days. You read the request, fill in the facts, and explain the result.

## Before the first call

Run `node --version`. Version 22 or newer is needed. If Node is missing, say that the tool was not run. Dates of your own are then your own estimate: call them that, and count the Chinese holidays.

## Steps

1. Collect the facts: start date and date needed, if there are any, quantity, processes, prototype rounds, what is already done, destination, freight mode.
2. Write the request to a file and run it: `node scripts/ruan.mjs plan_schedule request.json`
3. Exit code 2 means that a word or field is wrong. The result lists every fault with a pointer and the allowed words. Correct them and run again.
4. Answer the person in the form below.

The folder of this skill is `${CLAUDE_SKILL_DIR}` in Claude Code. In other programs, use the full path of this folder.

## Example

```json
{
  "start_date": "2027-01-04",
  "needed_by": "2027-06-30",
  "quantity": 50,
  "prototype_rounds": 2,
  "already_done": "nothing",
  "product": { "sheet_metal": true, "surface_finish": true, "circuit_board": true, "assembly": true },
  "destination": "US_EAST",
  "freight_mode": "air_freight"
}
```

All fields: `references/inputs.md`, or `node scripts/ruan.mjs plan_schedule --help`.

## How long does it take

Leave out `needed_by`, and `start_date` as well when nobody knows it. The plan then starts today, `answer.feasible` is null, and `calendar_days` under `typical` and `with_margin` says how long it takes.

## Only counting working days

To count Chinese working days and nothing else, give two of three values. The official holiday list and its make-up days are used:

```json
{ "count_working_days": { "first_day": "2027-01-18", "days": 25 } }
```

The answer is `last_day`: 2027-02-25. With `last_day` and `days` it is the latest first day. With both days it is the number of working days. The first and the last day count.

## Facts that change the date most

- `already_done`: `nothing`, `drawings`, `supplier_chosen`, `prototype_approved` or `mold_approved`. Ask when it is not clear.
- Every entry of `product` that is left out counts as "not in the product". The result lists them under `assumptions`. Read this list to the person.
- `cosmetic_finish`: visible surfaces that must match in color and have no marks. Four real batches took 133 to 259 days.
- Radio, battery and approval tests.
- "By air" can mean courier or air freight. Ask, or run both.
- `order_style`: `instant_quote_site` for a website with a price on upload. Weeks for the search of a supplier are then not counted.

## Dates from real life

- A step that has ended goes into `actual_dates`, a day that the supplier promised into `promised_dates`, by the id of the step. The plan uses the actual date first, the promise second, the estimate last, and shows all three.
- Known days for one step go into `duration_overrides`, by the id from `list_assumptions` with `{"tool": "schedule"}`.
- Closing days of this factory go into `factory_closing`. They replace the usual New Year closing.

## How to read the result

| Field | Meaning |
|---|---|
| `answer.feasible` | `true`: met with the reserve. `only_without_margin`: met only if nothing goes wrong. `false`: not met. `null`: no date was given |
| `answer.typical`, `answer.with_margin` | Arrival, calendar days, days late, latest start |
| `critical_path` | The steps that set the date. Time saved elsewhere does not help |
| `options_that_meet_date_with_margin` | Up to five combinations of changes, each with its risk |
| `closest_option` | When none meets the date |
| `what_if` | Failed prototype, customs check and other events, one at a time |

## Form of the answer

1. Met or not met, with both arrival dates and the latest start.
2. When it is not met: say so in the first sentence. Then the changes that would meet it, each with its risk. Do not soften it.
3. The steps that set the date.
4. The assumptions that nobody stated, and the two or three open questions.

`node scripts/ruan.mjs plan_schedule request.json --format md --lang en` (or `--lang zh`) writes this page. You may pass it on.

Say that the dates are estimates. No order made with this plan has been followed yet. A supplier's written promise is worth more than the estimate.

What the parts cost is worked out by the skill `estimate-part-cost-china`, when it is installed.

What to check before an order is agreed, paid or shipped stands in the skill `check-china-factory-order`, when it is installed. It is a list in words, without a program.
