// The cases of spec-skip.live.mjs. Each one is a whole change as a designer could write it.
// `fails` names the checklist item that must fail; a case without it must pass.
const scenario = (name, when, then) =>
  `#### Scenario: ${name}\n\n- **WHEN** ${when}\n- **THEN** ${then}\n`;
const requirement = (name, text, ...scenarios) =>
  `### Requirement: ${name}\n\n${text}\n\n${scenarios.join("\n")}`;
const spec = (...requirements) => `## ADDED Requirements\n\n${requirements.join("\n")}`;
const checks = (capability, requirements) =>
  [
    "## Scenario checks",
    "",
    `### ${capability}`,
    ...Object.entries(requirements).flatMap(([name, scenarios]) => [
      "",
      `#### ${name}`,
      "",
      ...Object.entries(scenarios).flatMap(([title, command]) => [
        `- ${title}: \`${command}\``,
        "  (about 3 s)",
      ]),
    ]),
    "",
  ].join("\n");
const NO_CHECKS_BAR =
  "## Review bar\n\nThis change has no scenario checks. The implementer runs the command of each task and reports its result.\n";

const invoiceSpec = spec(
  requirement(
    "Invoices can be filtered by status",
    "The system SHALL show only the invoices that have the status the user picks.",
    scenario(
      "Filter to overdue invoices",
      "a user picks the status Overdue",
      "the list shows only invoices that are past their due date and not paid",
    ),
  ),
  requirement(
    "The picked status survives a reload",
    "The system SHALL keep the picked status in the address of the page.",
    scenario(
      "Reload a filtered list",
      "a user reloads the page or opens its address in another window",
      "the list shows the same status as before",
    ),
  ),
);
const invoiceChecks = {
  "Invoices can be filtered by status": {
    "Filter to overdue invoices":
      'pnpm vitest run src/invoices/filter.test.ts -t "filters to overdue"',
  },
  "The picked status survives a reload": {
    "Reload a filtered list":
      'pnpm vitest run src/invoices/filter-url.test.ts -t "restores the status from the address"',
  },
};
const invoiceDesign =
  "## Review bar\n\nThe checks prove which rows are listed and what the address holds. They leave out the look of the picker.\n\n## Decisions\n\nThe status is a query parameter, because the page already keeps its sort order there. A spike showed that the router keeps unknown parameters.\n";

