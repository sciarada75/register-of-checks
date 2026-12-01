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

## Install

The installation link and the setup steps for a judge's site will be added here before submission.

## Privacy and terms

- [Privacy policy](PRIVACY.md)
- [Terms of use](TERMS.md)

Questions and bug reports: the [Issues](../../issues) page of this repository.

## Who made it

Claudia Mauri, who is not a developer, working with Claude Code (Anthropic's coding assistant).
She chose the problem, the design rules and the demo; Claude wrote most of the code with her,
one explained step at a time.
