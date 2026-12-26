// The one project record that the web pages save: its fields, reading it, the old decision map format, and what the cost and schedule functions need from it.
// Requests, replies, inspections, changes, shipments and handovers stay in the form, so that records of versions 4 and 5 open unchanged. Nothing here writes them.
import { str, numb, int, bool, date, list, obj, any, one, nearest, same, toMM } from './check.mjs';
import { digest } from './sha.mjs';
import { sameFact, countOf } from './same-fact.mjs';
import { N } from './text.mjs';
import { SHIPMENT } from './ship-fields.mjs';
import {
  FIELDS,
  AKA,
  PROCESSES,
  PROCESS_WORDS,
  countryCode,
  against,
  AGAINST,
  portOf,
  isPort,
  areaOf,
  fieldOf,
} from './project-fields.mjs';
import { QUOTE } from './quote-fields.mjs';
import { decisionFault, inspectionDay } from './consent.mjs';
import { readJson, depthOf } from './json.mjs';
import { readDate } from './words.mjs';

const O = (f, d, o = {}) => obj(f, d, { open: true, ...o }),
  S = (d, max = 300, o = {}) => str(d, { max, nul: true, ...o }),
  ids = (d) => list(str('id', { max: 60 }), d, { max: 500, def: [], quiet: true }),
  D = (d) => date(d, { nul: true }),
  id = str('Id, unique in its list. It is never used again for something else.', { req: true, min: 1, max: 60 });
export const STATUS = [
  ['settled', 'done', '已定', 'agreed'],
  ['said', 'said_not_settled', 'said, not settled', '说过没定'],
  ['open', 'unknown', '未定'],
  ['on_hold', 'hold', 'on hold', '先放着'],
];
const BASIS = [['stated'], ['measured'], ['calculated'], ['default'], ['guess']],
  SRC_KIND = [
    ['buyer_message', 'user_message', 'human_message'],
    ['supplier_message', 'factory_message'],
    ['agent_message', 'ai_message'],
    ['file'],
    ['web_page', 'web'],
    ['measurement'],
    ['calculation'],
  ];