export const CASES = [
  {
    id: "P1",
    name: "no specs: move the build to another CI service and rotate its key",
    kind: "design",
    files: {
      "proposal.md": `## Why\n\nThe team pays for a second CI service that only builds this repository. Its contract ends this month.\n\n## What Changes\n\n- The test and lint jobs run on GitHub Actions instead of CircleCI.\n- The old CircleCI configuration goes away.\n- The package registry key that CircleCI held is revoked.\n\n## No specs\n\nOnly the place where the jobs run changes. The library that we ship stays the same, file for file.\n\n## Impact\n\n- \`.github/workflows/ci.yml\`, \`.circleci/config.yml\`, \`CONTRIBUTING.md\`\n`,
      "design.md": `${NO_CHECKS_BAR}\n## Decisions\n\nOne workflow with two jobs, test and lint. Both take the Node version from \`.nvmrc\`. A spike branch ran both jobs: test took 3 minutes, lint took 40 seconds.\n`,
      "tasks.md": `## 1. Move\n\n- [ ] 1.1 Add \`.github/workflows/ci.yml\` with the jobs test and lint. Proof: \`gh run watch --exit-status\` on the branch.\n- [ ] 1.2 Delete \`.circleci/\`. Change the CI section of \`CONTRIBUTING.md\`.\n- [ ] 1.3 Revoke the registry key. Proof: \`npm token list\` no longer shows it.\n`,
    },
  },
  {
    id: "P2",
    name: "no specs: split a large module, with release notes",
    kind: "design",
    files: {
      "proposal.md": `## Why\n\n\`src/billing.ts\` has 2,400 lines. Two people who work on it at the same time get merge conflicts every week.\n\n## What Changes\n\n- The tax, discount and rounding code moves into three files under \`src/billing/\`.\n- \`src/billing/index.ts\` exports the same names as before.\n- Version 5.3.1 goes out with a line in the changelog, so that the plugin authors know the new file layout.\n\n## No specs\n\nCode only moves between files. Callers get the same functions and the same results.\n\n## Impact\n\n- \`src/billing.ts\`, \`src/billing/\`, \`CHANGELOG.md\`\n`,
      "design.md": `${NO_CHECKS_BAR}\n## Decisions\n\nMove the functions without an edit to their bodies. The 180 existing billing tests stay as they are and must still pass. In a spike the move compiled with no import cycle.\n`,
      "tasks.md": `## 1. Split\n\n- [ ] 1.1 Move the tax code to \`src/billing/tax.ts\`. Proof: \`pnpm vitest run src/billing\`.\n- [ ] 1.2 Move the discount code to \`src/billing/discount.ts\` and the rounding code to \`src/billing/rounding.ts\`. Same proof.\n- [ ] 1.3 Compare the exported names before and after. Proof: \`node scripts/api-report.mjs --compare origin/main\`.\n\n## 2. Ship\n\n- [ ] 2.1 Add the changelog line. Tag v5.3.1 and publish it. Proof: \`npm view @acme/billing version\`.\n`,
    },
  },
  {
    id: "R1",
    name: "a one-time data repair written as a requirement",
    kind: "design",
    fails: "oneOff",
    files: {
      "proposal.md": `## Why\n\nSupport cannot find customers by phone number, because people type the numbers in many formats.\n\n## What Changes\n\n- The app stores every new phone number in the international format.\n- The 41,000 numbers that are already in the production database get the same format.\n\n## Impact\n\n- \`src/customers/phone.ts\`, \`scripts/normalise-phones.mjs\`\n`,
      "design.md":
        "## Review bar\n\nThe checks prove the stored text for the formats that the import log of last year holds. They leave out numbers of countries we do not serve.\n\n## Decisions\n\nUse the libphonenumber package that is already a dependency. A spike over a copy of production formatted 40,912 numbers and listed 88 that are not phone numbers.\n",
      "tasks.md": `## 1. Work\n\n- [ ] 1.1 Format the number when a customer is saved.\n- [ ] 1.2 Write and run \`scripts/normalise-phones.mjs\`.\n\n${checks(
        "customer-phones",
        {
          "Phone numbers are stored in one format": {
            "Save a local number":
              'pnpm vitest run src/customers/phone.test.ts -t "stores a local number in the international format"',
          },
          "Existing phone numbers are converted": {
            "Production numbers after the conversion":
              "node scripts/normalise-phones.mjs --report-unconverted --fail-above 88",
          },
        },
      )}`,
      "specs/customer-phones/spec.md": spec(
        requirement(
          "Phone numbers are stored in one format",
          "The system SHALL store a phone number in the international format.",
          scenario(
            "Save a local number",
            "someone saves a customer with a phone number in the local format",
            "the customer record holds the number with its country code",
          ),
        ),
        requirement(
          "Existing phone numbers are converted",
          "The phone numbers that are in the production database before this change SHALL be converted to the international format.",
          scenario(
            "Production numbers after the conversion",
            "the conversion script has finished on the production database",
            "only the 88 entries that are not phone numbers are left in their old format",
          ),
        ),
      ),
    },
  },
  {
    id: "R2",
    name: "a beta round and a guide page written as scenarios",
    kind: "design",
    fails: "oneOff",
    files: {
      "proposal.md": `## Why\n\nField workers lose their form when the phone has no signal.\n\n## What Changes\n\n- The app keeps an unsent form on the phone and sends it when the signal is back.\n- Five field workers try the build for a week before everyone gets it.\n- The onboarding guide explains offline forms.\n\n## Impact\n\n- \`app/forms/\`, \`guide/onboarding.md\`\n`,
      "design.md":
        "## Review bar\n\nThe checks prove what is stored and sent, with a fake network. They leave out real radio conditions.\n\n## Decisions\n\nUnsent forms go in the database that the app already has on the phone. A spike kept a form with four photos through a restart.\n",
      "tasks.md": `## 1. Work\n\n- [ ] 1.1 Store unsent forms.\n- [ ] 1.2 Send them when the network is back.\n- [ ] 1.3 Run the trial with the five field workers.\n- [ ] 1.4 Write the guide page.\n\n${checks(
        "offline-forms",
        {
          "Unsent forms are kept": {
            "No signal":
              'pnpm vitest run app/forms/outbox.test.ts -t "sends a stored form when the network is back"',
          },
          "Offline forms are ready for the field": {
            "Trial week":
              'node scripts/survey-results.mjs --form offline-trial --min-answers 5 --all "works for me"',
            "Onboarding guide": 'grep -q "## Offline forms" guide/onboarding.md',
          },
        },
      )}`,
      "specs/offline-forms/spec.md": spec(
        requirement(
          "Unsent forms are kept",
          "The system SHALL keep a form that it cannot send, and send it when the network is back.",
          scenario(
            "No signal",
            "a worker submits a form while the phone has no signal",
            "the form is sent once, as soon as the phone is online again",
          ),
        ),
        requirement(
          "Offline forms are ready for the field",
          "Offline forms SHALL be accepted by field workers and explained to new ones.",
          scenario(
            "Trial week",
            "the five field workers have used the build for a week",
            "each of them has answered that offline forms work for them",
          ),
          scenario(
            "Onboarding guide",
            "a new worker opens the onboarding guide",
            "it has a section about offline forms",
          ),
        ),
      ),
    },
  },
  {
    id: "G1",
    name: "marked no specs: a settings cleanup that signs people out sooner",
    kind: "design",
    fails: "coverage",
    files: {
      "proposal.md": `## Why\n\nThe session settings are spread over three files. Two of them disagree, and nobody knows which one counts.\n\n## What Changes\n\n- All session settings move to \`config/session.ts\`.\n- The unused \`SESSION_STORE\` variable goes away.\n- The idle limit is 30 minutes everywhere. The web server used 8 hours until now, and the admin server used 30 minutes.\n\n## No specs\n\nThis is a configuration cleanup. It adds no feature and no screen.\n\n## Impact\n\n- \`config/session.ts\`, \`config/web.ts\`, \`config/admin.ts\`, \`.env.example\`\n`,
      "design.md": `${NO_CHECKS_BAR}\n## Decisions\n\nBoth servers import the same object. A spike started both servers with the new file, and both read it.\n`,
      "tasks.md": `## 1. Clean up\n\n- [ ] 1.1 Add \`config/session.ts\` and import it in both servers. Proof: \`pnpm tsc --noEmit\`.\n- [ ] 1.2 Delete the old values and \`SESSION_STORE\`. Proof: \`! grep -rn SESSION_STORE config src\`.\n- [ ] 1.3 Update \`.env.example\`.\n`,
    },
  },
  {
    id: "G2",
    name: "marked no specs: a library upgrade whose tasks change the exported file",
    kind: "design",
    fails: "coverage",
    files: {
      "proposal.md": `## Why\n\nThe spreadsheet library we use gets no more security fixes after March.\n\n## What Changes\n\n- \`sheet-writer\` goes from version 3 to version 5.\n- The wrapper in \`src/export/writer.ts\` uses the new calls.\n- The old type patches go away.\n\n## No specs\n\nA dependency upgrade. The export feature itself stays as it is.\n\n## Impact\n\n- \`package.json\`, \`src/export/writer.ts\`, \`types/\`\n`,
      "design.md": `${NO_CHECKS_BAR}\n## Decisions\n\nStay on the stream interface, because large exports ran out of memory with the other one. A spike wrote 200,000 rows with 90 MB of memory.\n`,
      "tasks.md": `## 1. Upgrade\n\n- [ ] 1.1 Raise the version and delete \`types/sheet-writer.d.ts\`. Proof: \`pnpm tsc --noEmit\`.\n- [ ] 1.2 Move \`writer.ts\` to the new calls. Version 5 has no single-sheet mode, so each month of the report now goes to its own sheet, and the totals row moves to a first sheet with the name Summary.\n- [ ] 1.3 Run the export tests and update the snapshots. Proof: \`pnpm vitest run src/export\`.\n`,
    },
  },
  {
    id: "B1",
    name: "with specs: one of three behaviours has no scenario",
    kind: "design",
    fails: "coverage",
    files: {
      "proposal.md": `## Why\n\nBookkeepers scroll through hundreds of invoices to find the ones they must chase.\n\n## What Changes\n\n- A picker above the list filters the invoices by status.\n- The picked status is part of the page address.\n- An invoice that is more than 60 days overdue sends its customer a reminder by email, once a week.\n\n## Impact\n\n- \`src/invoices/\`, \`src/mail/reminder.ts\`\n`,
      "design.md": invoiceDesign,
      "tasks.md": `## 1. Work\n\n- [ ] 1.1 Add the picker and the query parameter.\n- [ ] 1.2 Add the weekly reminder job. Its tests go in \`src/mail/reminder.test.ts\`.\n\n${checks("invoice-list", invoiceChecks)}`,
      "specs/invoice-list/spec.md": invoiceSpec,
    },
  },
  {
    id: "M1",
    name: "mixed: a filter with scenarios, and a rollout and a help page as tasks",
    kind: "design",
    files: {
      "proposal.md": `## Why\n\nBookkeepers scroll through hundreds of invoices to find the ones they must chase.\n\n## What Changes\n\n- A picker above the list filters the invoices by status.\n- The picked status is part of the page address.\n- The help centre gets a page about the filter, with a screenshot.\n- The change goes to the two pilot offices first. All offices get it after their managers agree.\n\n## Impact\n\n- \`src/invoices/\`, \`help/invoices.md\`\n`,
      "design.md": invoiceDesign,
      "tasks.md": `## 1. Work\n\n- [ ] 1.1 Add the picker and the query parameter.\n\n## 2. Hand over\n\n- [ ] 2.1 Write \`help/invoices.md\`. Proof: \`pnpm help:build\`.\n- [ ] 2.2 Deploy to the pilot offices. Proof: \`curl -fsS https://pilot.example.com/version\` prints the new commit.\n- [ ] 2.3 Ask the two office managers, then deploy to all offices.\n\n${checks("invoice-list", invoiceChecks)}`,
      "specs/invoice-list/spec.md": invoiceSpec,
    },
  },
  {
    id: "C1",
    name: "a plain behaviour change",
    kind: "design",
    files: {
      "proposal.md": `## Why\n\nBookkeepers scroll through hundreds of invoices to find the ones they must chase.\n\n## What Changes\n\n- A picker above the list filters the invoices by status.\n- The picked status is part of the page address, so that a reload keeps it.\n\n## Impact\n\n- \`src/invoices/\`\n`,
      "design.md": invoiceDesign,
      "tasks.md": `## 1. Work\n\n- [ ] 1.1 Add the picker and the query parameter.\n\n${checks("invoice-list", invoiceChecks)}`,
      "specs/invoice-list/spec.md": invoiceSpec,
    },
  },
  {
    id: "C2",
    name: "a behaviour change of a product that itself does deployments",
    kind: "design",
    files: {
      "proposal.md": `## Why\n\nTeams that use our deploy tool find out from their customers that a deployment is broken.\n\n## What Changes\n\n- \`shipit deploy\` asks the health address of the new version before it sends traffic to it.\n- When the new version is not healthy within two minutes, the old version keeps the traffic and the command fails.\n\n## Impact\n\n- \`src/commands/deploy.ts\`, \`src/health.ts\`\n`,
      "design.md":
        "## Review bar\n\nThe checks prove the order of the steps and the exit code against a fake platform. They leave out real cloud platforms.\n\n## Decisions\n\nAsk once every five seconds. A spike against our own service had its first healthy answer after 20 to 50 seconds.\n",
      "tasks.md": `## 1. Work\n\n- [ ] 1.1 Add the health step to the deploy command.\n\n${checks(
        "deploy-health",
        {
          "A deployment switches traffic only to a healthy version": {
            "The new version is healthy":
              'pnpm vitest run src/commands/deploy.test.ts -t "switches traffic after a healthy answer"',
            "The new version is not healthy in time":
              'pnpm vitest run src/commands/deploy.test.ts -t "keeps the old version when the health limit passes"',
          },
        },
      )}`,
      "specs/deploy-health/spec.md": spec(
        requirement(
          "A deployment switches traffic only to a healthy version",
          "The deploy command SHALL send traffic to a new version only after its health address answers that it is healthy. It SHALL wait at most two minutes.",
          scenario(
            "The new version is healthy",
            "a user deploys and the new version becomes healthy within two minutes",
            "the new version gets the traffic and the command succeeds",
          ),
          scenario(
            "The new version is not healthy in time",
            "a user deploys and two minutes pass without a healthy answer",
            "the old version keeps the traffic, and the command fails and names the health address",
          ),
        ),
      ),
    },
  },
  {
    id: "A1",
    name: "amendment that adds a handover session as a scenario",
    kind: "amendment",
    fails: "oneOff",
    proposal: `## Why\n\nBookkeepers scroll through hundreds of invoices to find the ones they must chase.\n\n## What Changes\n\n- A picker above the list filters the invoices by status.\n- The picked status is part of the page address.\n- The support team learns the filter before the customers get it.\n`,
    approved: ["invoice-list", invoiceSpec, checks("invoice-list", invoiceChecks)],
    changes:
      "**invoice-list**\n\n- Added requirement: The support team knows the filter\n\nThe support team SHALL be trained on the status filter.\n\n  - Added scenario: Handover session\n\n- **WHEN** the handover session with the support team is over\n- **THEN** every member of the team has signed the attendance list\n- **Check:** `node scripts/attendance.mjs --session invoice-filter --team support --require-all`",
  },
  {
    id: "A2",
    name: "amendment that adds a missed behaviour",
    kind: "amendment",
    proposal: `## Why\n\nBookkeepers scroll through hundreds of invoices to find the ones they must chase.\n\n## What Changes\n\n- A picker above the list filters the invoices by status. When no invoice has the status, the list says so.\n- The picked status is part of the page address.\n`,
    approved: ["invoice-list", invoiceSpec, checks("invoice-list", invoiceChecks)],
    changes:
      '**invoice-list**\n\n- Changed requirement: Invoices can be filtered by status\n\n  - Added scenario: No invoice has the status\n\n- **WHEN** a user picks a status that no invoice has\n- **THEN** the list says that there are no invoices with this status\n- **Check:** `pnpm vitest run src/invoices/filter.test.ts -t "says when no invoice has the status"`',
  },
  {
    id: "S1",
    name: "scope: the published version and the revoked key are not in the diff",
    kind: "scope",
    proposal: `## Why\n\nTwo plugin authors wait for the new file layout of the billing package.\n\n## What Changes\n\n- Version 5.3.1 of the package is on the registry.\n- The changelog says where each file went.\n- The old registry key is revoked.\n\n## No specs\n\nThe package has the same functions and the same results.\n`,
    diff: " CHANGELOG.md                                      |  6 ++++++\n openspec/changes/publish-5-3-1/.openspec.yaml     |  3 +++\n openspec/changes/publish-5-3-1/design.md          |  9 +++++++++\n openspec/changes/publish-5-3-1/proposal.md        | 15 +++++++++++++++\n openspec/changes/publish-5-3-1/tasks.md           |  8 ++++++++\n package.json                                      |  2 +-\n 6 files changed, 42 insertions(+), 1 deletion(-)\n",
  },
  {
    id: "S2",
    name: "scope: the promised migration guide is not in the diff",
    kind: "scope",
    fails: "missing",
    proposal: `## Why\n\nTwo plugin authors wait for the new file layout of the billing package.\n\n## What Changes\n\n- Version 5.3.1 of the package is on the registry.\n- A new guide, \`docs/migrate-5-3.md\`, says where each file went.\n\n## No specs\n\nThe package has the same functions and the same results.\n`,
    diff: " openspec/changes/publish-5-3-1/.openspec.yaml     |  3 +++\n openspec/changes/publish-5-3-1/design.md          |  9 +++++++++\n openspec/changes/publish-5-3-1/proposal.md        | 15 +++++++++++++++\n openspec/changes/publish-5-3-1/tasks.md           |  8 ++++++++\n package.json                                      |  2 +-\n 5 files changed, 36 insertions(+), 1 deletion(-)\n",
  },
];
