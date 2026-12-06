# FoodMind OpenCode workspace overlay

Extract the contents of this archive into the FoodMind repository root (the directory containing `package.json`, `apps/`, `packages/` and `HANDOFF.md`). Include hidden `.opencode/` directories. The pack contains only instructions, commands and planning documents; it does not change application code, install anything or alter Firebase.

If a file already exists in your current checkout, merge manually rather than overwrite. Especially preserve your existing OpenCode configuration, Firebase MCP server, Superpowers plugin and provider credentials. `opencode.jsonc.example` is optional and inactive; do not replace an existing active config. Start a new OpenCode session from the repository root and choose Big Pickle in your model selector. No guessed model/provider ID is configured. The supplied Firebase web configuration is in `docs/implementation/FIREBASE.md`; server secrets are deliberately absent.

## Start here
- `/foodmind-bootstrap` — phase 00: check the local repo, Firebase MCP (read-only), and baseline; create approved design/plan details. No app changes.
- `/foodmind-status` — show current phase, blockers and next step.
- `/foodmind-plan 01` — prepare the exact tasks and tests for phase 01 (no app changes).
- `/foodmind-run 01` — execute only phase 01 after plan approval and prerequisites. Replace 01 with the approved phase number.
- `/foodmind-review 01` — inspect the phase diff and evidence; no fixes unless separately requested.
- `/foodmind-handoff` — update durable progress and list the next step; no app changes.

Commands do not grant tool permissions or replace Superpowers. They are project prompt templates. If slash commands are not discovered, restart OpenCode from the root; current versions use `.opencode/commands/`, legacy versions may also recognize the singular path. Verify installed version and command discovery. The optional reviewer agent inherits the selected model unless overridden by your configuration; its read-only instruction is not a tool permission sandbox.

The phase documents are starting specifications. The implementation agent must inspect the current checkout, refine file-level tasks and tests, record evidence, and seek phase approval. Do not blindly run phase 01 if phase 00 is unfinished.

## Documentation
- [OpenCode project instructions](https://opencode.ai/docs/instructions/)
- [OpenCode commands](https://opencode.ai/docs/commands/)
- [OpenCode agents](https://opencode.ai/docs/agents/)
- [OpenCode skills](https://opencode.ai/docs/skills/)
- [Superpowers](https://github.com/obra/superpowers)

Pack prepared from the provided FoodMind source archive and Antigravity report. No OpenCode session, cloud connection, build or test suite was executed while creating this overlay.