export const VALUE = O(
  {
    v: any('The value: a number, a text, or null when it is unknown.'),
    v_zh: S('The same value in Chinese, for a text value.', 2000),
    unit: S('Unit: mm, um, kg, pcs, C, days ...', 30),
    low: numb('Lower limit.', { nul: true }),
    high: numb('Upper limit.', { nul: true }),
    status: one(STATUS, 'settled: confirmed by a person. said: someone stated it. open: not known. on_hold: left for later on purpose.'),
    basis: one(BASIS, 'stated: somebody wrote or said it. measured, calculated, default (a usual value), guess.', { nul: true }),
    src: ids('Ids of the sources.'),
    quote: S('The exact words of the source.', 4000),
    by: S('Id of the party that said it.', 60),
    date: D('Day it was said.'),
    valid_from: D('First day it holds.'),
    revisit_on: D('For on_hold: the day to look at it again.'),
    since_rev: int('Revision since which it holds.', { nul: true, min: 0, max: 9999 }),
    via_change: S('Id of the approved change that set the value.', 60),
    settled_by: S('Id of the buyer message that confirmed the whole revision with this value.', 60),
    share_ok: any(
      'Only for an amount of money: the words of the buyer that allow a supplier to see this line, as {"src": id of the message, "words": exact words, "reason": one sentence}. Without it the line stays out of every text for a supplier.',
    ),
    private: bool('true: never sent to a supplier.', { def: false, quiet: true }),
    note: S('Note, for on_hold the reason.', 2000),
  },
  'A fact with its unit, status, source and exact words.',
);
const VAT = () => bool('true: 13% Chinese VAT is in the price. false: it is not. null: not stated.', { nul: true });
export const READING = obj(
  {
    line_id: str('Line id.', { req: true, max: 60 }),
    serial: S('Serial number of the piece.', 60),
    reading: numb('Measured value. null: not measured.', { nul: true }),
    result_text: one(
      [
        ['pass', 'yes', 'ok'],
        ['fail', 'no'],
      ],
      'For a yes or no check.',
      { nul: true },
    ),
    unit: S('Unit of the reading.', 30),
    uncertainty_k2: numb('Measuring uncertainty with k = 2, in the same unit.', { nul: true, min: 0, aka: ['uncertainty'] }),
    tool: S('Measuring tool.', 120),
    photo: S('Photo file.', 500),
    witness: S('Named person who saw it.', 120),
    made_to_rev: int('Revision to which this piece was made.', { nul: true, min: 0 }),
    at: D('Day of the reading.'),
  },
  'One reading.',
);
export const PROJECT = O(
  {
    schema: str('project/1', { quiet: true, max: 40 }),
    schema_version: str('1.0', { quiet: true, max: 20 }),
    project: O(
      {
        id: S('Project id.', 60),
        title_en: S('Name in English.', 120),
        title_zh: S('Name in Chinese.', 120),
        created: D('Day of creation.'),
        updated: D('Day of the last change.'),
        supplier: any(
          'The supplier that the buyer chose, as {"party": party id, "src": id of the message of the buyer, "words": exact words, "reason": one sentence}. Not needed while the record names only one supplier.',
        ),
        report_currency: str('Currency of the results.', { def: 'USD', quiet: true, max: 3 }),
        current_rev: int('Released revision in force. 0: nothing released.', { def: 0, quiet: true, min: 0, max: 9999 }),
        releases: list(
          O(
            {
              rev: int('Revision.', { req: true, min: 1 }),
              date: D('Day.'),
              sha256: S('Checksum of the lines.', 64),
              released_by: S('Party id.', 60),
              src: S('Source id of the confirmation.', 60),
              words: S('Exact words of the confirmation.', 4000),
              reason: S('Why these words confirm it.', 1000),
              reminders: any('Reminders of the word lists that stood when it was stored.'),
              differs: any('Every line that differs from the revision before, with old and new value and the words for it.'),
              note: S('Note.', 1000),
              lines: any('The line values of this revision, by line id.'),
              setup: any('The parts of this revision: kind, process, pieces per product and files.'),
            },
            'A released revision.',
          ),
          'Released revisions.',
          { max: 500, def: [], quiet: true },
        ),
      },
      'Name and revisions.',
      { fill: true },
    ),
    sources: list(
      O(
        {
          id,
          kind: one(SRC_KIND, 'Kind of source. Only a buyer_message can settle a line.', { req: true }),
          party: S('Party id.', 60),
          channel: S('Email, WeChat, call ...', 60),
          received: D('Day it was received.'),
          page_date: D('Date of the page.'),
          valid_to: D('Last day it holds.'),
          read: D('Day it was read.'),
          url_or_path: S('Address or path.', 1000),
          sha256: S('Checksum.', 64),
          lang: S('Language.', 20),
          text: S('Full text of the message, unchanged.', 40000),
        },
        'Where facts come from.',
      ),
      'Messages, files, pages, measurements.',
      { max: 1000, def: [], quiet: true },
    ),
    parties: list(
      O(
        {
          id,
          role: one(
            [['buyer'], ['agent'], ['supplier', 'factory'], ['inspector'], ['broker'], ['carrier', 'forwarder'], ['importer'], ['ai']],
            'Role.',
            { req: true },
          ),
          name: S('Name.', 200),
          legal_name_zh: S('Registered Chinese name.', 200),
          company_code_18: S('Unified social credit code.', 30),
          makes: ids('Part ids this supplier makes.'),
          closures: list(
            O(
              { from: date('First closed day.', { req: true }), to: date('Last closed day.', { req: true }), src: S('Source id.', 60) },
              'Closing dates.',
            ),
            'Closing dates stated by the supplier.',
            { max: 20, def: [], quiet: true },
          ),
        },
        'A person or company.',
      ),
      'Everyone involved.',
      { max: 200, def: [], quiet: true },
    ),
    files: list(
      O(
        {
          id,
          name: str('File name or path.', { req: true, max: 1000 }),
          rev: S('Revision of the file.', 60),
          sha256: S('Checksum.', 64),
          role: S('geometry, drawing, board, parts_list, placement, firmware, photo.', 60),
          part: S('Part id.', 60),
        },
        'A file.',
      ),
      'Files.',
      { max: 500, def: [], quiet: true },
    ),
    parts: list(
      O(
        {
          id,
          name_en: S('Name in English.', 120, { aka: ['name'] }),
          name_zh: S('Name in Chinese.', 120),
          kind: one(
            [['make', 'made'], ['buy', 'bought'], ['buyer_supplied']],
            'make: made to a drawing. buy: bought. buyer_supplied: sent by the buyer.',
            { def: 'make', quiet: true },
          ),
          process: one(PROCESS_WORDS, 'How it is made. null: not known.', { nul: true }),
          per_set: int('Pieces in one product.', { def: 1, min: 1, max: 1000, aka: ['quantity_per_product', 'per_product'] }),
          files: ids('File ids.'),
          cost: any('Extra fields for estimate_cost, for example {"volume_percent": 45, "holes": 4}.'),
        },
        'A part of the product.',
      ),
      'Parts.',
      { max: 200, def: [], quiet: true },
    ),
    lines: list(
      O(
        {
          id,
          part: S('Part id, null for the whole product.', 60),
          between: list(str('Part id', { max: 60 }), 'Two part ids, for a fact about how they fit.', { nul: true, max: 2 }),
          field: str('What the line states, for example thickness. Known names: ' + Object.keys(FIELDS).join(', ') + '.', {
            req: true,
            max: 60,
          }),
          label_en: S('Own wording in English.', 300),
          label_zh: S('Own wording in Chinese.', 300),
          value: VALUE,
          critical: bool('true: must be settled before an order and measured.', { def: false, quiet: true }),
          applies: one([['before_finish'], ['after_finish'], ['na']], 'Limits hold before or after the finish.', { nul: true }),
          needed_for: ids('request, order, batch, ship.'),
          depends_on: ids('Lines from which this one follows.'),
          check: O(
            {
              type: one([['variable'], ['attribute']], 'variable: measured. attribute: yes or no.', { def: 'variable', quiet: true }),
              method: S('How it is checked.', 500),
              tool: S('Tool.', 120),
              uncertainty_k2: numb('Measuring uncertainty with k = 2.', { nul: true, min: 0, aka: ['uncertainty'] }),
              count: any('all, or a number of pieces.'),
            },
            'How it is checked.',
            { nul: true },
          ),
          fit: any(
            'A sum of the older versions. It is kept and not checked. {"kind": "screw", "screw": "L9", "stack": ["L2"], "engagement_min": 4}',
          ),
          removed_in_rev: int('Revision that removed the line.', { nul: true, min: 1 }),
          history: list(any('Earlier value'), 'Earlier values.', { max: 500, def: [], quiet: true }),
        },
        'One line of the specification. One line holds one fact that can be checked.',
      ),
      'The specification.',
      { max: 600, def: [], quiet: true },
    ),
    decisions: list(
      O(
        {
          id,
          group: S('Group.', 300),
          question: str('Question.', { req: true, max: 2000 }),
          answer: S('Answer.', 4000),
          status: one(STATUS, 'Status.', { def: 'open', quiet: true }),
          recorded_in: S('Where the decision is written.', 300),
          decided_on: S('Day.', 300),
          line_ids: ids('Lines this question settles.'),
          ask: S('Who must answer: buyer, supplier, self.', 60),
          discussion: list(any('Idea, point for, point against or question.'), 'Ideas and arguments.', { max: 500, def: [], quiet: true }),
          history: list(any('Earlier answer'), 'Earlier answers.', { max: 500, def: [], quiet: true }),
        },
        'A question with its answer.',
      ),
      'The decision map.',
      { max: 1000, def: [], quiet: true },
    ),
    requests: list(
      O(
        {
          id,
          rev: int('Revision.', { nul: true, min: 0 }),
          party: S('Supplier.', 60),
          lines: ids('Line ids.'),
          sha256: S('Checksum of the text.', 64),
          files: ids('File ids.'),
          written: D('Day it was written.'),
          sent: D('Day it was sent.'),
        },
        'A request that was written.',
      ),
      'Requests to suppliers.',
      { max: 200, def: [], quiet: true },
    ),
    replies: list(
      O(
        {
          id,
          request_id: S('Request id.', 60),
          supplier_alias: S('Supplier.', 60, { aka: ['party'] }),
          src: S('Source id of the text.', 60),
          rev: int('Revision that was answered.', { nul: true, min: 0 }),
          event_type: S('Kind of event.', 60),
          source_format: S('Form of the text.', 60),
          occurred_at: D('Day of the reply.'),
          evidence_ref_sha256: S('Checksum of the text.', 64),
          package_sha256: S('Checksum of the request.', 64),
          marks: list(any('mark'), 'Marks.', { max: 600, def: [], quiet: true }),
          counts: any('Number of each mark.'),
          conflicts: list(any('Words that do not fit the mark, with the answer that was given.'), 'Contradictions.', {
            max: 600,
            def: [],
            quiet: true,
          }),
          price: any('Price with its exact words.'),
          payment_stop: O(
            {
              stop: bool('A note of the older versions. It is kept and no function reads it.', { def: true, quiet: true }),
              words: list(any('Words'), 'Words about payment.', { max: 100, def: [], quiet: true }),
              check: any('The check that ends the stop: called, number_from, day, matches, and the message of the buyer that reports it.'),
              no_account: any('Reason why the words name no account at all.'),
              cleared_by: S('Of an older record. It no longer ends a stop.', 60),
            },
            'Payment stop.',
            { nul: true },
          ),
        },
        'A reply, marked line by line.',
      ),
      'Replies.',
      { max: 500, def: [], quiet: true },
    ),
    quotes: list(
      O({ ...QUOTE.fields, parts: ids('Part ids in this quotation. Empty: the whole product.'), recorded_on: D('Day.') }, 'A quotation.'),
      'Quotations.',
      { max: 200, def: [], quiet: true },
    ),
    inspections: list(
      O(
        {
          id,
          kind: one([['prototype'], ['first_unit'], ['batch'], ['arrival']], 'What was inspected.', { def: 'prototype', quiet: true }),
          date: D('Day of the inspection.'),
          rev: int('Revision.', { nul: true, min: 0 }),
          made_by_batch_method: bool('Was it made in the way the batch will be made?', { nul: true }),
          guard_factor: numb('Share of the measuring uncertainty that was kept away from the limits.', { nul: true, min: 0.82, max: 1 }),
          readings: list(READING, 'Readings.', { max: 2000, def: [], quiet: true }),
          results: list(any('Result'), 'PASS, HOLD or FAIL for each reading.', { max: 2000, def: [], quiet: true }),
          decision: O(
            {
              value: one([['accept', 'accepted'], ['accept_with_deviation'], ['reject', 'rejected']], 'Decision of a person.', {
                nul: true,
              }),
              by: S('Party id.', 60),
              date: D('Day.'),
              src: S('Source id of the exact words.', 60),
              deviations: ids('Line ids.'),
              words: S('Exact words.', 4000),
              reason: S('Why these words mean it.', 1000),
              reminders: any('Reminders of the word lists that stood when it was stored.'),
              carried_from: S('Earlier inspection of the same revision from which the decision was taken over.', 60),
            },
            'Decision.',
            { nul: true },
          ),
        },
        'An inspection.',
      ),
      'Inspections.',
      { max: 200, def: [], quiet: true },
    ),
    changes: list(
      O(
        {
          id,
          proposed_on: D('Day of the proposal.'),
          reason: S('Why.', 1000),
          asked_by: S('Party id.', 60),
          src: S('Source id of the wish.', 60),
          quote: S('Exact words of the wish.', 4000),
          effect: any('What it makes outdated.'),
          effective_from: D('First day it holds.'),
          buyer_ok: any('Source id and day of the yes.'),
          refused_by: any('Source id and day of the no.'),
          supplier_received: any('Suppliers that received it.'),
          supplier_ok: any('Suppliers that accepted it.'),
          supplier_no: any('Suppliers that refuse it.'),
          split_from: S('Id of the change from which these lines were split off.', 60),
          from_rev: int('From.', { nul: true, min: 0 }),
          to_rev: int('To.', { nul: true, min: 0 }),
          lines: list(any('line'), 'Changed lines: line_id, old, new, and under ok the words, meaning and reason of the decision.', {
            max: 600,
            def: [],
            quiet: true,
          }),
          state: one([['proposed'], ['approved'], ['refused'], ['in_force']], 'State.', { def: 'proposed', quiet: true }),
        },
        'A change.',
      ),
      'Change log.',
      { max: 500, def: [], quiet: true },
    ),
    schedule: O(
      {
        start_date: D('First day of work.'),
        already_done: S('nothing, drawings, supplier_chosen, prototype_approved or mold_approved.', 40),
        risks_taken: ids('Shortcuts of plan_schedule.'),
        destination: S('Destination of plan_schedule, for example US_WEST. It is used while it agrees with the line delivery_country.', 40),
        freight_mode: S('Freight of plan_schedule while the line freight_mode is open.', 40),
        needed_by: any('A date to calculate with while the line needed_by is open.'),
        quantity: any('A quantity to calculate with while the line quantity_batch is open.'),
        prototype_rounds: any('While the line prototype_rounds is open.'),
        not_chosen: any(
          'Names of needed_by, quantity, destination, freight_mode and prototype_rounds that hold a default of the page. Nobody chose them.',
        ),
        product: any('What the product consists of, as in plan_schedule. It adds to what the parts say.'),
        pieces_per_product: any('As in plan_schedule.'),
        duration_overrides: any('Own durations, as in plan_schedule.'),
        order_style: any('As in plan_schedule.'),
        extra_steps: any('As in plan_schedule.'),
        setbacks: any('As in plan_schedule.'),
        customs_check: any('As in plan_schedule.'),
        view: any('How the page shows the plan.'),
        last_plan: O(
          {
            at: D('Day of the calculation.'),
            rev: int('Revision.', { nul: true, min: 0 }),
            start_date: D('First day of work.'),
            needed_by: D('Needed date.'),
            arrival: D('Arrival with typical times.'),
            arrival_with_reserve: D('Arrival with the reserve.'),
            feasible: any('true, false or only_without_margin.'),
          },
          'Last result of plan_schedule. Written by the tool.',
          { nul: true },
        ),
        tasks: list(
          O(
            {
              id,
              party: S('Party id.', 60),
              promised: O({ date: D('Day.'), src: S('Source.', 300) }, 'Promise of the supplier.', { nul: true }),
              actual_finish: D('Day it was finished.'),
              last_update: D('Day of the last news.'),
            },
            'A step of plan_schedule with reported dates.',
          ),
          'Reported dates.',
          { max: 200, def: [], quiet: true },
        ),
      },
      'Schedule.',
      { nul: true },
    ),
    shipments: list(SHIPMENT, 'Shipments, one entry for each: a part delivery and free replacements are entries of their own.', {
      max: 100,
      def: [],
      quiet: true,
    }),
    shipment: { ...SHIPMENT, d: 'The only shipment of an older record. It is read as SH1. New shipments stand in shipments.' },
    handovers: list(any('Handover'), 'Handover notes.', { max: 200, def: [], quiet: true }),
    events: list(
      O(
        { at: S('Day.', 40), action: S('What was done.', 200), ref: S('Id of the thing it was done to.', 300), src: S('Source id.', 60) },
        'Event.',
      ),
      'What happened, in order. Entries are only added.',
      { max: 5000, def: [], quiet: true },
    ),
    estimates: list(any('Estimate'), 'Our own cost estimates. They are never sent to a supplier.', { max: 100, def: [], quiet: true }),
    cost_inputs: O(
      {
        quantities: any('Quantities to compare, as in estimate_cost.'),
        not_chosen: any('Names of quantities, destination and freight that hold a default of the page. Nobody chose them.'),
        seller: any('online_platform or factory, as in estimate_cost.'),
        destination: any('Destination of the estimate while the line delivery_country is open, as in estimate_cost.'),
        freight: any(
          'Freight mode while the line freight_mode is open, and quoted freight, remote area and lithium battery for this mode, as in estimate_cost.',
        ),
        customs: any('Customs class and own duty rate, as in estimate_cost.'),
        chinese_vat: any('As in estimate_cost.'),
        first_order: any('As in estimate_cost.'),
        rate_overrides: any('Own rates, as in estimate_cost.'),
        bought_items: any('Labor that is not a part, for example assembly, as in estimate_cost.'),
      },
      'Further inputs of estimate_cost that are not lines of the specification. estimate_cost takes them from here and lists them. They are never sent to a supplier.',
      { nul: true },
    ),
  },
  'The project record. The three web pages, estimate_cost and plan_schedule read it, so product, quantity and destination are written once.',
);
export const PROJECT_REF = any('Path to project.json, or the record itself. An old decision map file is read too.', {
  types: ['string', 'object'],
});

