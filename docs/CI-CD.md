# EduCraft CI/CD Technical Reference

Implementation and local validation: December 15, 2026.

## 1. Purpose and current delivery level

EduCraft is an AI-assisted classroom learning and handwritten notebook assessment application. This pipeline verifies the existing applications, tests, migrations and database container without altering application behavior or contacting hosted infrastructure.

**Implemented capability: Continuous Integration (CI), with downloadable build artifacts.** It does not provide an operational staging release, Continuous Delivery to a configured environment, or automatic Continuous Deployment. No deployment workflow, server or credentials were invented. Production deployment is not enabled.

A successful local check is not a successful GitHub Actions run. The first hosted run for commit `f1776f9` was inspected after the user pushed: frontend, backend and database checks passed, but workflow validation failed and the aggregate correctly blocked the run. The ShellCheck fix described below has passed Linux validation locally and still needs a new push/hosted run.

## 2. Repository assessment before implementation

| Area | Verified state |
| --- | --- |
| Repository | `LeNguyenGiaPhuc/educraft-POSE`; default remote branch `main`; current local branch `phuc` |
| Other observed branches | `thienthong`, `phuc-UIUX-refresh`, `feature/complete-UIUX`; no documented release-branch policy |
| Existing Actions | No workflow files under `.github/workflows`; `.github/modernize` contains unrelated local tooling |
| Frontend | React, TypeScript, Vite, Tailwind; independent `frontend/package.json` and npm lockfile |
| Backend | Node.js, TypeScript, Express, Prisma 6.19; independent `backend/package.json` and npm lockfile |
| Root package | Empty root lockfile, no root package manifest/workspace; not an installation target |
| Runtime | No existing version pin; development machine Node 24.15.0/npm 11.13.0. `.node-version` now pins Node 24.15.0 |
| Lint | Frontend Oxlint; backend Biome. Existing lint configuration is retained |
| Type checking | Backend `tsc --noEmit`; frontend build already checks TypeScript; explicit frontend `typecheck` command added |
| Tests | Vitest and Node tooling tests; backend Supertest HTTP tests mostly mock persistence; a separate real-PostgreSQL integration suite |
| Browser E2E | No Playwright/Cypress suite or browser automation runner configured. Files named `.e2e.test.ts` are HTTP tests, not browser E2E |
| Database | PostgreSQL on Supabase in the application architecture; 20 committed Prisma migration directories, including handwritten constraints/triggers |
| Docker | `backend/compose.yaml` runs PostgreSQL 16 only. No application Dockerfile or application container build |
| AI and background processing | Gemini adapters and automation runner are part of the backend process, not independently built services |
| Storage | Local private storage or Supabase Storage selected by backend configuration |
| Deployment | No documented staging/production hosting target, release mechanism, deploy credentials, application Dockerfile, or IaC |

The baseline therefore had local development/build/test mechanisms but no CI/CD pipeline. Existing package scripts, test suites, migrations and database Compose configuration are reused.

## 3. Files

| File | Responsibility |
| --- | --- |
| `.github/workflows/ci.yml` | Single CI workflow and aggregate required check |
| `.github/ci/compose.override.yaml` | CI-only database name, generated password and matching healthcheck; extends the existing Compose file |
| `.node-version` | Runtime pin shared by all Node jobs |
| `frontend/package.json` | Adds explicit `typecheck`; no dependency upgrades |
| `backend/scripts/integration-database.mjs` | Shared safety validation of the integration database target |
| `backend/scripts/run-integration-tests.mjs` | Uses the safe target and forwards reporting arguments to Vitest |
| `tests/backend/tests/integration/setup.ts` | Uses exactly the same integration target as the migration runner |
| `tests/backend/scripts/integration-database.test.mjs` | Tests local isolation, CI requirements and rejection of unsafe targets |
| `tests/backend/tests/integration/lesson-progress.integration.test.ts` | Supplies an explicit session start before the fixture's historical submission time |
| `tests/backend/tests/integration/teacher-be05.integration.test.ts` | Updates publication/deadline prerequisites and cleans up automatically generated calendar notifications/events |
| `tests/backend/tests/integration/teacher-be06.integration.test.ts` | Uses future deadlines and the current submission repository; cleans up linked-event notifications |
| `backend/prisma/migrations/20261215000000_restore_notebook_submission_guards/migration.sql` | Restores existing closed-period and row-lock guards that a later historical migration overwrote |
| `.gitignore` | Excludes generated reports; permits this reference while leaving other local documentation ignored |
| `README.md` | Links this reference |
| `docs/CI-CD.md` | This document, including the actual validation record |

