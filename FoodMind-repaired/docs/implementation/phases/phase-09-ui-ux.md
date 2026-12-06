# Phase 09 — Web UI/UX improvements

Status: Not started. Dependencies: 08.

## Scope
1. Use FM-003/005/006/012–024 register and original report. Fix headings, accidental grid flattening, sidebar cascade, card alignment, hidden Add, duplicate banners/logout, mobile filters/drawer and responsive footer.
2. Build deliberate desktop order/partner/rider workspaces while retaining route actions and logical stage mapping. Preserve useful DataTable, filters, Kanban, branding; no wholesale mobile redesign.
3. Improve checkout/AI feedback, menu sort/reorder and save affordances, actual Settings, support copy, icon roles, order formatting, loading/error/empty states, focus, contrast and reduced motion.
4. Test six viewports, keyboard and core browser flows. Measure exported web build before optimizing; route splitting only if toolchain supports it and helps. Use existing or minimal browser tests.

## Related audit IDs
FM-003, FM-005, FM-006, FM-011, FM-012, FM-013, FM-014, FM-015, FM-016, FM-017, FM-018, FM-019, FM-020, FM-021, FM-023, FM-024, TECH-08, TECH-11. Check the full register for overlap.

## Acceptance gate
Browser evidence for relevant FM findings, all roles and viewports; no lost capabilities; shared UI changes checked on native.

## Execution protocol
Before implementation, read AGENTS.md, PROGRESS.md, MASTER_PLAN.md and relevant docs. Use Superpowers writing-plans to create a file-level task plan in `docs/implementation/plans/phase-09.md`: exact paths, small tasks, tests and expected outputs. Obtain approval; no app changes during planning. Execute only approved scope. Use focused regression tests and verification checklist; update AUDIT_REGISTER.md, FEATURE_PARITY.md and PROGRESS.md with evidence. Stop after this phase; do not assume approval for next phase. Report blockers instead of inventing results.
