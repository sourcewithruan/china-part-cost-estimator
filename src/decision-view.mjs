// The questions behind a project: what is settled, what is not, and answers that do not hold what the chosen idea says. The page decision-map.html and the build use it.
import { ok, fit, tidyNumbers, LIMITS } from './result.mjs';
import { N } from './text.mjs';
import { numbersIn, readDate } from './words.mjs';
import { twinWarnings } from './project.mjs';

// Points against the answer with a date after the day of the decision. A point against an idea that was not chosen, or against another objection, is no objection to the answer.
// unread: the points whose day, or the day of the decision itself, is written in a way that cannot be read. Nobody can tell from here whether they came later.
function laterObjections(d) {
  const day = readDate(d.decided_on),
    later = [],
    unread = [];
  if (d.status !== 'settled' || !String(d.decided_on ?? '').trim()) return { later, unread };
  const go = (l, up) => {
    for (const x of l || []) {
      if (x.kind === 'idea' && ['not_chosen', 'changed_later'].includes(x.status)) continue;
      if (x.kind === 'against' && up !== 'against' && String(x.said_on ?? '').trim()) {
        const on = readDate(x.said_on),
          l = !on || !day ? unread : on > day ? later : null;
        l?.push([x.text || x.exact_words, [x.said_by, x.said_on].filter(Boolean).join(', ')].filter(Boolean).join(' / '));
      }
      go(x.children, x.kind);
    }
  };
  go(d.discussion, null);
  return { later, unread };
}
export function decisionView(P) {
  const all = P.decisions || [],
    walk = (l, f) => {
      for (const x of l || []) {
        f(x);
        walk(x.children, f);
      }
    },
    open = (d) => {
      const o = [];
      walk(d.discussion, (x) => {
        if (x.kind === 'question' && x.status !== 'answered' && x.text) o.push(x.text);
      });
      return o;
    },
    C = [];
  for (const d of all)
    walk(d.discussion, (x) => {
      if (x.kind !== 'idea' || x.status !== 'in_answer') return;
      const have = numbersIn(d.answer || ''),
        miss = numbersIn(x.text).filter((n) => !have.includes(n));
      if (miss.length)
        C.push({
          id: d.id,
          idea: x.id,
          missing_numbers: miss,
          detail: N(
            `The idea "${x.text}" is part of the answer, and the answer "${d.answer || ''}" does not state ${miss.join(', ')}. Check it.`,
            `“${x.text}”用进了答案，但答案“${d.answer || ''}”里没有 ${miss.join('、')}。请核对。`,
          ),
        });
    });
  for (const d of all)
    if (d.status === 'settled')
      for (const k of d.line_ids || []) {
        const x = (P.lines || []).find((y) => y.id === k);
        if (x && ['open', 'on_hold'].includes(x.value.status))
          C.push({
            id: d.id,
            line_id: k,
            detail: N(
              `The question is settled and line ${k} is ${x.value.status === 'open' ? 'open' : 'on hold'}.`,
              `问题已定，但 ${k} 这一行还是${x.value.status === 'open' ? '未定' : '先放着'}。`,
            ),
          });
      }
  return {
    settled: all
      .filter((d) => d.status === 'settled')
      .map((d) => {
        const { later, unread } = laterObjections(d);
        return {
          id: d.id,
          question: d.question,
          answer: d.answer || null,
          recorded_in: d.recorded_in ?? null,
          decided_on: d.decided_on ?? null,
          ...(open(d).length ? { open_questions: open(d) } : {}),
          ...(later.length ? { objections_after_decision: later } : {}),
          ...(unread.length ? { objections_with_unread_date: unread } : {}),
        };
      }),
    not_settled: all
      .filter((d) => d.status !== 'settled')
      .map((d) => ({ id: d.id, question: d.question, status: d.status, answer_so_far: d.answer ?? null, open_questions: open(d) })),
    conflicts: C,
  };
}
// What a reader must know beside each question: { id: [N, …] }. The page and the text for an AI show the same sentences.
export function remarks(D) {
  const o = {},
    put = (id, t) => {
      (o[id] ||= []).push(t);
    };
  for (const x of D.settled) if (!x.answer) put(x.id, N('Settled, but the answer is empty.', '标了已定，但答案还是空的。'));
  for (const c of D.conflicts) put(c.id, c.detail);
  for (const x of D.settled)
    for (const t of x.objections_after_decision || []) put(x.id, N(`Somebody objected after the decision: ${t}`, `定了以后有人反对：${t}`));
  for (const x of D.settled)
    for (const t of x.objections_with_unread_date || [])
      put(
        x.id,
        N(
          `A date cannot be read, so it is not clear whether this objection came after the decision${x.decided_on ? ` (${x.decided_on})` : ''}. Please check: ${t}`,
          `日期读不出，不知道这条反对是不是定了以后${x.decided_on ? `（${x.decided_on}）` : ''}才说的，请核对：${t}`,
        ),
      );
  return o;
}