The local implementation plan is `docs/superpowers/plans/2026-12-15-ci-cd.md`; it remains local under the existing documentation ignore policy.

## 4. Pipeline architecture

```mermaid
flowchart TD
    E[Push to any branch / Pull request / Manual run]
    E --> W[Workflow validation: pinned actionlint]
    E --> F[Frontend: npm ci, lint, types, tests, build]
    E --> B[Backend: npm ci, Prisma validate/generate, lint, types, tests, build]
    E --> D[Database: Compose validation, disposable PostgreSQL, migrations, integration tests]
    F --> FA[Frontend build and JUnit artifacts]
    B --> BA[Backend build/migration bundle and JUnit artifacts]
    D --> DA[Integration JUnit artifact]
    W --> G[CI required: every dependency must succeed]
    F --> G
    B --> G
    D --> G
    G --> H[Candidate for human review; no deployment]
```

The first four jobs run independently in parallel on `ubuntu-24.04`. Only `required` uses `needs`. A build artifact can exist even if another job later fails; an artifact alone is never evidence that the commit passed CI.

| Job ID / display name | Responsibilities | Timeout |
| --- | --- | --- |
| `workflow` / Workflow validation | Download actionlint 1.7.12, verify a pinned SHA-256, check workflow syntax/expressions/action inputs | 5 minutes |
| `frontend` / Frontend checks | Lockfile installation, lint, types, all frontend Vitest and Node tests, production build, reports/artifact | 15 minutes |
| `backend` / Backend checks | Lockfile installation, Prisma schema/client, lint, types, CLI safety/performance-tool tests, unit/mocked HTTP/provider/automation tests, build | 15 minutes |
| `database` / Database and Docker checks | Validate Compose; start healthy PostgreSQL; generate client; apply migrations and run integration suite; repeat migration deploy/status; diagnostics and cleanup | 15 minutes |
| `required` / CI required | Run even when dependencies fail; fail unless all four results equal `success` | 2 minutes |

No `continue-on-error`, test suppression, or deployment secrets are used. A failed, cancelled or unexpectedly skipped validation job cannot produce a passing aggregate gate.

## 5. Triggers and execution controls

- Pushes to all branches are checked. This includes the observed `main`, `phuc`, `thienthong` and feature branches without inventing a release-branch scheme.
- Pull requests targeting any branch are checked, using `pull_request`, not privileged `pull_request_target`.
- `workflow_dispatch` supports manual checks. GitHub requires the workflow on the default branch before its manual-run interface becomes available.
- No path filters: required checks also run for documentation changes instead of leaving a filtered workflow pending.
- Concurrency is grouped by workflow and Git ref. A new run cancels an obsolete run for the same ref. Push and PR refs are different, so a branch with an open PR can have both runs; this intentional simplicity avoids token-based duplicate-run discovery.
- Node jobs cache npm's download cache by their own lockfile, not `node_modules`. Every job still runs `npm ci`.
- Vitest worker count is capped at two; test isolation and every existing test remain enabled.
- Job environment uses UTC, disabled application AI, disabled automatic runner startup and local storage. Explicit provider and automation tests still run through their test doubles.

## 6. Automated testing and build verification

### Frontend

From `frontend/`:

```sh
npm ci --no-audit --no-fund
npm run lint
npm run typecheck
npm run test:unit -- --maxWorkers=2 --reporter=default --reporter=junit --outputFile=reports/unit.xml
npm run test:node
npm run build
```

