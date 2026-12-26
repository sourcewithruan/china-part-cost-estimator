// What each result holds. a: fields of `answer`. f: other fields. A test compares this list with real results of every function.
const T = { s: 'string', n: 'number', b: 'boolean', o: 'object', a: 'array' };
const FRAME = {
  schema: 's Name and version of this result form.',
  status: 's ok or error.',
  tool_version: 's Version of the tool.',
  data_date: 's Day on which the stored numbers were last read, or the day used as today.',
  inputs_used: 'o The request as it was understood.',
  assumptions: 'a Every default that was used because the request did not state it.',
  warnings: 'a Things to check, with a code.',
  not_included: 'a What the numbers leave out.',
  questions: 'a Open questions: to (whom), en, zh, why.',
  next_step: 'o? The next useful step, en and zh.',
  corrections: 'a Words that were changed to a known word: pointer, from, to.',
  errors: 'a Only with status error. Every fault: code, pointer, got, allowed, did_you_mean, detail.',
  omitted: 'o Only in short results: what was cut, by field.',
  omitted_note: 's How to get the rest.',
  page: 's Only on request: one page in plain words.',
  record_changes: 'a Steps to write into project.json, as RFC 6902 add and replace.',
  names_zh: 'o Chinese names of the parts in the project record.',
  from_project: 'a Values that were taken from the project record.',
  request_from_project: 'o Only with status error: the request that was made from the project record.',
  saved: 's Only on the command line with --save: the file that was written.',
};
const OWN = {
  read_part_file: {
    a: { parts: 'n Different parts in the file.', can_be_priced: 'n Parts that estimate_cost can price.' },
    f: {
      file: 's File name.',
      sha256_prefix: 's? Start of the checksum of the file.',
      parts:
        'a Each part: process, sizes in mm, bends, holes, volume, how each DXF layer was read (layers), the K factor of a STEP sheet part (k_factor), or the reason why it has no price. null means that the file does not state it.',
      notes: 'a Remarks that change nothing.',
    },
  },
  estimate_cost: {
    a: {
      quantity: 'n Products in the order.',
      currency: 's Always USD.',
      freight_mode: 's Freight mode of this answer.',
      destination: 's Country code.',
      seller:
        's? online_platform or factory. not_stated: the request named none, and both prices stand side by side in online_platform and factory. null: no custom part.',
      online_platform:
        'o Only without a stated seller: the price fields below for an online platform with pooled orders. no_price gives the reason when no published price supports this quantity.',
      factory:
        'o Only without a stated seller: the same fields for a factory that sets up for this order. A print service that quotes each order counts as a factory.',
      why_prices_differ: 'o Only when the two prices are 1.5 times apart or more: the reason, en and zh.',
      process_prices:
        'o Only when a file part has no stated process and its shape does not settle it: the prices per product as it was priced, and with these parts made another way. Ask which one is right, then state process.',
      print_prices:
        'o Only with printed parts: the two published price levels of print services, used and other. They are far apart, and no value between them is used.',
      reference_only:
        'b true: the check against published prices shows a typical error of 1.5 times or more, or no unseen price exists. No better than the estimate of an AI model.',
      delivered_per_product: 'o? Delivered cost for one product: value, low, high. Import tax is not in it. null with ex_works.',
      delivered_order: 'n? Delivered cost of the whole order. null with ex_works.',
      factory_per_product: 'n Price of the seller for one product, before freight.',
      factory_per_product_low: 'n Low end.',
      factory_per_product_high: 'n High end.',
      factory_order: 'n Price of the seller for the whole order.',
      import_vat_not_included: 'n? Import tax of the whole order, paid in addition. null: not known.',
      check_first: 'a Codes of the warnings that change the price. Read them before the price is used.',
      lines_without_price: 'n Parts and bought items without a price. They are in no total.',
    },
    f: {
      priced:
        'a What was priced, one line for each part: process, material, size, finish, and what the tool chose because it was not stated. Tell the user before the price.',
      in_freight_quote: 'a What the quoted freight price already holds: clearance, duty.',
      without_price:
        'a Parts and items that are in no total: id, name, and what is missing (price, board_price, price_for_size, price_for_material, duty_rate, platform_price, process, process_not_priced). While this list exists, no total is the price of the whole product.',
      other_quantities:
        'a The prices for every other quantity of the request. also_counts names the parts that have a platform price at that quantity and none at the first one: the answer is without them, this price holds them.',
      details_for: 's Only without a stated seller: the seller that all details below belong to.',
      details_note: 'o How to get the details of the other seller, en and zh.',
      freight_weight: 'o Weight behind the freight: net, gross, volume weight, billed weight, and which of them is billed.',
      rates_read_on: 's Day on which the rates were read.',
      range: 'o How low and high were made, and the two extreme cases.',
      lines_order_usd: 'a Every cost line of the order: amount, share, formula, rate ids, weakest evidence.',
      alternatives: 'a The same order with every freight mode.',
      top_uncertainties: 'a The numbers that move the result most, and how to settle each.',
      first_order: 'o One-time costs of the first order. unknown lists those without a number.',
      savings: 'a Single changes that lower the cost, with what to check.',
      accuracy: 'os Comparison of this method with published prices, by process and quantity. Text in the short result.',
      duty: 'o? Import duty by goods and rate.',
      chinese_vat: 's How Chinese VAT is treated.',
      evidence: 'o Number of used rates by evidence.',
      parts: 'a Each part as it was priced.',
      bought_items: 'a Each bought item.',
      rates_used: 'a Every rate of this estimate with source and date.',
    },
  },
  plan_schedule: {
    a: {
      first_day: 's Only with count_working_days: first working day that counts.',
      last_day: 's Only with count_working_days: last working day that counts.',
      days: 'n Only with count_working_days: working days.',
      calendar_days: 'n Only with count_working_days: calendar days from first_day to last_day.',
      next_working_day: 's Only with count_working_days: the working day after last_day.',
      feasible:
        'bs? true: met with the reserve. only_without_margin: met only if nothing goes wrong. false: not met. null: no date was given.',
      needed_by: 's? The date asked for.',
      start_date: 's First day of work.',
      condition: 'o Only when the date depends on the day the buyer accepts the prototype: that condition in en and zh.',
      typical:
        'o With typical times: arrival, calendar_days from the start to the arrival, days_late, latest_start. The last two are null without a date to meet.',
      with_margin: 'o The same with the reserve.',
      reserve_days: 'n Calendar days between the two arrivals.',
    },
    f: {
      human_decisions: 'a What only a person may decide.',
      critical_path: 'a Steps that set the arrival date.',
      critical_path_definition: 's What critical means here.',
      options_that_meet_date_with_margin: 'a Up to five combinations of changes that meet the date with the reserve, with their risk.',
      closest_option: 'o? When none meets it: the combination that comes closest.',
      combinations_tried: 'n Number of combinations calculated.',
      what_if: 'a Events that would make it later, one at a time.',
      deadlines: 'a Latest days for decisions and orders.',
      steps: 'a Every step: dates, float, actual and promised dates.',
      closures: 'a Factory holidays that were counted.',
      make_up_days: 'a Only with count_working_days: weekend days that count as working days.',
      sources: 'a Only with count_working_days: the official holiday lists.',
      destination_holidays: 'o Holiday calendar of the destination.',
      evidence: 'o Number of used durations by evidence.',
      accuracy: 'os What is known about real projects. Text in the short result.',
      durations_used: 'a Every duration of this plan with source.',
    },
  },
  list_assumptions: {
    a: {
      stored: 'n Numbers stored.',
      shown: 'n Numbers shown.',
      sourced: 'n With a source.',
      partly_guess: 'n Partly a guess.',
      guess: 'n Guesses.',
      constant: 'n Fixed constants.',
    },
    f: { rows: 'a id, name, value, low, high, unit, evidence, sources.' },
  },
};
const field = (t) => {
    const m = /^([snboa]+)(\?)? (.*)$/s.exec(t),
      k = [...[...m[1]].map((c) => T[c]), ...(m[2] ? ['null'] : [])];
    return { type: k.length > 1 ? k : k[0], description: m[3] };
  },
  fields = (o) => Object.fromEntries(Object.entries(o).map(([k, t]) => [k, field(t)]));
export const OWN_FIELDS = OWN;
export function resultSchema(name, schema) {
  const { a, f } = OWN[name],
    own = fields(f);
  return {
    type: 'object',
    description: `Result of ${name}.`,
    properties: {
      ...fields(FRAME),
      schema: { type: 'string', description: 'Name and version of this result form: ' + schema + '.' },
      answer: { type: 'object', description: 'The answer itself.', properties: fields(a) },
      ...own,
    },
    required: ['schema', 'status', 'tool_version'],
  };
}
