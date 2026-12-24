# Comments

The rule the Stop hook points at when it flags a long comment in or near a change (`comments.rule` in
`.chochin.yaml`).

- Write no comment that says what the code does. Comment only a *why* that isn't obvious: a hidden
  constraint, a subtle invariant, a workaround for a specific bug or platform.
- A comment longer than two lines is one of four kinds. The test is "does this reasoning apply anywhere
  else?", not its length.
  1. **History** ("this used to…", "before X"): delete it; git holds history.
  2. **A why that applies beyond this spot:** it belongs in a record (`docs/chochin/adr/`), with a one-line
     `// CHOCHIN <slug>: <why>` marker here.
  3. **A local why** (a Node or harness quirk, a subtle algorithm, a Windows path detail): it stays,
     whatever its length, with `WHY:` at the start of its first line.
  4. **API docs** (JSDoc `/** */`, including `@typedef` blocks): exempt.
