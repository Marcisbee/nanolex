import { strict as assert } from "node:assert";
import {
  and,
  compile,
  consume,
  consumeAny,
  type Context,
  createParser,
  createToken,
  dispatch,
  EOF,
  fold,
  type Grammar,
  INFINITE_LOOP,
  map,
  not,
  oneOrMany,
  oneOrManySep,
  or,
  peek,
  rule,
  skipIn,
  UNEXPECTED,
  zeroOrMany,
  zeroOrOne,
} from "../src/nanolex.ts";

const A = createToken("a"), B = createToken("b"), C = createToken("c");
const context = (tokens: string[]): Context => ({
  input: tokens.join(""),
  tokens,
  pos: 0,
  skipRule: null,
});

Deno.test("compiled combinators preserve values, errors, progress and rollback", () => {
  const movingFailure: Grammar<never> = (ctx) => [++ctx.pos, C];
  const opaqueRules: Grammar<unknown>[] = [];
  opaqueRules.push(function (this: unknown, ctx) {
    ctx.pos++;
    return [this === opaqueRules, null];
  });
  const cases: {
    name: string;
    grammar: Grammar<unknown>;
    tokens: string[];
    result: unknown;
    pos: number;
  }[] = [
    {
      name: "sequence",
      grammar: and([consume(A), consume(B)], (xs) => xs.join("")),
      tokens: ["a", "b"],
      result: ["ab", null],
      pos: 2,
    },
    {
      name: "empty sequence",
      grammar: and([]),
      tokens: [],
      result: [[], null],
      pos: 0,
    },
    {
      name: "sequence rollback",
      grammar: and([consume(A), movingFailure]),
      tokens: ["a", "b"],
      result: [2, C],
      pos: 0,
    },
    {
      name: "alternative rollback",
      grammar: or([
        and([consume(A), consume(C)]),
        and([consume(A), consume(B)]),
      ]),
      tokens: ["a", "b"],
      result: [["a", "b"], null],
      pos: 2,
    },
    {
      name: "last alternative error",
      grammar: or([consume(A), movingFailure]),
      tokens: ["b"],
      result: [1, C],
      pos: 0,
    },
    {
      name: "empty alternatives",
      grammar: or([]),
      tokens: [],
      result: [0, EOF],
      pos: 0,
    },
    {
      name: "optional absent",
      grammar: zeroOrOne(movingFailure),
      tokens: ["b"],
      result: [undefined, null],
      pos: 0,
    },
    {
      name: "optional transform",
      grammar: zeroOrOne(consume(A), () => 7),
      tokens: ["a"],
      result: [7, null],
      pos: 1,
    },
    {
      name: "peek",
      grammar: peek(and([consume(A), consume(B)])),
      tokens: ["a", "b"],
      result: [["a", "b"], null],
      pos: 0,
    },
    {
      name: "peek failure",
      grammar: peek(movingFailure),
      tokens: ["a"],
      result: [1, C],
      pos: 0,
    },
    {
      name: "negative lookahead",
      grammar: not(movingFailure),
      tokens: ["a"],
      result: [null, null],
      pos: 0,
    },
    {
      name: "negative failure",
      grammar: not(consume(A)),
      tokens: ["a"],
      result: [0, UNEXPECTED],
      pos: 0,
    },
    {
      name: "repeat with until",
      grammar: zeroOrMany(consumeAny(), (xs) => xs.join(""), consume(B)),
      tokens: ["a", "a", "b"],
      result: ["aa", null],
      pos: 2,
    },
    {
      name: "repeat rollback",
      grammar: zeroOrMany(and([consume(A), consume(B)])),
      tokens: ["a", "b", "a", "c"],
      result: [[["a", "b"]], null],
      pos: 2,
    },
    {
      name: "repeat progress",
      grammar: zeroOrMany(and([])),
      tokens: [],
      result: [0, INFINITE_LOOP],
      pos: 0,
    },
    {
      name: "required item before until",
      grammar: oneOrMany(consumeAny(), (xs) => xs.join(""), consume(A)),
      tokens: ["a", "b", "a"],
      result: ["ab", null],
      pos: 2,
    },
    {
      name: "required item fails after moving",
      grammar: oneOrManySep(map(movingFailure, () => 0), consume(B)),
      tokens: ["b"],
      result: [1, C],
      pos: 0,
    },
    {
      name: "until looks ahead before the separator",
      grammar: oneOrManySep(
        consumeAny(),
        consume(B),
        (xs) => xs.join(""),
        and([consume(B), consume(C)]),
      ),
      tokens: ["a", "b", "a", "b", "c"],
      result: ["aa", null],
      pos: 3,
    },
    {
      name: "failed separator rolls back",
      grammar: oneOrManySep(consume(A), movingFailure),
      tokens: ["a", "c"],
      result: [["a"], null],
      pos: 1,
    },
    {
      name: "zero-width separator with advancing items",
      grammar: oneOrManySep(consume(A), peek(consume(A))),
      tokens: ["a", "a"],
      result: [["a", "a"], null],
      pos: 2,
    },
    {
      name: "zero-width items with advancing separators",
      grammar: oneOrManySep(peek(consume(A)), consume(A)),
      tokens: ["a", "a"],
      result: [["a", "a"], null],
      pos: 1,
    },
    {
      name: "fold",
      grammar: fold(consume(A), consume(B), (a, b) => a + b),
      tokens: ["a", "b", "b", "c"],
      result: ["abb", null],
      pos: 3,
    },
    {
      name: "fold progress",
      grammar: fold(consume(A), and([]), (a) => a),
      tokens: ["a"],
      result: [1, INFINITE_LOOP],
      pos: 0,
    },
    {
      name: "fold initial failure",
      grammar: fold(movingFailure, consume(B), () => 0 as never),
      tokens: ["b"],
      result: [1, C],
      pos: 0,
    },
    {
      name: "mapped position",
      grammar: map(consume(A), (v, ctx, start) => [v, start, ctx.pos]),
      tokens: ["a"],
      result: [["a", 0, 1], null],
      pos: 1,
    },
    {
      name: "dispatch failure restores",
      grammar: dispatch(consumeAny(), { a: movingFailure }, consume(A)),
      tokens: ["a"],
      result: [1, C],
      pos: 0,
    },
    {
      name: "dispatch selector failure",
      grammar: dispatch(movingFailure, {}, consume(A)),
      tokens: ["a"],
      result: [1, C],
      pos: 0,
    },
    {
      name: "dispatch unknown",
      grammar: dispatch(consumeAny(), { a: consume(A) }),
      tokens: ["b"],
      result: [0, UNEXPECTED],
      pos: 0,
    },
    {
      name: "dispatch undefined own branch",
      grammar: dispatch(consumeAny(), { a: undefined }, consume(A)),
      tokens: ["a"],
      result: [0, UNEXPECTED],
      pos: 0,
    },
    {
      name: "prototype key is not a branch",
      grammar: dispatch(consumeAny(), {}, consumeAny()),
      tokens: ["constructor"],
      result: ["constructor", null],
      pos: 1,
    },
    {
      name: "computed prototype branch",
      grammar: dispatch(consumeAny(), {
        ["__proto__"]: consumeAny((v) => v.length),
      }),
      tokens: ["__proto__"],
      result: [9, null],
      pos: 1,
    },
    {
      name: "EOF with empty chunks",
      grammar: and([consumeAny(), consume(EOF)]),
      tokens: ["", "a", ""],
      result: [["a", ""], null],
      pos: 3,
    },
    {
      name: "scoped trivia",
      grammar: skipIn(consume(createToken(" ")), consume(A)),
      tokens: [" ", "a", " "],
      result: ["a", null],
      pos: 3,
    },
    {
      name: "scoped trivia failure",
      grammar: skipIn(consume(createToken(" ")), consume(A)),
      tokens: [" ", "b"],
      result: [1, A],
      pos: 1,
    },
    {
      name: "transform receiver",
      grammar: consume(A, function (this: unknown) {
        return this;
      }),
      tokens: ["a"],
      result: [undefined, null],
      pos: 1,
    },
    {
      name: "opaque rule receiver",
      grammar: and(opaqueRules),
      tokens: ["a"],
      result: [[true], null],
      pos: 1,
    },
  ];
  for (const item of cases) {
    for (const optimized of [false, true]) {
      const ctx = context(item.tokens);
      const grammar = optimized ? compile(item.grammar) : item.grammar;
      assert.deepEqual(
        grammar(ctx),
        item.result,
        `${item.name}; compiled=${optimized}`,
      );
      assert.equal(ctx.pos, item.pos, item.name);
    }
  }
});