`npm run typecheck` uses the same TypeScript project references as the build. Build repeats the compiler check incrementally, then produces the Vite production assets. Existing Node tooling tests are retained, including Vite proxy, date, permissions, import and design-foundation checks. No new dummy application test was introduced.

### Backend

From `backend/`, in a clean checkout without a developer `.env`:

```sh
npm ci --no-audit --no-fund
npm run db:validate
npm run db:generate
npm run lint
npm run typecheck
node --test ../tests/backend/scripts/*.test.mjs
npm test -- --maxWorkers=2 --reporter=default --reporter=junit --outputFile=reports/unit.xml
npm run build
```

The CI unit job uses an intentionally unreachable loopback database URL. It does not receive Supabase credentials. Existing tests create fake/mocked providers and repositories as appropriate. AI-related providers, retry behavior, grading and background job handlers are checked inside this job; there is no separate AI service image to build. Application AI is disabled, and no paid API key is supplied.

`npm run build` emits `backend/dist`; this is a compilation check, not a deployment or live process smoke test.

### Reports and artifacts

- JUnit XML: `frontend/reports/unit.xml`, `backend/reports/unit.xml`, `backend/reports/integration.xml`.
- Node's test runner prints its results to the step log; no separate XML report is claimed for it.
- Report uploads run after failures unless the run is cancelled; missing reports produce a warning when tests could not start. The original failing command still fails the job.
- Build artifacts upload only after the relevant successful build, with missing-file handling set to error.
- Artifacts are retained for seven days and labeled with the commit SHA.
- The backend bundle contains compiled code, Prisma schema/migrations, package manifest and lockfile. It excludes `.env`, `node_modules`, private storage and test data. It requires production dependency installation and Prisma Client generation before it can run; it is not a self-contained server image.
- Frontend build-time configuration must be reviewed for the eventual deployment. The current default is same-origin `/api/v1`; the Vite development proxy does not operate in production hosting.

## 7. Database and Docker validation

### CI isolation

The job reuses PostgreSQL 16 from `backend/compose.yaml`, with `.github/ci/compose.override.yaml` selecting database `educraft_ci` and a generated password. Each GitHub-hosted job runs on its own runner. The Compose project `educraft-ci` owns only its disposable container and volume.

The workflow generates a random password with OpenSSL, masks both password and connection URL, and supplies them through `GITHUB_ENV`. No real password is stored in the workflow. The existing local-development Compose credentials are overridden for CI. `docker compose config --quiet` avoids printing resolved credentials.

The runner and integration setup both use `getIntegrationDatabaseUrl`:

- Never take the integration target from ambient `DATABASE_URL`.
- Accept only a PostgreSQL URL with a loopback host, database `educraft` or `educraft_ci`, exactly one `schema=integration_test`, and explicitly allowed query parameters.
- In CI, require an explicit `INTEGRATION_DATABASE_URL` and database `educraft_ci`; no local default fallback.
- Reject hosted databases, production/public schemas, unexpected database names, duplicate schema parameters and connection-host overrides.
- Preserve the existing local default for developers outside CI. Local users are responsible for reserving `integration_test` for disposable test records.

`npm run test:integration` first applies all committed migrations with `prisma migrate deploy`, then runs the real PostgreSQL suite serially by file. It forwards Vitest reporting options. The subsequent deploy/status step checks that reapplying the migration history is a no-op and that no pending migration remains. It does not prove that every future production data migration will be safe.

The job always attempts `docker compose down --volumes --remove-orphans` for its isolated project. It never connects to Supabase, resets a hosted database, uses `db push`, or seeds real accounts.

### Validation levels

| Level | Implemented behavior |
| --- | --- |
| Compose configuration | `docker compose config --quiet` checks the merged configuration |
| Database container runtime | `docker compose up --detach --wait --wait-timeout 90 db` requires container health |
| Database behavior | Real integration tests exercise repositories, transactions and database constraints after migrations |
| Application Dockerfiles/images | Not applicable: none exist; no application image build is claimed |
| Live application container/browser smoke test | Not configured; HTTP tests and compilation are not presented as browser/container E2E |