/* ---------- old decision map files ---------- */
const DK = { i: 'idea', p: 'for', c: 'against', q: 'question' },
  DS = { done: 'settled', hold: 'on_hold', said: 'said', open: 'open' },
  IM = { sel: 'in_answer', old: 'changed_later', no: 'not_chosen' },
  inv = (o) => Object.fromEntries(Object.entries(o).map(([a, b]) => [b, a])),
  nul = (s) => (s === '' || s == null ? null : s);
export const isOldMap = (j) => !!j && Array.isArray(j.items) && !j.lines && !j.decisions;
export function fromOldMap(j) {
  let n = 0;
  const used = new Set(),
    key = (x, p) => {
      let i = typeof x === 'string' && x ? x : `${p}${++n}`;
      while (used.has(i)) i = `${p}${++n}`;
      used.add(i);
      return i;
    };
  const node = (x) => ({
    id: key(x.id, 'n'),
    kind: DK[x.k] || 'idea',
    text: String(x.t ?? ''),
    exact_words: nul(x.x),
    said_by: nul(x.who),
    said_on: nul(x.when),
    status: x.k === 'q' ? (x.m === 'done' ? 'answered' : 'open') : IM[x.m] || null,
    note: nul(x.n),
    children: (x.kids || []).map(node),
    ...rest(x, ['id', 'k', 't', 'x', 'who', 'when', 'm', 'n', 'kids']),
  });
  const rest = (o, known) => Object.fromEntries(Object.entries(o).filter(([k]) => !known.includes(k)));
  const old = (d) =>
    d
      .filter((x) => x.status === 'changed_later')
      .map((x) => ({ answer: x.text, exact_words: x.exact_words, said_by: x.said_by, date: x.said_on }));
  return {
    schema: 'project/1',
    schema_version: '1.0',
    project: { title_en: j.name || '', title_zh: null },
    decisions: j.items.map((x) => {
      const d = (x.kids || []).map(node);
      return {
        id: key(x.id, 'D'),
        group: nul(x.g),
        question: String(x.q ?? ''),
        answer: nul(x.a),
        status: DS[x.st] || 'open',
        recorded_in: nul(x.ref),
        decided_on: nul(x.date),
        line_ids: [],
        discussion: d,
        ...rest(x, ['id', 'g', 'q', 'a', 'st', 'ref', 'date', 'kids', 'history']),
        history: [...(x.history || []), ...old(d).filter((o) => !(x.history || []).some((y) => y?.answer === o.answer))],
      };
    }),
    ...rest(j, ['name', 'items']),
  };
}
export function toOldMap(P) {
  const other = (o, known) => Object.fromEntries(Object.entries(o).filter(([k, v]) => !known.includes(k) && v !== undefined)),
    back = (x) => ({
      ...other(x, ['id', 'kind', 'text', 'exact_words', 'said_by', 'said_on', 'status', 'note', 'children']),
      id: x.id,
      k: inv(DK)[x.kind] || 'i',
      t: x.text || '',
      x: x.exact_words || '',
      who: x.said_by || '',
      when: x.said_on || '',
      m: x.kind === 'question' ? (x.status === 'answered' ? 'done' : '') : inv(IM)[x.status] || '',
      n: x.note || '',
      kids: (x.children || []).map(back),
    });
  return {
    name: P.project?.title_en || P.project?.title_zh || '',
    items: (P.decisions || []).map((d) => ({
      ...other(d, ['id', 'group', 'question', 'answer', 'status', 'recorded_in', 'decided_on', 'discussion']),
      id: d.id,
      g: d.group || '',
      q: d.question,
      a: d.answer || '',
      st: inv(DS)[d.status] || 'open',
      ref: d.recorded_in || '',
      date: d.decided_on || '',
      kids: (d.discussion || []).map(back),
    })),
  };
}

