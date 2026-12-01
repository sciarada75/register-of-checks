# Privacy policy: Register of checks

*Last updated: 1 December 2026*

Register of checks is a free app for Jira, made by Claudia Mauri as an entry to Atlassian's
Codegeist 2026 hackathon. This page says what personal data the app keeps, where, and for how long.

## What the app stores

- **Atlassian account IDs and display names** of:
  - the people who own a check;
  - the people in a handover of a check: who handed it over, who offered it, and who received it.
- **The date** each person first appeared in the app (used for the privacy report below).
- **The record of what happened:** checks, the object and action declared on each ticket,
  handovers and their dates, and the keys of the Jira tickets the app created.

The app does not store email addresses, passwords or API tokens, and it does not track usage.

## Where it is stored

In **Forge SQL**, the database Atlassian hosts for Forge apps, on Atlassian's own infrastructure.
Each Jira site that installs the app gets its own separate database. Atlassian keeps the data in
the same region as your Jira site.

Nothing is sent to the developer or to any other company. The developer cannot read your site's data.

## Who can see it

- **People on your Jira site** who can open the app's panel or page.
- **AI assistants, only if a site admin turns this on.** The app offers one read-only tool on
  Atlassian's MCP service. An assistant connected with a person's own Atlassian sign-in can ask
  it which checks apply, and receives each check's name, owner's display name, reason and use.
  The tool cannot change anything.
- **Jira tickets the app opens** (alerts about a changed check or a handover) are ordinary Jira
  tickets. They follow your site's own Jira permissions.

## People whose account is closed

Once a week, the app sends Atlassian the list of account IDs it stores, as Atlassian requires
of apps that keep personal data. For every account Atlassian reports as closed, the app erases
the account ID and the name, and shows *"Former user (account closed)"* instead. When Atlassian
reports that a name has changed, the app refreshes it.

## When you uninstall the app

Atlassian handles the app's data, not the developer. When the app is uninstalled, Atlassian first
marks the data as deleted ("soft delete"). It then keeps it only for the retention period in its
own security report (SOC 2). If the app is reinstalled on the same site within 21 days, the old
data can be reconnected, on request. Source: Atlassian's
[hosted storage data lifecycle](https://developer.atlassian.com/platform/forge/storage-reference/hosted-storage-data-lifecycle/).

## Questions

Use the [Issues](../../issues) page of this repository.