To reproduce the database job on a machine with Docker, use a separate clean checkout and the commands in `.github/workflows/ci.yml`, including its generated credentials and CI override. On Windows use the Compose CLI with repeated `-f` options rather than copying the Linux colon-separated `COMPOSE_FILE` value. Never substitute a hosted database URL to work around local Docker being unavailable.

## 8. Security and supply chain

- Workflow permissions are limited to `contents: read`; checkout does not persist Git credentials.
- GitHub-owned actions are pinned to full commit SHAs. The actionlint binary is pinned by version and SHA-256. Review official release notes and update pins deliberately.
- No deploy keys, GitHub write tokens, Gemini keys or Supabase credentials are passed to PR jobs.
- Fork PR code runs only in the ordinary unprivileged PR context. Treat test logs/build artifacts from untrusted PRs as untrusted output.
- Dependencies install from committed lockfiles without upgrades. Do not copy the developer's `node_modules` into CI.
- There is no `npm audit` security gate in this workflow. `--no-audit` avoids incidental install-time audit requests; it is not a claim that dependencies are vulnerability-free. Dependency scanning is a future enhancement.
- CI does not copy or upload `.env`; local validation used an archive of tracked files without developer secrets.
- Credentials in an isolated CI database are generated at runtime; real staging/production credentials remain outside CI.
- Recommended future deployment jobs must use a protected environment, trusted commits, minimal scoped credentials/OIDC where supported and explicit approval. Never add them to an untrusted PR job.

## 9. GitHub configuration

### Required Secrets and Variables

**None for the implemented CI.** No manual database password, `DATABASE_URL`, `GEMINI_API_KEY`, Supabase key or deployment token is required. The workflow uses its automatically issued read-only `GITHUB_TOKEN` through checkout/setup actions as normal; do not create a personal access token for it.

### Manual repository settings

1. Enable GitHub Actions if disabled. Ensure repository/organization policy permits the SHA-pinned GitHub-owned actions, GitHub-hosted Ubuntu runners and the actionlint release download.
2. Review and push the implementation yourself; no push or remote setting change was performed by the implementation agent.
3. After a real successful run, consider a ruleset/branch protection rule for `main`: require pull requests, review approval, resolved conversations, up-to-date checks where appropriate, and the exact **CI required** check published by this workflow.
4. Confirm the check's identity from the first run before configuring it. Do not choose an obsolete workflow name or confuse an artifact with a required check.
5. Apply comparable protection to `phuc` only if it is a shared integration branch by team agreement. Do not change developer branch policy implicitly.

Branch protection, environment approvals, repository permissions and remote infrastructure were not modified.

## 10. Deployment strategy and prerequisites

The repository does not establish a staging environment or an operational deploy command. A placeholder deployment workflow would falsely imply delivery capability, so none is added.

Before implementing delivery, the team must establish:

1. Hosting platform(s) for the built frontend and backend, reachable staging URL and ownership/access model.
2. A documented, testable deploy/rollback mechanism and a way to identify the commit/artifact actually deployed.
3. Frontend API routing/build variables, backend runtime version, CORS/cookie settings, TLS, health endpoints and private file storage.
4. A dedicated staging database and separate production database; secure configuration for `DATABASE_URL`, `FRONTEND_ORIGINS`, `ROSTER_TOKEN_SECRET`, `CURRENT_ACADEMIC_YEAR`, storage settings and optional AI credentials.
5. A release migration policy including backup, concurrency control, deployment order, backward compatibility, readiness checks and recovery. Do not promote CI test credentials or reset application databases.
6. GitHub environment definitions and required reviewers; platform-specific credential names and permissions can only be selected after the platform is known.

Once these exist, staging delivery can consume the exact artifacts of a successful trusted CI run and perform health checks. Production should remain manually triggered and environment-approval gated until explicitly authorized. Keep migration/release concurrency separate from cancel-in-progress CI concurrency. This is a design for later work, not an implemented deployment.

## 11. Monitoring and investigating failures

After pushing the files, open **Actions → EduCraft CI**, select the commit/run, then inspect all five jobs. For manual runs use **Run workflow** after the workflow exists on `main`; select the intended branch. A local copy of YAML alone cannot execute on GitHub.