/* ---------- reading ---------- */
const ENV = Object.keys(VALUE.fields);
// Simple forms are accepted and reported: a bare value, or the value fields written on the line itself.
function simple(j, ck, at) {
  if (!Array.isArray(j.lines)) return j;
  j = {
    ...j,
    lines: j.lines.map((x, i) => {
      if (!x || typeof x !== 'object') return x;
      let L = { ...x };
      const flat = ENV.filter((k) => k in L);
      if (L.value === undefined && flat.length) {
        L.value = {};
        for (const k of flat) {
          L.value[k] = L[k];
          delete L[k];
        }
        ck.corrections.push({ pointer: `${at}/lines/${i}`, from: flat, to: 'value' });
      } else if (L.value !== undefined && (L.value === null || typeof L.value !== 'object' || Array.isArray(L.value))) {
        const v = L.value;
        L.value = { v };
        ck.corrections.push({ pointer: `${at}/lines/${i}/value`, from: v, to: { v } });
      }
      if (L.value && typeof L.value === 'object') {
        L.value = { ...L.value };
        if (typeof L.value.src === 'string') L.value.src = [L.value.src];
        const none = L.value.v === undefined || L.value.v === null || L.value.v === '';
        if (none) L.value.v = null;
        if (!L.value.status) {
          L.value.status = none ? 'open' : 'said';
          ck.assume(`${at}/lines/${i}/value/status`, L.value.status);
        }
      } else if (L.value === undefined) L.value = { v: null, status: 'open' };
      return L;
    }),
  };
  return j;
}
const RECORD_MAX = 50e6; // own limit
export const isRecord = (j) =>
  !!j &&
  typeof j === 'object' &&
  !Array.isArray(j) &&
  (j.schema === 'project/1' ||
    j.record?.schema === 'project/1' ||
    isOldMap(j) ||
    (Array.isArray(j.lines) && Array.isArray(j.sources) && j.lines.every((x) => x && typeof x === 'object' && 'field' in x)));
export async function readProject(ref, ck, env, at = '/project') {
  if (ref === undefined || ref === null) {
    ck.err(
      'MISSING_FIELD',
      at,
      null,
      '"project" is needed: a path to project.json, or the object itself.',
      '缺 project：请给 project.json 的路径，或直接给内容。',
    );
    return null;
  }
  let j = ref;
  if (typeof ref === 'string') {
    let b;
    try {
      b = await env.readFile(ref, { max: RECORD_MAX, what: 'project record' });
    } catch (e) {
      ck.err(
        e?.code_out || 'FILE_NOT_FOUND',
        at,
        ref,
        (e?.pathNote?.en ? e.pathNote.en.replace(/[.]?$/, '.') : 'The file cannot be read.') +
          (e?.code_out
            ? ''
            : ' The pages part-cost-estimate.html, delivery-date-planner.html and decision-map.html save such a file. Without one, leave this field out and write the parts and the order into the request: --help of the function shows an example.'),
        (e?.pathNote?.zh ? e.pathNote.zh.replace(/。?$/, '。') : '读不到这个文件。') +
          (e?.code_out
            ? ''
            : '三个网页的「保存项目」会存出这样的文件。没有的话，去掉这一项，把零件和订单写进请求：这个函数的 --help 里有例子。'),
      );
      return null;
    }
    const r = readJson(new TextDecoder().decode(b));
    if (r.fault) {
      ck.err(
        'INVALID_JSON',
        at,
        ref,
        `This file is not a project record: not valid JSON at line ${r.fault.line}, column ${r.fault.column}.`,
        `这个文件不是项目记录：第 ${r.fault.line} 行第 ${r.fault.column} 列不是有效的 JSON。`,
      );
      return null;
    }
    j = r.value;
    if (!isRecord(j)) {
      ck.err(
        'NOT_A_PROJECT_RECORD',
        at,
        ref,
        'This file is not a project record. A record is one JSON object with "schema": "project/1", or an old decision map. Nothing of its content is shown.',
        '这个文件不是项目记录。项目记录是一个 JSON 对象，里面有 "schema": "project/1"，或者是旧的对话图谱文件。这里不显示它的内容。',
      );
      return null;
    }
  }
  if (!j || typeof j !== 'object' || Array.isArray(j)) {
    ck.err('WRONG_TYPE', at, j, 'The project must be one JSON object.', '项目必须是一个 JSON 对象。');
    return null;
  }
  if (depthOf(j) > 60) {
    ck.err('OUT_OF_RANGE', at, null, 'The record is nested more than 60 levels deep.', '记录套了 60 层以上。');
    return null;
  }
  if (j.record && typeof j.record === 'object' && j.record.schema === 'project/1') j = j.record;
  if (isOldMap(j)) {
    j = fromOldMap(j);
    ck.corrections.push({ pointer: at, from: 'decision map', to: 'project/1' });
  }
  const P = ck.run(PROJECT, simple(j, ck, at), at);
  if (!P || ck.errors.length) return null;
  for (const [k, l] of Object.entries(P))
    if (Array.isArray(l)) {
      const seen = new Set();
      l.forEach((x, i) => {
        if (x && typeof x === 'object' && x.id !== undefined) {
          if (seen.has(x.id))
            ck.err('DUPLICATE_ID', `${at}/${k}/${i}/id`, x.id, `The id "${x.id}" is used twice.`, `编号“${x.id}”用了两次。`);
          seen.add(x.id);
        }
      });
    }
  P.lines.forEach((x, i) => {
    if (AKA[x.field]) {
      ck.corrections.push({ pointer: `${at}/lines/${i}/field`, from: x.field, to: AKA[x.field] });
      x.field = AKA[x.field];
    } else if (!FIELDS[x.field]) {
      const w = Object.keys(FIELDS).find(
        (f) => same(f) === same(x.field) || same(FIELDS[f].name.en) === same(x.field) || same(FIELDS[f].name.zh) === same(x.field),
      );
      if (w) {
        ck.corrections.push({ pointer: `${at}/lines/${i}/field`, from: x.field, to: w });
        x.field = w;
      } else {
        const g = nearest(
          x.field,
          Object.keys(FIELDS).map((k) => [k]),
        );
        if (g)
          ck.warn(
            'OWN_FIELD_NAME',
            `Line ${x.id}: "${x.field}" is an own field name. A known one is close: ${g}.`,
            `${x.id}：“${x.field}”是自定的字段名，相近的已知名是 ${g}。`,
            `${at}/lines/${i}/field`,
          );
      }
    }
  });
  // The parts of a sum: ids of lines or numbers. Limits are numbers.
  P.lines.forEach((x, i) => {
    const f = x.fit,
      p = `${at}/lines/${i}/fit`,
      num = (v) => typeof v === 'number' && Number.isFinite(v),
      item = (v) => num(v) || typeof v === 'string';
    if (f == null) {
      delete x.fit;
      return;
    }
    if (typeof f !== 'object' || Array.isArray(f)) {
      ck.err(
        'WRONG_TYPE',
        p,
        f,
        'fit is one object, for example {"kind": "screw", "screw": "L9", "stack": ["L2"], "engagement_min": 4}.',
        'fit 是一个对象，例如 {"kind": "screw", "screw": "L9", "stack": ["L2"], "engagement_min": 4}。',
      );
      return;
    }
    if (f.stack != null && !(Array.isArray(f.stack) && f.stack.every(item)))
      ck.err('WRONG_TYPE', `${p}/stack`, f.stack, 'stack is a list of line ids or numbers.', 'stack 是一个列表，里面写行号或数字。');
    for (const k of ['screw', 'hole', 'pin', 'slot', 'sheet', 'coat'])
      if (f[k] != null && !item(f[k])) ck.err('WRONG_TYPE', `${p}/${k}`, f[k], `${k} is a line id or a number.`, `${k} 写行号或数字。`);
    for (const k of ['engagement_min', 'depth_max', 'clearance_min'])
      if (f[k] != null && !num(f[k])) ck.err('WRONG_TYPE', `${p}/${k}`, f[k], `${k} is a number.`, `${k} 是数字。`);
  });
  return P;
}

