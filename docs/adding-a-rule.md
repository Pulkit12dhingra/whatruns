# Adding a rule

There are three kinds of rules:

| Kind         | Interface                                 | Runs on                                               |
| ------------ | ----------------------------------------- | ----------------------------------------------------- |
| Command rule | `CommandRule.checkCommand(command, exec)` | every execution point with a command                  |
| Content rule | `ContentRule.checkContent(text, doc)`     | every instruction file / prompt                       |
| Config rule  | `RuleMeta` only                           | emitted by surfaces with `out.finding({ ruleId, … })` |

## A command rule

This is a simplified version of the real `uses-sudo` rule in
`src/rules/privilege.ts`:

```ts
// src/rules/privilege.ts
import type { CommandRule } from "../types.ts";

export const sudo: CommandRule = {
  id: "uses-sudo",
  title: "Runs with elevated privileges",
  severity: "medium",
  description: "The command elevates to root, so anything it runs can change your whole system.",
  fix: "Repository automation should not need root. Remove sudo or document why it is required.",
  checkCommand(command) {
    return /(?:^|[\s;&|])sudo\s/.test(command) ? [{ message: "runs a command with sudo" }] : [];
  },
};
```

Then add it to `COMMAND_RULES` in `src/rules/index.ts`.

## Writing good rules

- **Low false positives first.** Collect real-world examples before you write the
  regex. GitHub code search for the config file name is a good source.
- **Messages say what the command does**, in lower case, without the rule name:
  "downloads remote content and executes it".
- **Use `severity` in a hit** to escalate or soften a match (for example `critical`
  when two bad things happen together).
- **Return one hit per distinct problem**, not one per regex match.
- **Use the shared predicates** in `src/rules/detect.ts`. Add new ones there when
  more than one rule needs them.
- **Test both directions.** Add cases to `test/rules.test.ts` for commands that
  must fire and commands that must not.
- **Document it.** Add the rule to the table in `README.md` and to `CHANGELOG.md`.