| Failure | Investigation |
| --- | --- |
| Dependency installation | Check manifest/lockfile consistency, registry/network availability, native package errors and pinned Node version; reproduce with `npm ci` in a clean checkout |
| Lint/types/build | Read the first failing step; use the exact package command locally. Do not add `continue-on-error` or weaken rules to make the run green |
| Unit/HTTP tests | Download JUnit and inspect the named test. Keep fake providers; never add a paid AI key to troubleshoot a mock test |
| Prisma validation/generation | Check schema/client/engine compatibility; do not regenerate migrations against a hosted database as a CI workaround |
| Compose or DB health | Inspect Docker version, merged configuration without printing secrets, port conflicts and the bounded PostgreSQL log step |
| Migration/integration test | Read the first migration/test error and confirm the explicit loopback integration target. Reproduce only in the isolated database; never use production data |
| Aggregate gate | Inspect its dependencies. A failure/skipped/cancelled dependency must block it even if builds produced artifacts |
| No manual-run button | Confirm the workflow is committed on the repository default branch and Actions is enabled |

Use the commit SHA when discussing results. Re-running a failed job does not retroactively validate a different commit.

## 12. Local validation record

Commands were executed on Windows with Node 24.15.0/npm 11.13.0. Clean installation checks used an isolated archive checkout in the OS temporary directory, with no developer `.env` or root `node_modules`, then copied in the changed CI helper/configuration files. Explicit CI-like environment disabled AI/automatic runners, used UTC and pointed unit tests at an unreachable loopback database.

| Check | Actual result |
| --- | --- |
| Backend and frontend clean `npm ci` | Passed using existing lockfiles; no dependency upgrades |
| actionlint 1.7.12 | Passed on Windows for YAML/expressions and, after the first hosted run, in a Linux container with ShellCheck 0.10.0 enabled |
| YAML and job graph inspection | Passed; aggregate depends on all four validation jobs |
| Bash syntax and aggregate behavior | Passed; executed the aggregate script with success/failure/cancelled/skipped inputs and confirmed it fails closed |
| Compose merged configuration | Passed with a disposable validation value and `config --quiet`; no daemon needed |
| Backend Prisma validate/generate | Passed in the clean checkout against local-only configuration; these commands do not apply migrations |
| Backend lint/typecheck/build | Passed in the clean checkout |
| Compiled backend HTTP health smoke | Passed locally: a separate compiled server process returned HTTP 200 with `data.status=ok`, AI/automation disabled. This does not test database readiness and is not a separate hosted workflow step |
| Backend unit/mocked HTTP tests | 102 files, 706 tests passed with `--maxWorkers=2` in the clean checkout |
| Backend CLI tests | 10 tests passed, including 5 new integration-target safety tests and 5 existing performance-tool tests |
| Frontend lint/typecheck/build | Passed in the clean checkout; existing React effect warnings and the bundle-size warning remain visible |
| Frontend unit tests | 90 files, 292 tests passed in the clean checkout |
| Frontend Node tests | 46 tests passed in the clean checkout |
| Docker container startup | Passed after Docker Desktop was started: PostgreSQL 16 reached healthy status in an isolated Compose project |
| Migration deploy/status | Passed: all 21 migrations applied to the disposable database; a repeated deploy found no pending migrations and status reported the schema up to date |
| Real-PostgreSQL integration suite | 9 files, 43 tests passed; no skipped tests or weakened assertions |
| Disposable database cleanup | Passed: the validation container, network and volume were removed; the existing developer Compose project was not changed |
| Actual GitHub Actions run and artifact upload | First run `49514339700`: frontend/backend/database jobs passed and all five report/build artifacts uploaded; workflow validation and the aggregate failed. The corrective shell edit awaits another hosted run |
| Staging/production deployment | Not performed or enabled |

The original default-parallel backend run encountered one Windows worker crash (exit 3221226505). A complete bounded-worker rerun and a clean-install CI-like rerun both passed all 706 tests. This is documented rather than suppressing the crash or removing the affected test. The clean frontend lockfile resolved Vite 8.3.7, whereas existing local dependencies had Vite 8.4.0; CI deliberately follows the lockfile, not the incidental local installation.