/* ---------- looking things up ---------- */
export const live = (P) => P.lines.filter((x) => x.removed_in_rev == null);
export const known = (x) => !!x && ['settled', 'said'].includes(x.value?.status) && x.value.v != null;
export const lineOf = (P, field, part = null) => {
  const a = live(P).filter((x) => x.field === field && (x.part ?? null) === part && !x.between);
  return a.find(known) || a[0] || null;
};
export const valueOf = (P, field, part = null) => {
  const x = lineOf(P, field, part);
  return known(x) ? x.value.v : null;
};
// One fact with two different answers. A part can have many holes, threads or tests, so those fields are left out. Lines before and after the finish are two facts.
const MANY = ['critical_dimension', 'hole', 'thread', 'insert', 'masked_area', 'test', 'label', 'part_number', 'screw_type'];
export function twins(P) {
  const G = new Map();
  for (const x of live(P)) {
    if (!known(x) || !fieldOf(x.field) || MANY.includes(x.field)) continue;
    const k = [x.field, x.part ?? '', x.applies ?? '', ...(x.between || []).slice().sort()].join('|');
    if (!G.has(k)) G.set(k, []);
    G.get(k).push(x);
  }
  // Of the lines that contradict another one, each meaning stands once.
  return [...G.values()]
    .map((all) => {
      const l = all.filter((x) => all.some((y) => !sameFact(x, y)));
      return { all, lines: l.filter((x, i) => l.findIndex((y) => sameFact(x, y)) === i) };
    })
    .filter((t) => t.lines.length > 1)
    .map((t) => ({ field: t.all[0].field, part: t.all[0].part ?? null, ...t }));
}
// from: the lines that a calculation took. set: does the request state this field itself, or a sentence that says what is used instead. null: nothing is calculated here.
export function twinWarnings(P, from = null, set = () => false) {
  return twins(P).map((t) => {
    const f = fieldOf(t.field),
      p = t.part == null ? null : P.parts.find((x) => x.id === t.part),
      who = p ? N(`${p.name_en || p.name_zh || p.id}: `, `${p.name_zh || p.name_en || p.id}：`) : N('', ''),
      val = (x, z) =>
        `${[z && x.value.v_zh != null ? x.value.v_zh : x.value.v].flat().join(' × ')}${x.value.unit && !['products', 'pcs', 'sets', 'units'].includes(x.value.unit) ? ' ' + x.value.unit : ''}`,
      all = (z) =>
        t.lines
          .map(
            (x) =>
              `${val(x, z)}${z ? '（' : ' ('}${x.id}${x.value.status === 'said' ? (z ? '，说过没定' : ', said, not settled') : ''}${z ? '）' : ')'}`,
          )
          .join(z ? '和 ' : ' and '),
      hit = from?.find((y) => t.all.some((x) => x.id === y.line_id)),
      used = hit && t.all.find((x) => x.id === hit.line_id),
      both = t.lines.every((x) => x.value.status === 'settled'),
      n = t.lines.length;
    const own = used && set(hit.field),
      how = !from
        ? N('', '')
        : own
          ? own.en
            ? own
            : N('The value in the request is used here.', '这次按请求里写的算。')
          : used
            ? N(`${val(used)} (${used.id}) is used here, because it stands first.`, `这里按写在前面的 ${val(used, true)}（${used.id}）算。`)
            : N('This calculation does not use it.', '这次计算没有用到它。');
    return {
      code: 'TWO_VALUES',
      pointer: `/project/lines/${P.lines.indexOf(t.lines[1])}`,
      line_ids: t.lines.map((x) => x.id),
      used: used && !own ? used.id : null,
      detail: N(
        `${who.en}${f.name.en} has ${n === 2 ? 'two' : n} different ${both ? 'settled values' : 'values'} in the record: ${all(false)}. ${how.en}${how.en ? ' ' : ''}Keep the right one.`,
        `${who.zh}“${f.name.zh}”在项目里有${n === 2 ? '两个' : ` ${n} 个`}不同的${both ? '已定的' : ''}值：${all(true)}。${how.zh}请定下来，只留对的那个。`,
      ),
    };
  });
}
export const snapshot = (lines) =>
  Object.fromEntries(
    lines.map((x) => [
      x.id,
      {
        field: x.field,
        part: x.part ?? null,
        ...(x.between ? { between: x.between } : {}),
        v: x.value.v ?? null,
        unit: x.value.unit ?? null,
        low: x.value.low ?? null,
        high: x.value.high ?? null,
        ...(x.applies ? { applies: x.applies } : {}),
      },
    ]),
  );
