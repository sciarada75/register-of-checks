# Register of checks

A Forge app for Jira, built for Atlassian's Codegeist 2026 hackathon.

In a company where every team builds its own agents and automations, new builds quietly redo
checks that another team already got right, and repeat the mistakes that check was made to stop.
The Register of checks makes the existing check, and its owner, visible at the moment it matters.

**The app never approves or blocks anything. The owners decide.**

## What it does

1. **On a ticket.** When a team describes a new build, it picks what the build touches and what it
   does to it, from two fixed lists. For example, *expense claim · decide*. A panel on the ticket
   then shows every existing check with the same pair: its owner, why it exists, and where it is
   used. Same pair = a match, explainable in one line. No AI guessing.
2. **When a check changes.** On the app's own page, *Register of checks* under Apps, the owner of a
   check says "I changed this". Every build that declares the same pair gets a Jira ticket for its
   owner: "may be affected". Owners can also hand a check over to a successor, who accepts it, and
   the history is kept.
3. **For AI agents.** The app publishes one read-only tool, *Find checks that apply*, on Atlassian's
   MCP address. An AI assistant can ask "which checks apply to *expense claim · decide*?" before it
   acts, and gets the same answer a person sees on the panel. It cannot change the register.

The words it knows today:

- **Objects:** expense claim, invoice, employee record, customer refund
- **Actions:** read, decide, change, notify, pay

A fresh install plants eight demo checks for a fictional company, so there is something to find.

## How it is built

All of it runs on Atlassian Forge. See `manifest.yml`, where each module carries a comment.

| Part | Forge module | Code |
|---|---|---|
| Panel on a ticket | `jira:issuePanel` (UI Kit) | `src/frontend/index.jsx` |
| The register's page | `jira:globalPage` (UI Kit) | `src/frontend/register.jsx` |
| Server side ("the gatekeeper") | `function` + resolver | `src/resolvers/`, `src/jira.js` |
| The checks and their history | Forge SQL | `src/db.js` |
| Database set-up on install | `trigger` | `src/db.js` |
| Tool for AI agents | `rovo:mcp` + `action` | `src/mcp.js` |
| Weekly privacy report | `scheduledTrigger` | `src/privacy.js` |

## Install and try it (about 10 minutes)

You need a Jira Cloud site where you are a **site admin**. A free site works. Tested on
1 December 2026 on a brand-new free site, following exactly these steps.

### 1. Install

1. Open the [installation link](https://developer.atlassian.com/console/install/1ad94e35-a923-49b9-9d1e-5614805cc80f?signature=AYABeI4QKVqZC7Agm1%2Fx4pxO5cEAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBa93wtjQe6H6uiOjcm3e1GwAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDFEiwjqnVtsWc15pNgIBEIA7Pii3gqtsikamIQvcjdyXZ74rMUEZjPG1ZD6TcV0Qo5MGEMq8bXmoT5bkl%2Fd0n61n6QfVySDMvlcZq%2FcAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgGo7XOXSGS2eiEzlZM88nH0AAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMTJOi29D0nrFUQOOHAgEQgDvfbZLiULzDG1qVvb4Ef5PRQxRatv8VP8cegh0UAHlopLZk2Ah34zNTT5GJ4ms48tR8y6QoHvBYrIiYdAAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEARYwfjfl4LxcXljzr5ABGJMAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAwwQ5aph5deU7akEgECARCAO1Th9wJPmL7k1VCJxXkUm56iGo%2Fx1NZTIYoT%2BU%2FJ8RWqZU1offIaFSw6VVQYncLlyfRWpIh5MNrNbb3oAgAAAAAMAAAQAAAAAAAAAAAAAAAAALGyU6JQ6VbXCCK8Dokgwbv%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADLNEdT94tkzRN0nkQ37DRwZURjG9o7uN5dI%2FkQPtKBtBY8x2%2BEDDiikNfVMRxGKq7I75TqEseBBOPRltDVSmulq3NA%3D&product=jira)
   and click **Get app**.
2. Choose your site, then **Install**. The app sets up its own database and plants
   eight demo checks for a fictional company.

### 2. Pick the alerts folder (do this first)

1. In Jira's left menu, open **Apps → Register of checks**.
2. At the top, under **Alerts about checks go to folder**, pick a Jira space you are the
   **lead** of (on a new free site, the one Jira created for you), then **Save folder**.

Until a folder is saved, every button on this page is grey. That is by design: only a
check's owner, or the lead of the alerts folder, may change a check. The demo owners are
made-up names with no account on your site, so the folder lead acts for them.

### 3. Act 1: a new build finds the existing checks

1. Open any ticket in that folder that has an **assignee** (you).
2. Just under the ticket's title, click the icon to the right of **+**. Hovering over
   it shows **View app actions**. Choose **Register of checks**.
3. In the panel, pick **Object: expense claim** and **Action: decide**, then **Save**.
4. Two existing checks appear: **Double-claim hold** (Paolo, Finance) and
   **Receipt age limit** (Expense team), with why each exists.

### 4. Act 2: a check changes, the affected build hears about it

1. Back on **Apps → Register of checks**, on **Double-claim hold** click **I changed this**.
2. Type what changed, for example `Now also holds claims split across two months`, and confirm.
3. The page says **Alert opened for <you> — about "<your ticket>"**, with a link to the new
   Jira ticket. The check's **Last change** column shows your text.

*Hand over* moves a check to a new owner, who must accept. Trying it needs a second
person on the site.

### 5. Act 3: an AI assistant asks the register

1. Switch the tool on. It is off by default on every site. Go to
   [admin.atlassian.com](https://admin.atlassian.com) → **Apps** → **Sites** → your site →
   **Connected apps** → **Register of checks** → **Details** tab → **TOOLS** →
   **Enable tools** → **Enable**.
2. Connect an MCP client to
   `https://mcp.atlassian.com/forge/1ad94e35-a923-49b9-9d1e-5614805cc80f`.
   With Claude Code:
   ```
   claude mcp add --transport http register-of-checks https://mcp.atlassian.com/forge/1ad94e35-a923-49b9-9d1e-5614805cc80f
   ```
   Then start `claude`, type `/mcp`, choose **register-of-checks**, then **Authenticate**.
   On Atlassian's consent page, select your site and click **Accept**.
3. Ask: `Which checks apply to an expense claim decision?`
   The assistant calls the app's tool and lists the same two checks, including the
   **Last change** you typed in Act 2. The tool only reads: it cannot change the register.

Tested with Claude Code on a free site without Rovo. Rovo agents were not tested.

## Privacy and terms

- [Privacy policy](PRIVACY.md)
- [Terms of use](TERMS.md)

Questions and bug reports: the [Issues](../../issues) page of this repository.

## Who made it

Claudia Mauri, who is not a developer, working with Claude Code (Anthropic's coding assistant).
She chose the problem, the design rules and the demo; Claude wrote most of the code with her,
one explained step at a time.