### Findings from actual PostgreSQL validation

The first database-backed run applied the original 20 migrations successfully but exposed 12 failing tests. Fixes were limited to the following verified causes:

- Notebook fixture deadlines had expired; dates now remain in the future relative to execution. The historical progress fixture now explicitly starts before its fixed submission date.
- Published-material fixtures omitted version `published_at`; activity fixtures omitted required deadlines or attempted to link a draft activity. They now satisfy the existing production preconditions before testing their intended invariants.
- Finalization tests still called the old repository location. They now call `notebookSubmissionRepository`, preserving concurrent/idempotent finalization assertions.
- Publication creates calendar events/notifications automatically. Teardown now includes these related records scoped to the fixtures' own classes/activities, in foreign-key-safe order.
- A real migration regression was uncovered: `20261114_be06_notebook_criteria_and_finalization_guard` overwrote functions from `20261114_be06_concurrency_and_ai_attempts`, removing the closed-period check and row locks. A new additive migration restores those earlier function definitions without editing migration history, deleting records or changing the Prisma data model. The existing rejection and concurrency tests now pass.

The new migration was applied **only to disposable local test databases**. It has not been applied to the application's hosted database. Normal application release procedures must include it after review. Final validation passed all 43 integration tests and all 21 migrations; subsequent backend lint/type checking and all 10 CLI tests also passed. Expected Prisma error logs in negative tests are not failing tests: those cases deliberately assert that invalid writes are rejected.

### First hosted run and ShellCheck correction

[Run 49514339700](https://github.com/LeNguyenGiaPhuc/educraft-POSE/actions/runs/49514339700) checked the pushed commit `f1776f9a81094b2855a4198b819315572810afbd`. GitHub's jobs API confirmed successful frontend, backend and real PostgreSQL/Docker jobs; its artifacts API confirmed both build bundles and all three JUnit report artifacts.

The workflow-validation job failed. Reproducing actionlint in Linux with ShellCheck enabled identified SC2129 in the generated-credentials step: three consecutive writes individually redirected to `GITHUB_ENV`. The correction groups the writes into one block with one append redirection. It preserves masking, credentials, failure behavior and every validation check. The original script failed the Linux reproduction; the corrected workflow passed actionlint with ShellCheck enabled. No lint rule was suppressed. The corrected commit must still be pushed and verified on GitHub before the complete pipeline can be called successful.

## 13. Limitations and next improvements

1. Push the ShellCheck correction and verify a fully successful hosted run. The first run already verified Linux frontend/backend/database behavior and all five artifact uploads, but the corrected workflow/aggregate have not yet passed on GitHub.
2. Investigate existing frontend effect warnings and bundle size in a separate application task; this CI work does not change business/UI code to hide warnings.
3. Define deployment infrastructure and release ownership before adding delivery. Current build artifacts are reviewable outputs, not deployed releases.
4. Add true browser smoke/E2E coverage after choosing stable test accounts/data and a browser runner; do not relabel current HTTP tests.
5. Consider dependency/action update automation, security scanning and coverage thresholds once baselines and maintenance ownership exist. These are not silently enabled here.
6. Consider application Dockerfiles only if the chosen deployment platform needs them; build/cache/publish images only after that decision.
7. Pin a PostgreSQL image digest and periodically review runtime/action pins if the team needs stricter toolchain reproducibility. The current major PostgreSQL tag intentionally matches the existing Compose setup.

## References

- GitHub Actions workflow syntax: https://docs.github.com/en/actions/writing-workflows/workflow-syntax-for-github-actions
- GitHub Actions security: https://docs.github.com/en/actions/security-for-github-actions/security-guides/security-hardening-for-github-actions
- Official actions and pin sources: https://github.com/actions/checkout, https://github.com/actions/setup-node, https://github.com/actions/upload-artifact
- actionlint release/checksums: https://github.com/rhysd/actionlint/releases/tag/v1.7.12

These references support implementation practices; they are not evidence of a completed hosted run.