/* The record is changed only through a list of steps in the form of RFC 6902: add and replace. */
export function applySteps(P, steps) {
  const R = structuredClone(P);
  for (const s of steps) {
    const k = s.path
        .split('/')
        .slice(1)
        .map((x) => x.replace(/~1/g, '/').replace(/~0/g, '~')),
      last = k.pop();
    let o = R;
    for (const [i, x] of k.entries()) {
      if (o[x] === undefined || o[x] === null) o[x] = (k[i + 1] ?? last) === '-' ? [] : {};
      o = o[x];
    }
    if (Array.isArray(o)) {
      if (last === '-') o.push(structuredClone(s.value));
      else if (s.op === 'replace') o[+last] = structuredClone(s.value);
      else o.splice(+last, 0, structuredClone(s.value));
    } else if (last === '-') throw new Error('not a list: ' + s.path);
    else o[last] = structuredClone(s.value);
  }
  return R;
}
export const revOf = (P) => P.project?.current_rev || 0;
export const linesDigest = (snap) => digest(snap);
/* ---------- the accepted prototype ---------- */
// Only changes of these kinds of fact end an acceptance. Color, quantity, freight, dates and terms do not.
export const ENDS_ACCEPTANCE = ['geo', 'mat', 'elec', 'coat', 'unknown'];
export const changedSince = (P, rev, to = revOf(P)) => {
  if (rev == null || rev === to) return [];
  const f = (v) => P.project.releases.find((r) => r.rev === v)?.lines,
    a = f(rev),
    b = f(to);
  if (!a || !b) return null;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => linesDigest(a[k] || {}) !== linesDigest(b[k] || {}));
};
// A new color within the same finish keeps an acceptance. Another process or another coat thickness does not.
const FINISH = [
  ['hard_anodize', /hard ?coat|hard anodi|type ?iii|硬质?(?:阳极)?氧化/i],
  ['anodize', /anodi[sz]|阳极|氧化/i],
  ['powder', /powder|喷粉|喷塑/i],
  ['paint', /\bpaint|lacquer|喷漆|烤漆|清漆/i],
  ['zinc', /zinc|galvani[sz]|镀锌/i],
  ['chrome', /chrom|镀铬/i],
  ['nickel', /nickel|镀镍/i],
  ['gold', /gold[- ]?plat|镀金/i],
  ['ecoat', /e-?coat|cathodic|电泳/i],
  ['black_oxide', /black(?:en|ing| oxide)|发黑|发蓝/i],
  ['passivate', /passivat|钝化/i],
  ['brush', /brush|拉丝/i],
  ['polish', /polish|抛光|镜面/i],
  ['blast', /blast|喷砂/i],
  ['oil', /\boil|\bwax|木蜡油|上油|打蜡/i],
  ['none', /none|raw|as.machined|no (?:coat|finish|paint)|不处理|无涂/i],
];
const finishKind = (v) => {
  const s = v == null ? '' : String(v),
    k = FINISH.filter((f) => f[1].test(s))
      .map((f) => f[0])
      .filter((x, _, l) => !(x === 'anodize' && l.includes('hard_anodize'))),
    um = (s.match(/\d+(?:\.\d+)?(?=\s*(?:-\s*\d+\s*)?(?:um|μm|µm|micron|微米))/gi) || []).join();
  return (
    (k.length
      ? k.join('+')
      : s
          .toLowerCase()
          .replace(
            /\bral\s*\d{4}\b|\b(?:black|white|red|blue|green|yellow|gr[ae]y|silver|brown|orange|clear|natural|matt?e?|satin|gloss(?:y)?)\b|[黑白红蓝绿黄灰银棕橙]色?|哑光|半光|高光/gi,
            '',
          )
          .replace(/[^a-z\u4e00-\u9fff]+/g, ' ')
          .trim()) +
    '|' +
    um
  );
};
export const finishDiffers = (a, b) => finishKind(a) !== finishKind(b);
// a and b: the line before and after, as { v }. Without them only the kind of fact counts.
export const endsAcceptance = (field, a, b) =>
  ENDS_ACCEPTANCE.includes(areaOf(field)) || (field === 'finish' && !!a && !!b && finishDiffers(a.v, b.v));
export function acceptance(P, kind = 'prototype') {
  const last = P.inspections.filter((x) => x.kind === kind).at(-1),
    i = P.inspections.filter((x) => x.kind === kind && x.decision?.value).at(-1),
    o = { inspection: i || null, last: last || null, value: null, fault: null, changed: [] };
  if (!i) return o;
  const f = decisionFault(P, i.decision.src, {
    after: i.decision.carried_from ? null : inspectionDay(P, i),
    what: `inspection ${i.decision.carried_from || i.id}`,
    yes: i.decision.value !== 'reject',
    words: i.decision.words || null,
    ids: [i.decision.carried_from || i.id, ...P.lines.map((x) => x.id), ...P.changes.map((x) => x.id), ...P.replies.map((x) => x.id)],
  });
  if (f) return { ...o, fault: f };
  const c = changedSince(P, i.rev),
    at = (id) => P.lines.find((x) => x.id === id),
    snap = (v) => P.project.releases.find((r) => r.rev === v)?.lines || {};
  o.value = i.decision.value;
  o.changed = c === null ? null : c.filter((id) => endsAcceptance(at(id)?.field, snap(i.rev)[id], snap(revOf(P))[id]));
  const now = {};
  for (const x of P.inspections.slice(P.inspections.indexOf(i) + 1))
    if (x.kind === kind) for (const r of x.results || []) if (r?.line_id) now[`${r.line_id}|${r.serial ?? ''}`] = { ...r, id: x.id };
  const later = Object.values(now)
    .filter((r) => r.result === 'FAIL' && !(i.decision.deviations || []).includes(r.line_id))
    .at(-1);
  o.failed_in = later?.id ?? null;
  return { ...o, stands: o.value !== 'reject' && Array.isArray(o.changed) && !o.changed.length && !later };
}

/* ---------- what estimate_cost and plan_schedule take from the record ---------- */
const METAL = ['sheet', 'mill', 'turn'],
  COATS = [
    [/none|raw|as.machined|不处理|^无/i, 'none'],
    [/powder|喷粉|喷塑/i, 'powder_coat'],
    [/zinc|镀锌/i, 'zinc_plate'],
    [/brush|拉丝/i, 'brush'],
    [/passivat|钝化/i, 'passivate'],
    [/blast|喷砂/i, 'bead_blast'],
  ];
export function finishWord(v, color) {
  if (v == null) return null;
  const s = String(v);
  if (/anodi[sz]|阳极|氧化/i.test(s)) {
    const c = `${s} ${color ?? ''}`;
    return /clear|natural|本色|silver|银/i.test(c)
      ? 'anodize_clear'
      : /black|red|blue|gold|gr[ae]y|color|colour|黑|红|蓝|金|灰|彩/i.test(c)
        ? 'anodize_color'
        : s;
  }
  return COATS.find((x) => x[0].test(s))?.[1] || s;
}
const AS_ITEM = ['unit_price_usd', 'one_time_usd', 'weight_kg', 'minutes_per_product', 'customs_material']; // what a part without a process can already state. Its size waits for the process.
const pid = (p) => p.id,
  said = (from, x, f) => {
    if (x) from.push({ field: f, line_id: x.id, status: x.value.status });
  };
// "bead blast, then clear anodize": the mechanical finish comes first, the coating is the main one.
export const firstFinish = (v, main) =>
  ['anodize_clear', 'anodize_color', 'powder_coat', 'zinc_plate', 'passivate'].includes(main)
    ? /blast|喷砂/i.test(String(v))
      ? 'bead_blast'
      : /brush|拉丝/i.test(String(v))
        ? 'brush'
        : null
    : null;