Deno.test("required repetitions restore the start and report where progress stopped", () => {
  const item = zeroOrOne(consume(A));
  const unexpected = () => assert.fail("transformed a failed repetition");
  for (
    const grammar of [
      oneOrMany(item, unexpected),
      oneOrManySep(item, zeroOrOne(consume(B)), unexpected),
    ]
  ) {
    for (const run of [grammar, compile(grammar)]) {
      const ctx = context(["c", "a", "a"]);
      ctx.pos = 1;
      assert.deepEqual(run(ctx), [3, INFINITE_LOOP]);
      assert.equal(ctx.pos, 1);
    }
  }
});

Deno.test("separated items preserve custom receivers, effects and trailing rollback", () => {
  const calls: string[] = [];
  const consumeB = consume(B);
  const item: Grammar<number> = function (this: unknown, ctx) {
    assert.ok(Array.isArray(this));
    if (ctx.pos === 0) {
      assert.equal(this[0], item);
      assert.equal(typeof this[1], "function");
    } else {
      assert.deepEqual(this, [sep, item]);
    }
    const pos = ctx.pos++;
    calls.push(`item ${pos}`);
    return ctx.tokens[pos] === "a" ? [pos, null] : [pos, A];
  };
  const sep: Grammar<string> = function (this: unknown, ctx) {
    assert.deepEqual(this, [sep, item]);
    calls.push(`sep ${ctx.pos}`);
    return consumeB(ctx);
  };
  const grammar = oneOrManySep(item, sep, (values) => {
    calls.push("transform");
    return values;
  });
  for (const run of [grammar, compile(grammar)]) {
    calls.length = 0;
    const ctx = context(["a", "b", "a", "b", "c"]);
    assert.deepEqual(run(ctx), [[0, 2], null]);
    assert.equal(ctx.pos, 3);
    assert.deepEqual(calls, [
      "item 0",
      "sep 1",
      "item 2",
      "sep 3",
      "item 4",
      "transform",
    ]);
  }
});

