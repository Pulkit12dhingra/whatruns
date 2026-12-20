# Contributing to whatruns

Thanks for helping. whatruns stays useful only while it keeps up with the tools
developers actually use, so new surfaces, format updates and false-positive reports
are the most valuable contributions.

## Ground rules

- **Never execute repository content.** whatruns only reads files. A PR that spawns
  processes, evaluates code or touches the network while scanning will not be merged.
- **Every detection needs a test**: one that fires and one that doesn't.
- **Prefer precision over recall.** A noisy rule teaches people to ignore the tool.
  If a pattern has false positives, lower its severity or narrow it.
- **Cite the format.** When you add or change a surface, link the tool's
  documentation (or source) in the PR description.

## Development

```sh
git clone https://github.com/gopal-gautam/whatruns && cd whatruns
npm ci
npm test              # vitest
npm run typecheck     # tsc --noEmit
npm run lint          # biome
npm run format        # biome --write
npm run dev -- test/fixtures/evil   # run the CLI from source (Node ≥ 22.18)
npm run build && node dist/bin.js test/fixtures/evil
```

`npm run check` runs typecheck, lint and tests, the same as CI.

## Project layout

```
src/
  types.ts          data model (ExecutionPoint, Finding, Surface, rules)
  scan.ts           engine: walks files, runs surfaces, applies rules and config
  source.ts         FileSource implementations (filesystem, in-memory)
  config.ts         .whatruns.yml loading and suppression
  surfaces/<tool>.ts  one file per tool: turns config files into execution points
  rules/<rule>.ts   command / content rules
  report/           text and JSON renderers
  cli.ts, bin.ts    command line interface
test/
  fixtures/evil     a repository that abuses every surface
  fixtures/clean    a repository with ordinary, safe automation
```

Read [docs/architecture.md](docs/architecture.md) for the full picture.

## Common contributions

| I want to…                                        | Read                                                                         |
| ------------------------------------------------- | ---------------------------------------------------------------------------- |
| Support a new tool (JetBrains, Kiro, opencode, …) | [docs/adding-a-surface.md](docs/adding-a-surface.md)                         |
| Detect a new dangerous pattern                    | [docs/adding-a-rule.md](docs/adding-a-rule.md)                               |
| Report a false positive                           | open a "False positive" issue with the smallest file that triggers it        |
| Update a changed config format                    | edit the surface, add a fixture for the new format, keep the old one working |

## Pull requests

1. Fork and create a branch: `git checkout -b surface/kiro`.
2. Keep each PR to one surface or one rule.
3. Add or update tests and fixtures. Run `npm run check`.
4. Add a line under **Unreleased** in [CHANGELOG.md](CHANGELOG.md).
5. Open the PR and fill in the template.

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/)
(`feat(surface): …`, `fix(rule): …`, `docs: …`).

## Fixture safety

Fixtures under `test/fixtures` look malicious on purpose. Use:

- reserved domains (`*.example`)
- documentation IP ranges (`192.0.2.0/24`, `198.51.100.0/24`, `203.0.113.0/24`)
- the documented fake AWS key `AKIAIOSFODNN7EXAMPLE`

Never commit anything that would work as a real payload or credential. For token
formats with checksums (such as GitHub tokens), build the string at runtime in the
test instead of committing it.

## Code of conduct

This project follows the [Code of Conduct](CODE_OF_CONDUCT.md). Be kind.
