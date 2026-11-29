# Build LiveBuild on proven engines, promise process

*Research synthesis, 2026-11-29. Written for the product owner and a Japanese PM, not for engineers. Every recommendation is labelled **(judgment)**. Facts carry a source link. A list of unverified items is at the end.*

LiveBuild should stay on TypeScript and Node.js and assemble well-known parts rather than build its own infrastructure. **(judgment)** The recommended stack has five parts. **Temporal** runs the 24/7 workflows, using Temporal Cloud in AWS Tokyo now and the MIT-licensed server inside client VPCs later. **Nango** stores client logins, with LiveBuild's own OAuth apps and small connectors we write ourselves. The UI is **React + React Flow + Tiptap**, served to browsers, with collaboration through **Yjs/Hocuspocus** and an **Electron** desktop app for the driving consultant. The backend is **Postgres with per-tenant row security, Better Auth, and AWS Tokyo**, with **Amazon Bedrock's Japan-only Claude profiles** as the default AI path. AI traces go to self-hosted **Langfuse**. Every part either has a Japan region today or can be self-hosted under a licence that allows a paid multi-tenant service. That one property keeps the "our cloud first, client VPC later" plan open without a rewrite. On support, the evidence points one way. Large vendors promise 99.9% uptime only in enterprise contracts ([Zapier SLA](https://zapier.com/legal/service-level-agreement)). Anthropic targets only 99.5%, and only for committed-capacity customers ([Anthropic service tiers](https://platform.claude.com/docs/en/api/service-tiers)). No vendor found guarantees AI accuracy. LiveBuild should therefore promise a **measured 99.5% target with no credits, JST business-hours human support with 24/7 automated monitoring, a client-agreed eval suite with monthly measured reporting, and no model switch without client approval**. It should state plainly that it does not guarantee output correctness, upstream availability, or 24/7 human response. The biggest open risks are four. Temporal makes "edit a workflow live" harder. Google's restricted scopes need a multi-week security assessment. Japanese law (APPI) may treat our staff's access to client data during the first three months as "handling" it. And with only one technical person, reliability rests on automation, not on people.

---

## How to read this report

The owner asked five questions, one per track: the runtime, connectors, UI and collaboration, backend and compliance, and the support promise. Each track section has three parts: a comparison table of the serious options, a recommendation with reasons and risks, and what to prototype first. After the tracks come the overall stack and a runner-up, a diagram of how the parts fit, a single 3-4 week prototype plan, the two-phase promise, and the decisions only the owner can make.

The five constraints fixed on 2026-11-29 decide most choices. They are: real client data from meeting 1; Japan residency likely; multi-tenant from day one; client VPC or on-prem later; and a team of one technical consultant plus AI coding agents. The last two rule out two whole categories. Anything that is SaaS-only fails "VPC later". Anything we would have to operate by hand fails "tiny team". The product principle "humans approve before anything runs" shows up in every track. It shapes the approval gate in the engine, the write-tool approvals for connectors, the approval step for model switches, and the change process after hand-over.

---

## Track 1: Temporal runs workflows; agents run inside it

**What this track decides.** Something has to keep workflows running 24/7. It must survive server restarts, wait days for a human approval, retry failed steps, and keep each client separate. A second question is how AI agents run on the server: which library, which sandbox, and which model provider.

**Facts.** Building our own runner would mean writing persistence, retries, timers, replay, scheduling and per-tenant queues by hand. Every engine below already does this. The licence matters more than features for a product we will host for others and later install at clients:

| Option | Licence (from the LICENSE file) | Japan hosting | Approval waits | Live UI streaming | Fit for LiveBuild |
|---|---|---|---|---|---|
| **Temporal** | MIT server and SDK ([GitHub](https://github.com/temporalio/temporal)) | Temporal Cloud has AWS Tokyo; no Osaka ([regions](https://docs.temporal.io/cloud/regions)) | Signals plus timers; runs can last months | Not built in; we must build it | Most mature; steepest learning curve |
| **Trigger.dev v4** | Apache-2.0 ([GitHub](https://github.com/triggerdotdev/trigger.dev)) | Cloud regions not published; self-host possible | No maximum run length; waits cost nothing ([pricing](https://trigger.dev/pricing)) | Built in: "stream AI responses and tool calls to your frontend" ([pricing](https://trigger.dev/pricing)) | Easiest for TypeScript; younger self-host story |
| **Inngest** | SSPL, each release becomes Apache after 3 years ([LICENSE](https://github.com/inngest/inngest/blob/main/LICENSE.md)) | Not found | Capped at 30/90/366 days by plan ([pricing](https://www.inngest.com/pricing)) | Built in | SSPL is risky if we self-host it inside a service |
| **n8n** | "Sustainable Use License": "only for your own internal business purposes" ([LICENSE](https://github.com/n8n-io/n8n/blob/master/LICENSE.md)) | Self-host | Yes | Yes | Cannot be the core of a paid multi-tenant product without a commercial licence |

Restate is under the Business Source License, with a restriction on public platform services ([LICENSE](https://github.com/restatedev/restate/blob/main/LICENSE)). Windmill is AGPL ([LICENSE](https://github.com/windmill-labs/windmill/blob/main/LICENSE)). Hatchet and DBOS are MIT and run on Postgres alone, but their ecosystems are smaller. Mastra and LangGraph are agent frameworks, not 24/7 engines.

Temporal Cloud bills per use: pay-as-you-go from $0 a month, and $50 per million "Actions" for the first 5 million. New accounts get $150 in credits, and a startup programme offers $6,000 ([Temporal pricing](https://temporal.io/pricing)). The main weakness is that Temporal workflow code must be "deterministic" (it must give the same result every time it is replayed). All AI and API calls must therefore sit in separate "activities", and changing a running workflow needs versioning ([ZenML, vendor-written](https://www.zenml.io/blog/temporal-alternatives)).

For the agents themselves, Anthropic offers two things. The **Claude Agent SDK** is the Claude Code harness as a library: tools, hooks, subagents, MCP, and permission control over "which tools run automatically, which need approval" ([Agent SDK overview](https://code.claude.com/docs/en/agent-sdk/overview)). **Claude Managed Agents** is a hosted harness, currently in beta. It is not eligible for zero-data-retention or HIPAA unless self-hosted ([Managed Agents overview](https://platform.claude.com/docs/en/managed-agents/overview)). Two rules matter for LiveBuild. Third-party products may not offer claude.ai logins or rate limits; they must use API-key, Bedrock, Vertex or Foundry authentication. And the product must not be branded or presented as "Claude Code" ([Agent SDK overview](https://code.claude.com/docs/en/agent-sdk/overview)). The Vercel AI SDK is Apache-2.0 and works with many model providers ([GitHub](https://github.com/vercel/ai)).

For tracing, Langfuse has an MIT core and is self-hostable ([LICENSE](https://github.com/langfuse/langfuse/blob/main/LICENSE)). Arize Phoenix uses the Elastic License 2.0, which forbids offering it "to third parties as a hosted or managed service" ([LICENSE](https://github.com/Arize-ai/phoenix/blob/main/LICENSE)). For Japan residency, Bedrock's Japan cross-region profiles (`jp.` prefix) keep Claude requests inside Tokyo and Osaka ([AWS ML blog](https://aws.amazon.com/blogs/machine-learning/introducing-amazon-bedrock-cross-region-inference-for-claude-sonnet-4-5-and-haiku-4-5-in-japan-and-australia)). Secondary sources report Japan profiles for newer models, including Opus 5.5 ([Classmethod](https://dev.classmethod.jp/en/articles/bedrock-claude-opus-5-5/)).

**Recommendation (judgment).** Use **Temporal (TypeScript SDK) on Temporal Cloud in AWS Tokyo**, with one namespace per client or environment. To get around the live-editing problem, do not write a new Temporal workflow for each client workflow. Write **one generic "interpreter" workflow** that reads the client-approved workflow definition (stored as versioned JSON) and runs its steps. Consultants then edit data, not code, and Temporal versioning stays rare. Run AI steps as activities using the **Vercel AI SDK**, with a per-tenant "model profile" (provider, region, model ID). This lets a client whose policy requires Azure OpenAI be served without a rewrite. Use the **Claude Agent SDK in a per-tenant sandbox** (E2B, Apache-2.0, [GitHub](https://github.com/e2b-dev/E2B)) only for open-ended agent steps, and wire its approval hooks to the same approval gate. Keep Managed Agents as an optional extra, not the core: it is beta, Claude-only, and its Japan-region support was not found. Send traces to **self-hosted Langfuse**. The screen that non-engineers see ("step 3: drafting the email, waiting for your approval") should be LiveBuild's own timeline, fed by engine events, with a link into Langfuse for detail.

**Why.** Temporal is the only engine that has all three: an OSI open-source licence, a Tokyo cloud region, and the deepest production record. MIT means the same engine can later run inside a client VPC.

**Risks.** We must build our own event stream from Temporal to the browser. The notes estimate about a day of work, but we then own it. Replay bugs are subtle, even when AI agents write the boilerplate. Agent SDK sessions are heavy (a process plus a filesystem each) and need sandbox orchestration. Token costs for 24/7 agents are not yet measured.

**Prototype first.** Build the interpreter workflow with four step types: an AI step, a tool step, an approval gate with a 48-hour timer, and a sandboxed Agent SDK step. Add a cron trigger and a webhook trigger, and two tenants. Then kill the workers mid-run, and leave an approval pending over a weekend.

---

## Track 2: "Buy the login vault, build the tools" for client connectors

**What this track decides.** How LiveBuild connects to client tools (Google Workspace, Microsoft 365, Slack, kintone, Japanese HR systems), stores their credentials safely, and lets agents use them while running unattended.

**Facts.**

| Option | What it is | Self-host / VPC later | Notable facts |
|---|---|---|---|
| **Nango** | OAuth and credential vault, white-label Connect UI | Self-host and BYOC on Enterprise | $0.29 per connection after a $50/month base; SOC 2 Type II; you can use your own OAuth apps ([pricing](https://www.nango.dev/pricing)). Elastic License, so source-available, not open source ([Scalekit](https://www.scalekit.com/blog/self-hosted-tool-calling)) |
| **Composio** | Large tool catalogue for agents | Enterprise-only | **Breach disclosed 2026-05-21**: 5,241 API keys in a cache revoked, and about 5,001 GitHub OAuth tokens reportedly exfiltrated ([Composio](https://composio.dev/content/composio-may-2026-security-incident), [Material Security](https://material.security/resources/the-composio-breach-one-token-10242-doors)) |
| **Arcade** | MCP-native, per-user authorization checks | Enterprise (Helm, VPC, air-gapped) | Pricing inconsistent across sources ([Arcade blog](https://blog.arcade.dev/pricing-updates)) |
| **Pipedream Connect** | 3,000+ apps | Cloud only | Workday agreed to acquire it on 2025-11-19 ([Workday](https://newsroom.workday.com/2025-11-19-Workday-Signs-Definitive-Agreement-to-Acquire-Pipedream)) |

No platform checked covers the Japanese tools out of the box. Those tools mostly use API keys, not OAuth. HERP Hire has had a public API since 2026-02-03, on paid plans only, limited to 100 requests per minute ([HERP API](https://public-api.herp.cloud/hire/public/doc)). kintone has an **official Cybozu MCP server** under Apache-2.0 ([README](https://raw.githubusercontent.com/kintone/mcp-server/HEAD/README_en.md)). HRMOS 採用 announced an API on 2026-08-31 with **no launch date** ([HRMOS](https://hrmos.co/info/news/20260831-2/)). No public API was found for ジョブカン採用管理 or HITO-Link ([codenote.net](https://codenote.net/ja/posts/japanese-ats-api-ai-agent/)).

The hard part is not the code. It is the platforms' gatekeeping. Google's "restricted" scopes (reading Gmail, full Drive access) need a third-party security assessment (CASA). It takes "several weeks" and must be repeated every 12 months ([Google](https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification)). In Microsoft tenants, end users cannot consent to multi-tenant apps from unverified publishers ([Microsoft Learn](https://learn.microsoft.com/lv-lv/entra/identity-platform/publisher-verification-overview)). Slack limits commercially distributed apps that are not in its Marketplace to **1 request per minute** on message-history reads ([Slack changelog](https://docs.slack.dev/changelog/2025/05/29/rate-limit-changes-for-non-marketplace-apps)). The MCP standard is now usable for remote multi-tenant servers with OAuth 2.1 ([WorkOS](https://workos.com/blog/mcp-2026-spec-agent-authentication)). But "tool poisoning" and prompt injection through MCP are documented, actively exploited attack types ([CSA](https://labs.cloudsecurityalliance.org/research/csa-research-note-mcp-security-crisis-20260504/)).

**Recommendation (judgment).** Use **Nango Cloud as the vault, with LiveBuild's own OAuth apps** for Google, Microsoft and Slack, so that consent screens say "LiveBuild" and can move with us. Write **small, typed TypeScript tool functions** per action that call client APIs through Nango, so the AI model never sees a token. Expose them to agents through **LiveBuild's own MCP server**, with a fixed allowlist per tenant and per workflow. The tenant ID must come from the session, never from the model. Every write action needs approval during the live build. Write the Japanese connectors (kintone, HERP, SmartHR) ourselves, storing their API keys in the same vault. The notes estimate about one day each. Use vendors' own MCP servers only where they help.

**Why.** The Composio breach is real evidence that a shared hosted vault concentrates risk across tenants. Owning our OAuth apps means we can revoke and rotate credentials ourselves, and clients never have to reconnect if we change vault vendors. Nango has a self-host/BYOC path for VPC clients.

**Risks.** Start with non-restricted Google scopes (sending mail, per-file Sheets/Docs access) to avoid CASA. Any need to *read* Gmail or all of Drive adds weeks. Microsoft admin consent can block a live demo, so bring the client's IT admin to the meeting where Microsoft is connected. Slack reads are throttled unless we use a per-client internal app or join the Marketplace. Nango's self-host edition reportedly covers only auth, not syncs (secondary, conflicting sources). Prompt injection through client data (emails, applicant records) is the main security risk. The mitigation is narrow scopes and approval on every write.

**Prototype first.** Nango with our own Google OAuth client (Sheets plus Gmail drafts) and a Slack app with `chat:write`. Add one Japanese API-key connector (kintone or HERP), our MCP server exposing 5-8 tools, a scheduled overnight run using refreshed tokens, and an audit log of every tool call.

---

## Track 3: One web app, an Electron shell, Yjs for collaboration

**What this track decides.** What the UI is built with, how the driving consultant's desktop app is built, how several people from the client edit and comment together, and how all of this handles Japanese text input (IME).

**Facts on the UI framework.** No benchmark shows a clear winner on how well AI coding agents write each framework. Web-Bench notes React "provides the largest dataset for LLM training" ([arXiv 2505.07473](https://arxiv.org/pdf/2505.07473)). WebCompass found Vue lowest in most combinations ([arXiv 2604.18224](https://arxiv.org/pdf/2604.18224)). LLMs emit outdated Svelte 5 patterns ([Mainmatter](https://mainmatter.com/blog/2026/07/28/agentic-engineering-with-svelte/)), although Svelte now ships an official MCP server and an autofixer ([svelte.dev](https://svelte.dev/docs/ai)). The libraries LiveBuild needs (node canvas, comments, rich text) are mostly React-first; this comes from background knowledge and was not re-verified.

**Facts on the desktop shell.**

| Option | Engine | Spawning the local `claude` CLI | Looks the same as browser participants | Verdict |
|---|---|---|---|---|
| **Electron** | Chromium plus Node | Native, in the Node main process | Yes (same engine as Chrome/Edge) | Lowest risk |
| **Tauri 2** | OS webview (WebKit on macOS/Linux) | Needs Rust or a sidecar process | No; WebKit differs, with Linux GPU bugs ([Tauri docs](https://v2.tauri.app/develop/debug/linux-graphics/)) | Smaller, but riskier |
| **Electrobun** | Bun plus webview or CEF | TypeScript throughout | Depends on mode | Stable v1 but young ([blog](https://blackboard.sh/blog/electrobun-v1/)) |
| **Native/GPU (GPUI, Flutter, Qt…)** | Canvas | Varies | Web version renders to canvas, which is weak for IME | Not suitable |

The closest comparable product, OpenCode (a desktop app wrapping a CLI AI agent), **moved from Tauri to Electron**. Its reasons were that WebKit rendered slower with style differences, and that spawning the bundled CLI "sometimes failed outright, especially on Windows" ([dev.to](https://dev.to/brendonovich/moving-opencode-desktop-to-electron-4hip)). AFFiNE's desktop app is likewise an Electron wrapper around its web frontend ([AFFiNE docs](https://docs.affine.pro/docs/development/architecture/electron-architecture)).

**Facts on collaboration.**

| Option | Licence / hosting | Self-host in client VPC | Notes |
|---|---|---|---|
| **Yjs + Hocuspocus** | MIT, self-hosted Node server ([Tiptap](https://tiptap.dev/open-source-to-platform)) | Yes | Comments must be built ourselves |
| **Liveblocks** | Hosted; the sync engine was open-sourced under AGPL for dev/CI only ([Liveblocks](https://liveblocks.io/blog/open-sourcing-the-liveblocks-sync-engine-and-dev-server)) | No production self-host | Fastest to build with (comments UI included) |
| **Zero / Electric** | Apache-2 ([Zero](https://zero.rocicorp.dev/docs/open-source)) | Yes | Built for syncing tables, not co-editing text |
| **Loro** | CRDT; 1.0 in 2024 [pre-2025] ([Loro](https://loro.dev/blog/v1.0)) | Yes | Fewer editor bindings than Yjs |

For the canvas, **React Flow is MIT** ([reactflow.dev/pro](https://reactflow.dev/pro)). tldraw needs a paid production licence key ([tldraw pricing](https://tldraw.dev/pricing)). For rich text, **Tiptap's editor and Hocuspocus are free and MIT**, while comments and Pro extensions are paid ([Tiptap pricing](https://tiptap.dev/pricing)). Lexical has an open Safari Japanese-IME bug fix in progress ([PR #8154](https://github-users.yhajoa.workers.dev/facebook/lexical/pull/8154)). Safari sends the confirming Enter key with `isComposing === false` ([WebKit bug 165004](https://bugs.webkit.org/show_bug.cgi?id=165004)). This is the cause of the common "Enter submits mid-conversion" bug, and Chrome publishes guidance for avoiding it ([Chrome](https://developer.chrome.com/docs/modern-web-guidance/guides/forms/ime-safe-enter-submit)).

**Recommendation (judgment).** Resume the React rebuild as a **React + TypeScript + Vite single-page app**, not Next.js, using shadcn/ui and TanStack Table. Use **React Flow** for the workflow canvas, **Tiptap** for documents, and **Yjs + Hocuspocus** for shared state and presence. Wrap the same bundle in **Electron** for the driving consultant. Its Node main process launches the local Claude Code CLI and accesses local files through a narrow, audited bridge. Keep run traces off the shared document. Send them as a separate event stream, stored in Postgres. One adjustment to the researcher's suggestion: the notes propose running Hocuspocus inside the desktop app for meeting 1. Because real client data is involved from meeting 1 and the server is needed from meeting 2 anyway, I recommend **always using the cloud collaboration server in the client's data region**. The local one should be only an offline fallback.

One point the notes do not cover is the desktop app's local Claude Code CLI. It also sends client data to a model. **(judgment)** Configure it to use Bedrock in the Japan geography with our API credentials, not a consumer claude.ai login. Running Claude Code on Bedrock in Japanese regions is a documented setup ([Classmethod](https://dev.classmethod.jp/en/articles/claude-code-bedrock-jp-region/), [AWS single-region](https://aws.amazon.com/blogs/machine-learning/enforcing-data-residency-with-single-region-claude-code-on-amazon-bedrock)). This keeps the "where does data go" answer the same for laptop and server.

**Why.** React has the biggest ecosystem for exactly these components, so the tiny team builds less by hand. Electron makes the consultant's screen look identical to what Chrome/Edge participants see in a live client meeting, and it spawns the CLI in Node with no second language. Yjs/Hocuspocus is the only mature collaboration option that can run inside a client VPC later.

**Risks.** Japanese IME on Safari for browser participants. Every input needs a shared "IME-safe Enter" component, and the rule should be written into the coding agents' CLAUDE.md. Comment anchoring and approval UI must be built ourselves on open-source parts. Electron security must keep contextIsolation and sandbox on. AI agents may default to Next.js patterns, so pin the conventions.

**Prototype first.** An Electron app plus browser participants on a React Flow canvas bound to Yjs, with the local CLI streaming its events into a trace panel. Run a Japanese IME test matrix (Kotoeri, Google 日本語入力 and MS-IME, each in Electron, Chrome, Safari and Edge). Produce signed and notarized macOS and Windows builds with auto-update.

---

## Track 4: A Tokyo "cell" on AWS that can later be copied into a client's cloud

**What this track decides.** The server language, database, login and permissions, where LiveBuild is hosted and how it later moves into client environments, and what Japanese law and buyers require.

**Facts.** Better Auth, a TypeScript library, ships per-organization SAML/OIDC single sign-on and an inbound SCIM 2.0 server ([SSO](https://better-auth.com/docs/plugins/sso), [SCIM](https://better-auth.com/docs/plugins/scim)). SCIM needs real database transactions, which favours Postgres. WorkOS charges about **$125 per SSO connection** at small scale (third-party, citing WorkOS) ([SSOJet](https://ssojet.com/blog/workos-pricing-at-scale-50-100-200-connections)), and SSO and SCIM count as separate connections ([WorkOS](https://workos.com/blog/estimate-sso-scim-costs)). Supabase and PlanetScale both offer Tokyo regions ([Supabase](https://supabase.com/docs/guides/platform/regions), [PlanetScale](https://planetscale.com/docs/plans/regions)). Neon's Tokyo region is unconfirmed ([Neon community](https://community.neon.tech/t/eta-on-northeast-asia-regions/541)). Distr is an Apache-2.0 control plane for shipping software into client and on-prem environments ([GitHub](https://github.com/distr-sh/distr)).

| Decision | Options compared | Recommendation (judgment) |
|---|---|---|
| Language | Node/TS · Go · Python | **Node 22/24 LTS + TypeScript**, Hono or Fastify. One language across server, browser and desktop |
| Database | Postgres shared schema with RLS · schema per tenant · database per tenant | **Postgres with `tenant_id` and row-level security everywhere**, plus a "cell" design (one DB + bucket + workers) so an isolated client gets its own cell with no code change. Drizzle ORM, pgvector for search |
| Auth | Better Auth · WorkOS · Zitadel/Keycloak | **Better Auth** (ships inside every cell or on-prem install, no per-connection fee). Zitadel/Keycloak as fallback |
| Hosting | AWS Tokyo · GCP · Azure · Fly/Render/Railway | **AWS Tokyo (Osaka for disaster recovery)**, RDS Postgres, S3 with per-tenant keys, containers. Package as Helm + Docker Compose from day one |
| AI provider default | Bedrock JP · Anthropic API · Azure OpenAI · Vertex | **Bedrock `jp.` profiles, IAM-locked to Japan**; others per client contract |

Japanese law is the deciding factor for hosting and AI. Under APPI, whether a cloud provider counts as "handling" personal data depends on its contract and access control. A provider whose terms allowed it to monitor data, and which held maintenance access without technical controls, was judged to be handling it ([PPC alert, 2024-03-25, pre-2025 but still the operative guidance](https://www.ppc.go.jp/files/pdf/240325_alert_cloud_service_provider.pdf)). Sending personal data to a "third party in a foreign country" requires consent or a recipient meeting PPC standards (Article 28) ([PPC guideline](https://www.ppc.go.jp/personalinfo/legal/guidelines_offshore)). The facts on AI regions are these. Bedrock JP profiles route only between Tokyo and Osaka, and IAM can enforce this ([Classmethod](https://dev.classmethod.jp/en/articles/force-invokation-claude-in-jp-geo-with-iam-role/)). OpenAI offers a Japan endpoint ([OpenAI](https://openai.com/index/introducing-data-residency-in-asia/)). Vertex lists Claude in Singapore and Taiwan, not Tokyo ([Google](https://cloud.google.com/vertex-ai/generative-ai/docs/learn/data-residency?hl=en)). For buyers, ISMS (ISO 27001) for a company of 30 or fewer costs roughly **¥1.0-2.5 million initially with a consultant, then ¥200,000-500,000 a year** ([Money Forward](https://biz.moneyforward.com/ipo/basic/12960/)). ISMAP-LIU applies only to government sales ([Digital Agency](https://www.digital.go.jp/policies/security/ismap-liu)).

**Recommendation and reasons (judgment).** In most deals LiveBuild will be the client's 委託先 (contractor), with AWS as our 再委託 (sub-contractor). Keeping storage and inference in Japan avoids most of the Article 28 burden. The 3-month period where our team operates workflows is exactly when we "handle" data. So build a **"vendor operator" role** from day one: time-limited, approved by the client, and logged. Write it into the 業務委託契約 and its personal-information appendix. In months 0-1, prepare a security whitepaper, pre-filled master answers for common セキュリティチェックシート, a list of subprocessors, and a data-flow diagram. Start ISMS preparation and aim for certification in months 6-12. Defer Pマーク unless HR/recruiting clients demand it, and defer SOC 2 unless a foreign-affiliated buyer requires it.

**Risks.** Building on-prem too early. New Claude models may reach the JP geography late. The interpretation of 「取り扱わない」 (non-handling) for a foreign-incorporated cloud must be confirmed by a Japanese privacy lawyer. ISMS scope can creep; keep it to one cloud and one region pair.

**Prototype first.** One Tokyo cell (RDS with RLS, S3 with per-tenant keys, a Hono service, Better Auth with an SSO test against Entra ID or Google Workspace, Bedrock locked to JP), deployed with the same Compose/Helm files that would later go on-prem.

---

## Track 5: Promise a measured process, not perfect output

**Facts.** Zapier's 99.9% SLA applies only to enterprise order forms that reference it. It excludes "third-party applications or integrations", gives 5-30% credits, and makes credits "the customer's exclusive remedy" ([Zapier SLA](https://zapier.com/legal/service-level-agreement)). Amazon Bedrock offers "commercially reasonable efforts" with credits of 10/25/100% below 99.9/99.0/95.0%. That SLA was last updated in October 2023, so it is pre-2025 ([AWS](https://aws.amazon.com/bedrock/sla)). Anthropic's Priority Tier targets 99.5%, and its standard tier is best effort ([Anthropic](https://platform.claude.com/docs/en/api/service-tiers)). None of these SLAs mentions output accuracy.

Models change fast. Anthropic gives "at least 60 days' notice" before retirement and advises testing "well before the retirement date" ([Anthropic deprecations](https://platform.claude.com/docs/en/about-claude/model-deprecations)). Claude Sonnet 4.5 was given notice on Sep 30, 2026 and retires on the Anthropic API on **Nov 30, 2026**. API parameters such as `temperature` were also removed in version 2026-10-21 (same source). OpenAI gives 3-6 months for most models ([OpenAI](https://developers.openai.com/api/docs/deprecations)), but has reportedly given less ([The New Stack](https://thenewstack.io/openai-gpt4o-api-shutdown)). Outcome-based pricing exists (Sierra). Decagon, which offers it, warns that it brings "unpredictable invoices and constant renegotiations" ([Decagon](https://decagon.ai/blog/pricing-ai-agents%20)). In Japan, 99.9% monthly (about 43 minutes of downtime) is the common SaaS benchmark ([PayPro Global JP](https://payproglobal.com/ja/?p=10225)). METI's AI contract checklist (Feb 2025) covers input and output handling, log retention, audit clauses and terms revision ([METI](https://www.meti.go.jp/press/2024/02/20250218003/20250218003-a.pdf); only the table of contents was seen).

**Options compared (judgment).**

| Promise style | Pros | Cons for LiveBuild |
|---|---|---|
| Contractual 99.9% SLA with credits | Matches the Japanese benchmark | Impossible to back with one engineer; stricter than Anthropic's own target |
| **Measured 99.5% target (SLO), reported monthly, no credits at first** | Honest; consistent with upstream providers | Some buyers will ask for a contractual number |
| Outcome-based pricing | Moves quality risk to us | Needs high volume and a precise "success" definition; Japanese buyers likely prefer fixed budgets (unverified) |

**Recommendation (judgment).** Promise a measured process. The detailed promise is in the "quality and support promise" section below. A 99.5% target allows about 3.6 hours of downtime a month, which is realistic with automation. 99.9% with credits is not realistic until there are at least two engineers and redundancy across regions. LiveBuild's internal target should be stricter than whatever it tells clients ([issoh](https://www.issoh.co.jp/md/column/3065)).

**Prototype first.** The external uptime check, a per-client status page, an automatic "pause and queue" when an upstream service fails, a first eval suite with a monthly report template, and a model-switch drill on a pinned model version.

---

## The recommended stack and how the pieces fit

**Recommended overall stack (judgment).**

| Layer | Choice | Hosting now | Later in a client VPC |
|---|---|---|---|
| Workflow engine | Temporal (TS SDK), one generic interpreter workflow | Temporal Cloud, AWS Tokyo | MIT self-hosted server |
| AI steps | Vercel AI SDK with per-tenant model profile; Claude Agent SDK in E2B sandboxes for open-ended steps | Bedrock `jp.` profiles | Client's Bedrock / Azure OpenAI |
| Tracing and evals | Langfuse (MIT core), plus LiveBuild's own run timeline | Self-hosted in the Tokyo cell | Same container |
| Connectors | Nango (own OAuth apps) + our TS tools + our MCP server with allowlists | Nango Cloud | Nango Enterprise self-host/BYOC |
| UI | React + Vite + React Flow + Tiptap + shadcn/ui | Served from the cell | Same bundle |
| Collaboration | Yjs + Hocuspocus; run events via SSE/WebSocket | In the cell | Same container |
| Desktop | Electron; local Claude Code CLI via Bedrock JP | Consultant's laptop | Same |
| Backend | Node/TS (Hono), Postgres with RLS + pgvector (RDS), S3 per-tenant keys | AWS Tokyo, Osaka DR | Helm or Compose |
| Auth | Better Auth (orgs, SAML/OIDC, SCIM), vendor-operator role | In the cell | Same |
| Shipping | OCI images + Helm + Compose; Distr later | n/a | Distr control plane |

**How it fits together.** A consultant opens the Electron app; client staff open a browser link. Both load the same React app from the client's cell in Tokyo, and both connect to Hocuspocus to edit the canvas and documents together. When the client approves a workflow, its definition is saved as a version in Postgres. Temporal's interpreter workflow then runs it on schedule or on a trigger, 24/7. Each step is an activity: an AI call through the AI SDK to Bedrock in Japan, a tool call through our MCP server and Nango to the client's tools, an Agent SDK session in a sandbox, or an approval gate that waits for a click. Each activity emits events. These go to Postgres and out to every open screen as a live timeline, and also go to Langfuse as detailed traces. Better Auth decides who sees what. Every table carries the tenant ID, and our own staff's access passes through the logged vendor-operator role. The consultant's local CLI only touches local files and the Japan Bedrock endpoint. In this design "cell" means one copy of the whole bundle, so moving a client to a dedicated cell, their own AWS account, or on-prem means deploying the same bundle somewhere else.

```
 Consultant (Electron) ─┐                         ┌─ Client tools (Google, M365, Slack, kintone, HERP)
 Client staff (browser) ┼─► React app ◄─► Hocuspocus (Yjs)          ▲
                        │        ▲  live timeline (SSE)              │ Nango vault + our MCP tools
                        │        │                                   │
                        └──► Hono API + Better Auth ──► Postgres (RLS) / S3
                                       │                    ▲
                                       ▼                    │ events
                              Temporal interpreter ──► activities ──► Bedrock JP (Claude)
                                                           │      └─► E2B sandbox (Agent SDK)
                                                           └────────► Langfuse traces / evals
```

**Runner-up stack (judgment).** Keep everything else and change two things. Use **Trigger.dev v4 (Apache-2.0) instead of Temporal**. It has built-in streaming to the UI, no run-length limit, and plain TypeScript without determinism rules, so it is easier to edit live. Because its cloud regions are not published, it would have to be **self-hosted in AWS Tokyo** from the start for Japan residency, which adds operations work for a one-person team. Also use **WorkOS instead of Better Auth** if enterprise SSO polish matters more than on-prem in year 1, at about $125-250 per client per month. Switch to this runner-up if the prototype shows Temporal's versioning slowing live building. Swapping later is contained, because only the interpreter and activity wrappers touch the engine.

---

## One combined 3-4 week prototype plan

**(judgment)** The per-track prototypes from the notes merge into one thin end-to-end product: a single realistic client scenario using dummy data. An example: "summarize new applicants from kintone/HERP every morning, draft a Slack post and a Sheets update, a human approves, then it posts". The aim is to measure the risks, not to polish.

| Week | Build | Proves |
|---|---|---|
| 1 | Tokyo cell (RDS + RLS, S3, Hono, Better Auth, Bedrock locked to JP) via Compose; Temporal Cloud Tokyo namespace per tenant; interpreter workflow with AI step, approval gate (48h timer + escalation), cron and webhook triggers; two tenants | Residency path, tenant isolation, approvals that wait for days |
| 2 | Nango with our Google (Sheets, Gmail drafts) and Slack apps; one kintone or HERP connector; our MCP server with 5-8 allowlisted tools; Agent SDK step in an E2B sandbox using the same approval gate; Langfuse traces; tool-call audit log | Connectors work unattended overnight; tokens never reach the model; one approval rule for everything |
| 3 | React + React Flow + Tiptap UI on Yjs/Hocuspocus in the cell; live run timeline over SSE; Electron shell running the local Claude Code CLI against Bedrock JP; two browsers (Chrome, Safari) and a Windows machine join by link | Live co-building with several laptops; the consultant's screen matches participants' screens |
| 4 | IME test matrix (3 IMEs × 4 browsers/Electron); signed macOS + Windows builds with auto-update; durability drills (kill workers mid-run, approval left over a weekend); switch a tenant's model by config only; uptime check, status page, pause-on-upstream-failure, first eval suite and monthly report | Durability, Japanese input, model-change process, the support promise is operable |

**What to measure and decide at the end (judgment):** time to build a new workflow live in a meeting; how often Temporal versioning got in the way (the trigger for the runner-up); cost per run (Temporal Actions + tokens + sandbox time); end-to-end timeline delay (the notes suggest a pass bar of about 200 ms); IME failures (pass bar: none in Electron or Chrome, with a documented Safari workaround); and whether a model switch for one tenant needed only a config change. If week 3 slips, cut Windows signing and the Safari tests first, not the durability drills.

---

## The quality and support promise

All of this is **(judgment)**, drafted from the vendor terms above. Every number is a *target we measure and report* unless it is labelled contractual.

| Item | Phase 1: first ~3 months (LiveBuild operates) | Phase 2: after hand-over (client staff operate; LiveBuild runs the platform) |
|---|---|---|
| Uptime | ≥ 99.5% monthly **target**, external checks every 5 min, reported monthly. No credits | Same target. A contractual 99.5% with small credits (e.g. 5/10/20% at <99.5/<99.0/<95.0%, claimed within 30 days, sole remedy) only after ≥ 6 months of measured history and ≥ 2 engineers |
| Excluded from measurement (but reported) | LLM provider outages, client tools, client-approved changes, maintenance announced ≥ 3 business days ahead outside JST hours | Same |
| Behaviour during upstream failure | Runs pause or queue. No partial runs; no run skips its approvals | Same |
| Human support | JST weekdays 9:00-18:00, Japanese and English, shared channel + email; 24/7 **automated** monitoring | Platform support in the same hours; workflow content is the client's, with paid advisory help available |
| First response targets | Sev1 1 business hour (best effort out of hours); Sev2 4 business hours; Sev3 1 business day | Platform Sev1 2 business hours; Sev2 1 business day; Sev3 2 business days |
| Incidents | Per-client status page; Sev1 notice within 1 hour in business hours (next morning otherwise); updates every 2 hours; written 障害報告書 within 5 business days | Same for platform-caused incidents |
| AI quality | Client-agreed scenario eval suite with signed-off pass criteria before go-live; monthly report (pass rate per scenario, human review of N sampled runs and errors found, approval/override rate, open issues, **what was not measured**) | Platform runs the client's eval suite weekly, before each release and on every model change; dashboard plus quarterly summary. Client owns the scenarios; LiveBuild owns running and reporting them |
| Model changes | Pinned dated model versions; no silent switch. On a provider notice: start eval re-runs within 10 business days, show before/after, switch only with client approval and ≥ 14 days before retirement | Notify within 5 business days; same comparison and approval. If the client does not approve before retirement, the workflow stops safely rather than switching (the fallback is agreed in the contract) |
| Changes | Proposed, test-run, client-approved, deployed | Platform releases announced ≥ 5 business days ahead with notes; breaking changes need approval |
| Deliverables | Per-workflow runbooks ("what to do when connector X or model Y fails"), which make hand-over possible | n/a |

**Explicitly not promised, in both phases:** correctness of any individual AI output, or any accuracy figure or business outcome; availability of LLM providers or the client's own tools; 24/7 human response; service credits in phase 1; results in scenarios outside the eval suite; quality of workflows changed by client staff without re-running the evals; behaviour changes a provider makes inside a pinned model without notice (we report them if our evals detect them); and liability beyond a cap (e.g. fees from the previous 12 months, excluding indirect damages). Japanese counsel must confirm the cap against the METI AI contract checklist.

Why this shape: the 10-business-day / 14-day model-change window fits inside Anthropic's 60-day minimum notice. "The workflow stops rather than switching without approval" applies the "humans approve first" principle to the riskiest moment. Reporting "what was not measured" turns the "never claim unmeasured results" principle into a visible line in every report.

---

## Decisions and open risks for the owner

**(judgment)** These are the calls only the owner can make, in rough priority order.

The first decision is **how data is handled in contracts during phase 1**. Our team will be operating on real client data, which under the PPC's cloud guidance likely makes us a contractor that "handles" personal data. Before the first client meeting with real data, decide whether to accept that role or design for non-handling, and have a Japanese privacy lawyer review the 業務委託契約 appendix and the vendor-operator access design. The second is the **Temporal vs Trigger.dev decision point**: agree now that week-4 measurements decide it, so the team does not debate it again later. The third is **connector scope per client**. Any workflow that must *read* Gmail or all of Drive starts a multi-week Google CASA review (an anecdotal minimum of $675 per app, per [a developer forum post](https://groups.google.com/g/google-apps-script-community/c/wlibwqM0hlg)). Microsoft-heavy clients need their IT admin in the meeting. Slack reads need a per-client internal app or Marketplace listing.

The fourth decision is **certification timing and budget**: ISMS (about ¥1-2.5 million plus internal effort) to start now, and Pマーク only if HR/recruiting is the lead vertical. HRMOS 採用 having no API also affects that vertical. The fifth is **the phase 1 support wording**: whether to accept losing some buyers who insist on a contractual 99.9%. The alternative, promising it with one engineer, sets up the first broken promise. The sixth is **who is on call**. With one technical person, illness or holidays leave nobody. Budget the second engineer as a precondition for any credit-backed SLA, not as a nice-to-have. The remaining risks to watch are token cost for 24/7 agents (unmeasured), new Claude models reaching the Japan geography after their US release, prompt injection through client data, and vendor dependencies changing hands, as Pipedream did.

---

## Conclusion

The research changes the question from "which tools are best" to "which tools let us keep every promise later". The licence and the region of each part decide more than its features. Licences ruled out n8n, Phoenix and self-hosted Inngest; Liveblocks has no production self-host; and region gaps make Trigger.dev Cloud and Vertex Claude weak defaults for Japan. What remains is a stack where moving a client from our Tokyo cloud to their own VPC is a deployment exercise, not a rebuild. That matters for the Palantir-like model, because the hand-over is a promise about the future, made on day one.

The support promise follows the same logic. Upstream providers promise little: notice periods, best-effort uptime, no accuracy. A tiny vendor that promises more is borrowing reliability it does not own. LiveBuild's differentiator is not a bigger number. It is a visible process: measured targets, eval reports that state their limits, and a human approval before every run and every model change. That process is also what Japanese legal teams checking against the METI AI checklist are looking for.

---

## What was not verified

**Marked as background knowledge [BK] in the notes (likely, but not re-checked):** that tldraw, BlockNote, Lexical bindings and Liveblocks UI are React-first; Electron and Tauri size and memory figures; Electron tooling (electron-builder Azure signing, electron-updater); Tauri updater and sidecar details; Wails and Neutralino maturity; Flutter, Qt, Compose and Slint web IME weaknesses; React Flow's Yjs example and tldraw sync; Rete.js and JointJS licences; Yjs bindings and providers; Automerge, Electric, Jazz, Convex, InstantDB and Supabase Realtime licences; BlockNote and Milkdown licences; and which shells Figma, Linear, Cursor, n8n (Vue Flow) and Langflow (React Flow) use. Also from prior knowledge in the runtime notes: the approval primitive names of each engine and framework, Vercel AI SDK provider coverage, Langfuse OpenTelemetry ingestion, Trigger.dev concurrency keys, and Braintrust's deployment model.

**Pre-2025 sources:** the PPC cloud alert (2024-03-25) and generative-AI alert (2023); the JIPDEC Article 28 report (2024); Azure OpenAI Data Zones (US/EU only, 2024); the Microsoft publisher verification blog (2020); the Bedrock SLA (Oct 2023); the METI SaaS SLA guideline (2008); ISMAP-LIU SME measures (2023); Loro 1.0 (2024); PartyKit's acquisition (2024); Figma's multiplayer post (2019); and the ProseMirror Safari IME threads.

**Third-party or vendor-written, not checked on primary pages:** Managed Agents pricing ($0.08/session-hour); Temporal's OpenAI Agents SDK integration; Restate, Hatchet and DBOS pricing; LangSmith's new unit pricing; Nango's self-host scope and connector count (sources conflict); Composio, Arcade, Pipedream, Merge and Paragon pricing; HubSpot, Salesforce, Google Workspace and Microsoft 365 MCP GA status; the final vs release-candidate status of the 2026-07-28 MCP spec; WorkOS and Stytch pricing; Distr Cloud pricing; Azure OpenAI credit tiers; Sierra and Decagon rates; Opus 5.5 and Sonnet 4.6 Japan profiles on Bedrock; and the CASA cost anecdote.

**Not researched or not found:** Japan regions for Trigger.dev, Inngest, Restate and Hatchet clouds; whether Managed Agents can be pinned to Japan; Anthropic direct-API Japan residency; Azure OpenAI Japan data zones and Vertex Tokyo per model; Temporal BYOC pricing; n8n Embed terms; Langfuse and Mastra EE licence scope; Daytona's licence status; Google's 100-user cap for unverified apps; HENNGE One SAML/SCIM specifics; AWS Tokyo pricing; Pマーク and ISMAP costs; the contents of METI's SLA guideline and AI contract checklist (the PDFs were blocked); whether AI事業者ガイドライン 第1.2版 exists; the APPI 3-year review status; the 令和7年12月 offshore guideline revision; SLAs of n8n, Make, Temporal Cloud, Inngest, Dify, Lindy, Agentforce, UiPath and Copilot Studio; OpenAI's enterprise SLA; Palantir's support response times; Japanese support-hour and 障害報告 norms (stated from general knowledge only); small-team on-call data; and any independent benchmark of engines, connector platforms, or AI-agent accuracy per UI framework.