Deno.test("nested repetitions keep independent arrays and leave trailing trivia and separators", () => {
  const space = createToken(" ");
  for (const optimized of [false, true]) {
    const parser = createParser(
      [A, B, space],
      {
        LIST: () =>
          and([
            oneOrManySep(oneOrMany(consume(A)), consume(B)),
            consumeAny(),
            consume(B),
          ]),
      },
      () => consume(space),
      { compile: optimized },
    );
    const first = parser("LIST", "a b aa b");
    const second = parser("LIST", "a b");
    assert.deepEqual(first, [[["a"], ["a", "a"]], " ", "b"]);
    assert.deepEqual(second, [[["a"]], " ", "b"]);
    assert.notEqual(first[0][0], second[0][0]);
  }
});

Deno.test("compiled recursive grammars preserve trivia and nested transformations", () => {
  const number = createToken(/\d+/),
    plus = createToken("+"),
    open = createToken("("),
    close = createToken(")"),
    space = createToken(/\s+/);
  for (const optimized of [false, true]) {
    const parser = createParser(
      [number, plus, open, close, space],
      {
        VALUE(): Grammar<number> {
          return or([
            consume(number, Number),
            and(
              [consume(open), rule(this.SUM), consume(close)],
              ([, value]) => value,
            ),
          ]);
        },
        SUM(): Grammar<number> {
          return fold(
            rule(this.VALUE),
            and([consume(plus), rule(this.VALUE)], ([, value]) => value),
            (a, b) => a + b,
          );
        },
        RAW(): Grammar<string> {
          return consumeAny();
        },
      },
      () => consume(space),
      { compile: optimized },
    );
    assert.equal(parser("SUM", " 1 + ( 2 + 3 ) + 4 "), 10);
    assert.equal(parser("SUM", "5"), 5);
    assert.equal(parser("RAW", " "), " ");
    assert.throws(() => parser("SUM", "1 + (2 + )"), /Parse error/);
  }
});

Deno.test("compiled transforms may re-enter the parser and tokens remain data", () => {
  const word = createToken(/[a-z]+/);
  const parser = createParser(
    [word],
    {
      WORD(): Grammar<string> {
        return consume(
          word,
          (value) => value === "outer" ? parser("WORD", "inner") + "!" : value,
        );
      },
    },
    undefined,
    { compile: true },
  );
  assert.equal(parser("WORD", "outer"), "inner!");
  const data = createToken('"quoted"; `value` \\');
  const literal = createParser(
    [data],
    { VALUE: () => consume(data) },
    undefined,
    { compile: true },
  );
  assert.equal(
    literal("VALUE", '"quoted"; `value` \\'),
    '"quoted"; `value` \\',
  );
});
