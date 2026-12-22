# Web PNG

Independent, open-source-first implementation of full-page web capture targeting 1:1 functional parity with GoFullPage across Chrome, Edge, and Firefox.

## Specification and planning

- **Product & architecture spec:** [-the-dream/spec your coding agent.md](-the-dream/spec%20your%20coding%20agent.md)
- **Planning convention:** [plans/README.md](plans/README.md) (Campaign → Stage → Part system)
- **Milestone roadmap:** [plans/milestones.md](plans/milestones.md)
- **Live dashboard:** [plans/plan-index.md](plans/plan-index.md)
- **Campaign register:** [plans/001-index.md](plans/001-index.md)

## Development

- `npm test` runs the Vitest unit tests.
- `npm run build` builds the MV3 extension into `.output/chrome-mv3`.
- `npm run test:e2e` runs the Playwright M1 E2E suite against the built extension. Run `npx playwright install chromium` once before the first E2E run.

## License

Web PNG is licensed under the [GNU Affero General Public License v3.0 only](LICENSE) (`AGPL-3.0-only`).

You may use, change, and share it. If you run a modified version as a network service, you must offer its source code under the same license.