// What to do next. Only a map where nothing is left says that everything is settled.
function nextStep(D, twins) {
  const cut = (s) => (s.length > 90 ? s.slice(0, 88) + '…' : s),
    few = (l, f, sep) => l.slice(0, 3).map(f).join(sep),
    more = (l, en, zh) => (l.length > 3 ? N(` and ${l.length - 3} more`, `，还有 ${l.length - 3} ${zh}`) : N('', '')),
    E = [],
    Z = [];
  const say = (l, en, zh, unit) => {
    if (!l.length) return;
    const m = more(l, '', unit);
    E.push(en(few(l, (x) => `"${cut(x.question)}"`, ', ') + m.en, l.length));
    Z.push(zh(few(l, (x) => `「${cut(x.question)}」`, '、') + m.zh, l.length));
  };
  const all = [...D.settled, ...D.not_settled],
    of = (c) => all.find((x) => x.id === c.id)?.question || c.id,
    odd = D.conflicts;
  if (!all.length) {
    E.push('This map has no questions yet. Write down what the project has to settle.');
    Z.push('图谱上还没有问题。请先写下这个项目要定的问题。');
  }
  say(
    D.settled.filter((x) => !x.answer),
    (s) => `Settled without an answer: ${s}. Ask for the answer or open the question again.`,
    (s) => `标了已定但没有答案：${s}。请问到答案，或把问题改回未定。`,
    '个',
  );
  if (odd.length) {
    const m = more(odd, '', '处');
    E.push(
      `Answers that do not match: ${few(odd, (c) => (c.line_id ? `"${cut(of(c))}" is settled and line ${c.line_id} is not` : `the answer to "${cut(of(c))}" does not state ${c.missing_numbers.join(', ')}, which a chosen idea names`), '; ')}${m.en}. Check them.`,
    );
    Z.push(
      `对不上：${few(odd, (c) => (c.line_id ? `「${cut(of(c))}」已定，但 ${c.line_id} 这一行没定` : `「${cut(of(c))}」的答案里没有 ${c.missing_numbers.join('、')}，用进答案的想法里有`), '；')}${m.zh}。请核对。`,
    );
  }
  say(
    D.settled.filter((x) => x.objections_after_decision),
    (s) => `Somebody objected after the decision: ${s}. Ask if the answer stands.`,
    (s) => `定了以后有人反对：${s}。请问清楚答案还算不算。`,
    '个',
  );
  say(
    D.settled.filter((x) => x.objections_with_unread_date),
    (s) => `The date of an objection or of the decision cannot be read: ${s}. Check whether the objection came after the decision.`,
    (s) => `有反对意见，但日期读不出：${s}。请核对是不是定了以后才说的。`,
    '个',
  );
  if (twins.length) {
    E.push('The project record states two values for one fact. See warnings.');
    Z.push('项目记录里同一项写了两个数，见 warnings。');
  }
  const under = D.settled.flatMap((x) => (x.open_questions || []).map((q) => ({ question: q })));
  say(
    under,
    (s, n) => `Still open under a settled question: ${s}.`,
    (s) => `已定的问题下面还有没答的：${s}。`,
    '个',
  );
  if (D.not_settled.length || under.length) {
    E.push('Ask the people named on the map about the questions that are not settled. Do not answer them yourself.');
    Z.push('没定的问题，去问图谱上写的人。不要替他们回答。');
  }
  return E.length ? N(E.join(' '), Z.join('')) : N('Every question on this map is settled.', '这张图谱上的问题都定了。');
}
// The result that the page gives to a program and to "Copy for AI". It is made from what stands on the page. Nothing is judged.
export function mapResult(P, today) {
  const l = P.decisions || [],
    n = (s) => l.filter((d) => d.status === s).length,
    D = decisionView(P),
    odd = [...new Set(D.conflicts.map((c) => c.id))],
    twins = twinWarnings(P);
  return ok('decision-map/1', today, {
    answer: { questions: l.length, settled: n('settled'), said: n('said'), on_hold: n('on_hold'), open: n('open') },
    decisions: D,
    warnings: [
      ...twins,
      ...(odd.length
        ? [
            {
              code: 'DECISION_CONFLICT',
              pointer: '/project/decisions',
              detail: N(
                `Answers to compare with their ideas or lines: ${odd.join(', ')}.`,
                `答案和想法或规格行对不上，请核对：${odd.join('、')}。`,
              ),
            },
          ]
        : []),
    ],
    next_step: nextStep(D, twins),
  });
}
export const mapView = (R, detail) =>
  tidyNumbers(
    fit(R, LIMITS[detail] || LIMITS.concise, [
      ['decisions.settled', 0],
      ['decisions.not_settled', 3],
      ['decisions.conflicts', 2],
      ['warnings', 0],
    ]),
  );