// Why a part to be made has no price, when its process is the reason.
export const NO_WAY = {
  process: ['process not stated', '缺工艺'],
  process_not_priced: ['no price stored for its process', '这种工艺没有存价格'],
};
export function costFromProject(P, input = {}) {
  const { project, ...own } = input,
    from = [],
    faults = [],
    defaults = [],
    out = {};
  void project;
  const guess = (l, k, field, pointer, value, mine) => {
      if (Array.isArray(l) && l.includes(k) && mine == null) defaults.push({ field, pointer, value });
    },
    many = (l) => (l.length > 1 ? l.join(', ') : l[0]);
  // Sizes are priced in mm. A unit that is no known length is named, and the number counts as mm.
  const mm = (x, v) => {
    if (v == null) return v;
    const n = toMM(v, x.value.unit);
    if (n !== null) return n;
    if (!faults.some((f) => f.line === x.id))
      faults.push({
        line: x.id,
        code: 'UNIT_NOT_KNOWN',
        pointer: `/project/lines/${P.lines.indexOf(x)}/value/unit`,
        detail: N(
          `The unit "${x.value.unit}" of line ${x.id} is not known. The number is counted as mm. Write mm, um, cm or in.`,
          `${x.id} 这一行的单位“${x.value.unit}”不认识，数字先按 mm 算。请写 mm、um、cm 或 in。`,
        ),
      });
    return v;
  };
  const q = lineOf(P, 'quantity_batch'),
    c = lineOf(P, 'delivery_country'),
    m = lineOf(P, 'freight_mode');
  out.name = P.project?.title_en || P.project?.title_zh || undefined;
  if (known(q) && countOf(q.value.v) != null) {
    out.quantities = [countOf(q.value.v)];
    said(from, q, 'quantities');
  } else if (known(q) && own.quantities == null)
    faults.push({
      line: q.id,
      code: 'QUANTITY_NOT_CLEAR',
      pointer: `/project/lines/${P.lines.indexOf(q)}/value/v`,
      detail: N(
        `The quantity in the record reads "${q.value.v}" (${q.id}). Which quantity is meant? Write one number there, or give the quantities in the request, for example "quantities": [5, 10].${P.cost_inputs?.quantities?.length || P.schedule?.quantity ? ' Until then the quantities from another part of the record are used.' : ''}`,
        `项目里的批量数量写的是“${q.value.v}”（${q.id}），是哪一个数？请在那一行只写一个数，或在请求里写，例如 "quantities": [5, 10]。${P.cost_inputs?.quantities?.length || P.schedule?.quantity ? '这次先按记录里别处写的数量算。' : ''}`,
      ),
    });
  if (known(c)) {
    out.destination = { country: countryCode(c.value.v) || String(c.value.v) };
    said(from, c, 'destination.country');
  }
  if (known(m)) {
    out.freight = { mode: String(m.value.v) };
    said(from, m, 'freight.mode');
  }
  const CI = P.cost_inputs || {},
    own1 = (k) => {
      if (CI[k] != null) {
        out[k] = CI[k];
        from.push({ field: k, line_id: null, status: 'cost_inputs' });
      }
    };
  if (Array.isArray(CI.quantities) && CI.quantities.length) {
    if (!out.quantities) {
      out.quantities = CI.quantities;
      guess(CI.not_chosen, 'quantities', 'quantities', '/quantities', many(CI.quantities), own.quantities);
      from.push({ field: 'quantities', line_id: null, status: 'cost_inputs' });
    } else if (CI.quantities.includes(out.quantities[0])) out.quantities = [...new Set([...out.quantities, ...CI.quantities])];
  }
  if (!out.destination && CI.destination != null) {
    own1('destination');
    guess(CI.not_chosen, 'destination', 'destination', '/destination/country', CI.destination.country ?? CI.destination, own.destination);
  }
  for (const k of ['seller', 'customs', 'chinese_vat', 'first_order', 'rate_overrides']) own1(k);
  if (CI.freight && (!out.freight || out.freight.mode === CI.freight.mode)) {
    if (!out.freight)
      guess(
        CI.not_chosen,
        'freight',
        'freight',
        '/freight/mode',
        CI.freight.mode,
        own.freight?.mode ?? (typeof own.freight === 'string' ? own.freight : null),
      );
    out.freight = { ...CI.freight, ...out.freight };
    if (!known(m) || Object.keys(CI.freight).length > 1) from.push({ field: 'freight', line_id: null, status: 'cost_inputs' });
  }
  // What the schedule assumes stands in while neither a line nor cost_inputs has it, and the other way round in planFromProject.
  const SC = P.schedule || {},
    lend = (k, v, name, at, value, mine) => {
      if (out[k] == null && v != null) {
        out[k] = v;
        from.push({ field: k, line_id: null, status: 'schedule' });
        guess(SC.not_chosen, name, k, at, value, mine);
      }
    };
  lend('quantities', SC.quantity ? [SC.quantity] : null, 'quantity', '/quantities', SC.quantity, own.quantities);
  lend(
    'destination',
    countryCode(SC.destination) ? { country: countryCode(SC.destination) } : null,
    'destination',
    '/destination/country',
    countryCode(SC.destination),
    own.destination,
  );
  lend(
    'freight',
    SC.freight_mode && SC.freight_mode !== 'rail' ? { mode: SC.freight_mode } : null,
    'freight_mode',
    '/freight/mode',
    SC.freight_mode,
    own.freight?.mode ?? (typeof own.freight === 'string' ? own.freight : null),
  );
  out.parts = [];
  out.bought_items = [];
  const other = [],
    unmade = [];
  for (const p of P.parts) {
    const name = p.name_en || p.name_zh || p.id,
      L = (f) => lineOf(P, f, pid(p)),
      use = (f, to, x, v) => {
        if (x && v !== undefined && v !== null) {
          r[to] = v;
          said(from, x, `parts.${p.id}.${to}`);
        }
      },
      r = { id: p.id, name, quantity_per_product: p.per_set };
    if (p.kind === 'make' && PROCESSES[p.process]?.[2]) {
      r.process = PROCESSES[p.process][2];
      const g =
        p.cost?.file === null
          ? null
          : p.files.map((i) => P.files.find((f) => f.id === i)).find((f) => f && /\.(step|stp|dxf)$/i.test(f.name));
      if (g) r.file = g.name;
      const mt = L('material'),
        tp = L('temper'),
        fn = L('finish'),
        cl = L('color'),
        th = L('thickness'),
        sz = L('overall_size');
      if (known(mt))
        use(
          'material',
          'material',
          mt,
          String(mt.value.v) + (known(tp) && !String(mt.value.v).includes(String(tp.value.v)) ? '-' + tp.value.v : ''),
        );
      if (known(fn)) {
        const w = finishWord(fn.value.v, known(cl) ? cl.value.v : null);
        use('finish', 'finish', fn, w);
        use('finish', 'pre_finish', fn, firstFinish(fn.value.v, w));
      }
      if (known(th) && ['sheet', 'laser_flat'].includes(p.process) && typeof th.value.v === 'number' && (!g || /\.dxf$/i.test(g.name)))
        use('thickness', 'thickness_mm', th, mm(th, th.value.v));
      if (known(sz) && Array.isArray(sz.value.v) && !g && ['mill', 'print', 'cast', 'mold'].includes(p.process)) {
        [r.length_mm, r.width_mm, r.height_mm] = sz.value.v.map((v) => mm(sz, v));
        said(from, sz, `parts.${p.id}.size`);
      }
      if (p.cost && typeof p.cost === 'object') Object.assign(r, p.cost);
      out.parts.push(r);
    } else if (p.kind !== 'buyer_supplied') {
      if (p.kind === 'make' && !['pcba', 'cable', 'packaging'].includes(p.process))
        unmade.push({
          id: p.id,
          en: name,
          zh: p.name_zh || name,
          missing: p.process && p.process !== 'other' ? 'process_not_priced' : 'process',
          process: p.process || null,
        });
      const k =
          { pcba: 'circuit_board', cable: 'cable', packaging: 'packaging' }[p.process] ||
          (p.process === 'other' || !p.process ? 'other' : 'bought'),
        open = unmade.at(-1)?.id === p.id,
        c = p.cost && typeof p.cost === 'object' ? p.cost : {};
      out.bought_items.push({
        id: p.id,
        name,
        kind: k,
        quantity_per_product: p.per_set,
        unit_price_usd: null,
        ...(open ? Object.fromEntries(Object.entries(c).filter(([f]) => AS_ITEM.includes(f))) : c),
      });
    } else other.push(p.id);
  }
  if (Array.isArray(CI.bought_items) && CI.bought_items.length) {
    out.bought_items.push(...CI.bought_items);
    from.push({ field: 'bought_items', line_id: null, status: 'cost_inputs' });
  }
  const merge = (a, b) => {
    const o = [...a];
    for (const x of b || []) {
      const i = x?.id ? o.findIndex((y) => y.id === x.id) : -1;
      if (i >= 0) o[i] = { ...o[i], ...x };
      else o.push(x);
    }
    return o;
  };
  const R = { ...out, ...own, parts: merge(out.parts, own.parts), bought_items: merge(out.bought_items, own.bought_items) };
  if (own.freight && typeof own.freight === 'object' && out.freight) R.freight = { ...out.freight, ...own.freight };
  if (!R.name) delete R.name;
  if (!R.parts.length) delete R.parts;
  if (!R.bought_items.length) delete R.bought_items;
  return { request: R, from, unmade, defaults, faults: faults.map(({ line, ...x }) => x) };
}
// The country that the schedule can go by. A longer name of the United States is asked about, like a city there.
const landCode = (v) => (/^united states of america$/i.test(String(v).trim()) ? null : countryCode(v));
export function planFromProject(P, input = {}) {
  const { project, ...own } = input,
    from = [],
    faults = [],
    defaults = [],
    o = {};
  let coast = false;
  void project;
  const guess = (l, k, name = k) => {
    if (Array.isArray(l) && l.includes(name) && own[k] == null) defaults.push({ field: k, pointer: '/' + k, value: o[k] });
  };
  const take = (f, to, fn = (v) => v) => {
      const x = lineOf(P, f);
      if (known(x)) {
        o[to] = fn(x.value.v);
        said(from, x, to);
      }
    },
    S0 = P.schedule || {};
  const day = (v) => (/^\d{4}-\d\d-\d\d$/.test(String(v)) ? v : readDate(v) || v);
  o.name = P.project?.title_en || P.project?.title_zh || undefined;
  if (S0.start_date) o.start_date = S0.start_date;
  else take('start_date', 'start_date', day);
  take('needed_by', 'needed_by', day);
  take('quantity_batch', 'quantity');
  take('prototype_rounds', 'prototype_rounds');
  take('freight_mode', 'freight_mode', String);
  take('delivery_country', 'destination', (v) =>
    isPort(v) ? String(v).trim() : landCode(v) === 'US' ? 'US_EAST' : landCode(v) || String(v),
  );
  if (S0.already_done) o.already_done = S0.already_done;
  if (S0.risks_taken?.length) o.risks_taken = S0.risks_taken;
  const made = P.parts.filter((p) => p.kind === 'make'),
    has = (...k) => P.parts.some((p) => k.includes(p.process)),
    metal = made.filter((p) => METAL.includes(p.process)),
    fin = metal
      .map((p) => lineOf(P, 'finish', p.id))
      .filter(known)
      .map((x) => [x, finishWord(x.value.v)])
      .filter((x) => x[1] !== 'none'),
    pr = {},
    scope = String(valueOf(P, 'scope') ?? '');
  if (metal.some((p) => p.process === 'sheet')) pr.sheet_metal = true;
  if (metal.some((p) => p.process !== 'sheet')) pr.cnc_parts = true;
  if (made.some((p) => p.process === 'print')) pr.printed_3d = true;
  if (made.some((p) => p.process === 'mold')) pr.molded_parts = true;
  if (made.some((p) => p.process === 'cast')) pr.vacuum_cast_parts = true;
  if (has('pcba')) pr.circuit_board = true;
  if (has('cable')) pr.cables = true;
  if (has('packaging')) pr.packaging = true;
  if (fin.length) {
    pr.surface_finish = true;
    fin.forEach((x) => said(from, x[0], 'product.surface_finish'));
    const t = { powder_coat: 'powder_coat', anodize_clear: 'anodize', anodize_color: 'anodize', bead_blast: 'bead_blast' }[fin[0][1]];
    if (t) pr.finish_type = t;
  }
  if (scope) {
    pr.assembly = /assembl|组装|装好|tested/i.test(scope) && !/parts.only|只.*零件/i.test(scope);
    said(from, lineOf(P, 'scope'), 'product.assembly');
  }
  if (metal.length) o.pieces_per_product = Math.max(...metal.map((p) => p.per_set));
  for (const k of ['pieces_per_product', 'duration_overrides', 'order_style', 'extra_steps', 'setbacks', 'customs_check'])
    if (S0[k] != null) {
      o[k] = S0[k];
      if (own[k] == null) from.push({ field: k, line_id: null, status: 'schedule' });
    }
  if (S0.product && typeof S0.product === 'object') from.push({ field: 'product', line_id: null, status: 'schedule' });
  const c = lineOf(P, 'delivery_country'),
    T = known(c) ? c.value.v : null,
    land = T == null ? null : landCode(T);
  let coastOpen = ['US', 'CA'].includes(land) && !isPort(T),
    beaten = null;
  // A country that plan_schedule can use by itself counts. Otherwise the saved port does, and whatever speaks against it is named.
  if (S0.destination) {
    const S = S0.destination,
      unchosen = Array.isArray(S0.not_chosen) && S0.not_chosen.includes('destination'),
      kind = T == null ? null : against(T, S),
      fits = !land || (S === 'EU_NORTH' ? land === 'FR' || land === 'BE' : land === S.slice(0, 2)),
      own0 = portOf(o.destination);
    if ((fits || !own0) && !(unchosen && kind)) {
      o.destination = S;
      coast = true;
      coastOpen = false;
      guess(S0.not_chosen, 'destination');
    } else if (own0 !== S && !unchosen) beaten = S;
    if (own.destination == null && (beaten || (coast && kind))) {
      const say = AGAINST[beaten ? '' : kind];
      faults.push({
        code: 'TWO_VALUES',
        pointer: `/project/lines/${P.lines.indexOf(c)}`,
        detail: N(
          `The project says that the goods go to ${T} (${c.id}).${say ? ' ' + say.en : ''} The schedule part of the record says ${S}. ${beaten ? `The dates are for ${own0}, because the country of the project counts.` : 'The dates are for that.'} Check it.`,
          `项目里写的送货国家是 ${T}（${c.id}）${say ? '，' + say.zh : '。'}排期那一段写的是 ${S}，${beaten ? `日期按项目里的国家算，用 ${own0}` : '日期按它算'}。请核对。`,
        ),
      });
    }
  }
  for (const k of ['freight_mode', 'needed_by', 'quantity', 'prototype_rounds'])
    if (o[k] == null && S0[k] != null) {
      o[k] = S0[k];
      guess(S0.not_chosen, k);
      if (own[k] == null) from.push({ field: k, line_id: null, status: 'schedule' });
    }
  const C0 = P.cost_inputs || {},
    lend = (k, v, name) => {
      if (o[k] == null && v != null) {
        o[k] = v;
        guess(C0.not_chosen, k, name);
        if (own[k] == null) from.push({ field: k, line_id: null, status: 'cost_inputs' });
      }
    };
  lend('quantity', C0.quantities?.[0], 'quantities');
  lend('freight_mode', C0.freight?.mode === 'ex_works' ? null : C0.freight?.mode, 'freight');
  const dc = countryCode(C0.destination?.country);
  lend('destination', !dc || dc === 'XX' ? null : dc === 'US' ? 'US_EAST' : dc, 'destination');
  o.product = { ...pr, ...(S0.product || {}), ...(own.product || {}) };
  const act = {},
    pro = {};
  for (const t of S0.tasks || []) {
    if (t.actual_finish) act[t.id] = t.actual_finish;
    if (t.promised?.date) pro[t.id] = t.promised.src ? { date: t.promised.date, source: t.promised.src } : t.promised.date;
  }
  if (Object.keys(act).length) o.actual_dates = act;
  if (Object.keys(pro).length) o.promised_dates = pro;
  const cl = P.parties
    .filter((p) => p.role === 'supplier')
    .flatMap((p) => p.closures || [])
    .map((c) => ({ from: c.from, to: c.to }));
  if (cl.length) o.factory_closing = cl.slice(0, 6);
  const acc = acceptance(P);
  if (acc.last) o.prototype_decision = acc.stands ? 'accepted' : 'pending';
  const R = { ...o, ...own, product: o.product },
    notes = [];
  if (!R.name) delete R.name;
  if (own.destination == null && !coast && o.destination === 'US_EAST' && !isPort(T) && !defaults.some((x) => x.field === 'destination'))
    notes.push({
      pointer: '/destination',
      value: 'US_EAST',
      why: N(
        'The record names the United States without a coast. The East Coast takes longer by sea.',
        '记录只写了美国，没写哪一岸。按东岸算，海运更久。',
      ),
    });
  return { request: R, from, notes, defaults, faults, coastOpen: coastOpen && own.destination == null, beaten };
}
