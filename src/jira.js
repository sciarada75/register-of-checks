import api, { route } from '@forge/api';

// Act 2, tell — the gatekeeper at Jira's front desk (the Jira REST API).
// asApp() means the app itself asks, with the pass in manifest.yml (read:jira-work, write:jira-work),
// so the new work item shows the app as its reporter, not whoever clicked.
// Jira is reception: it knows the facts (who owns a build, whether they still work here, who leads the
// project) and answers when asked. The rules about where a letter goes are ours, in this file.

// Asks Jira one question and returns the answer, or stops with Jira's own words if it says no.
const askJira = async (path, what) => {
  const response = await api.asApp().requestJira(path);
  if (!response.ok) {
    throw new Error(`Could not read ${what}: ${response.status} ${await response.text()}`);
  }
  return response.json();
};

// A build's owner (its assignee: accountId, name, still active?), its project, and its title.
// The assignee comes back with an "active" field: false when the person has left the company.
// The title (Jira's "summary") is what people call the build; alerts name it, never by its key (fix 3, 26/11).
export const buildFacts = async (issueKey) => {
  const issue = await askJira(route`/rest/api/3/issue/${issueKey}?fields=assignee,project,summary`, issueKey);
  return {
    owner: issue.fields.assignee ?? null,
    projectKey: issue.fields.project.key,
    title: issue.fields.summary || issueKey,
  };
};

// The project lead: every Jira project has one. The catcher when a build's owner is gone.
export const projectLead = async (projectKey) => {
  const project = await askJira(route`/rest/api/3/project/${projectKey}`, `project ${projectKey}`);
  return project.lead ?? null;
};

// Stop 5 — where one build's letter goes. Owner still active → the owner.
// No owner, or the owner has left → the project lead, and the build is an orphan.
export const recipientFor = async (issueKey) => {
  const { owner, projectKey, title } = await buildFacts(issueKey);
  const ownerId = owner?.accountId ?? null;
  if (owner?.active) {
    return { person: owner, projectKey, title, ownerId, orphan: false };
  }
  return { person: await projectLead(projectKey), projectKey, title, ownerId, orphan: true };
};

// Jira wants descriptions as a document of paragraphs (Atlassian Document Format), not plain text.
const asDocument = (lines) => ({
  type: 'doc',
  version: 1,
  content: lines.map((line) => ({ type: 'paragraph', content: [{ type: 'text', text: line }] })),
});

// The words of one letter. Same check, same pair; what differs is whether the builds still have an owner.
// Builds are named by their titles; the Relates links on the alert lead to each one.
const letterFor = (check, titles, orphan) => {
  const pair = `${check.object} · ${check.action}`;
  const list = titles.map((title) => `"${title}"`).join(', ');
  // One build or several: the sentence follows the count ("Your build … declares", "Your builds … declare").
  const one = titles.length === 1;
  if (orphan) {
    return {
      summary: `No active owner — check changed: "${check.name}" — ${list} may be affected`,
      lines: [
        `${check.owner} changed the check "${check.name}" (${pair}).`,
        `What changed: ${check.last_change}`,
        one
          ? `This build declares ${pair} too, but has no active owner (nobody assigned, the person has left, or Jira can no longer assign them work here): ${list}.`
          : `These builds declare ${pair} too, but have no active owner (nobody assigned, the person has left, or Jira can no longer assign them work here): ${list}.`,
        `You get this as project lead. Assign ${one ? 'the build' : 'each build'} to someone who will own it; the next alert goes to them.`,
        'Opened by the Register of checks. It never approves or blocks: the owners decide.',
      ],
    };
  }
  return {
    summary: `Check changed: "${check.name}" — ${list} may be affected`,
    lines: [
      `${check.owner} changed the check "${check.name}" (${pair}).`,
      `What changed: ${check.last_change}`,
      one
        ? `Your build ${list} declares ${pair} too, so it may be affected. Check with ${check.owner} whether yours should change as well.`
        : `Your builds ${list} declare ${pair} too, so they may be affected. Check with ${check.owner} whether yours should change as well.`,
      'No longer yours? Hand it over: change the build\'s assignee to its new owner. The next alert goes to them.',
      'Opened by the Register of checks. It never approves or blocks: the owners decide.',
    ],
  };
};

// Links two work items with Jira's "Relates" link, so each shows the other.
const link = async (fromKey, toKey) => {
  const response = await api.asApp().requestJira(route`/rest/api/3/issueLink`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: { name: 'Relates' }, inwardIssue: { key: fromKey }, outwardIssue: { key: toKey } }),
  });
  if (!response.ok) {
    throw new Error(`Could not link ${fromKey} to ${toKey}: ${response.status} ${await response.text()}`);
  }
};

// Jira refused the person as assignee (for example: their account is active, but they no longer have
// access to this site — the "two switches" found on 24/11). A separate kind of error, so the caller
// can escalate the letter instead of losing it.
export class AssigneeRefused extends Error {}

// Opens one work item. Returns the created item, or throws (AssigneeRefused if Jira said no to the assignee).
export const openWorkItem = async (fields, builds) => {
  const response = await api.asApp().requestJira(route`/rest/api/3/issue`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields }),
  });
  if (response.ok) {
    return response.json();
  }
  const text = await response.text();
  const message = `Could not open a work item for ${builds.join(', ')}: ${response.status} ${text}`;
  let refusedAssignee = false;
  try {
    refusedAssignee = response.status === 400 && Boolean(JSON.parse(text).errors?.assignee);
  } catch {
    // Not JSON: an ordinary failure.
  }
  throw refusedAssignee ? new AssigneeRefused(message) : new Error(message);
};

// Stop 2 — one letter per person, listing all their builds, linked to each of them.
// `group` = { person, projectKey, orphan, builds: ['KAN-1', ...], titles: ['Refund agent', ...] }
// (builds are the keys, for the links; titles are what the letter says). Returns the new work item's key
// and any link that failed (the letter still counts: a missing link is a warning, not a lost alert).
// If Jira refuses the owner, the AssigneeRefused error goes back to the caller, which escalates.
// If Jira refuses even the project lead, the letter is opened unassigned: it lands in the project, never lost.
export const sendLetter = async (group, check) => {
  const { summary, lines } = letterFor(check, group.titles ?? group.builds, group.orphan);
  const fields = {
    project: { key: group.projectKey },
    issuetype: { name: 'Task' },
    summary,
    description: asDocument(lines),
  };
  // Only an active person can be assigned; otherwise the letter lands unassigned in the project.
  const assignee = group.person?.active ? { assignee: { accountId: group.person.accountId } } : {};
  let created;
  let unassigned = !assignee.assignee;
  try {
    created = await openWorkItem({ ...fields, ...assignee }, group.builds);
  } catch (error) {
    if (!(error instanceof AssigneeRefused) || !group.orphan) {
      throw error;
    }
    console.log(`Project lead refused as assignee, opening unassigned: ${error.message}`);
    created = await openWorkItem(fields, group.builds);
    unassigned = true;
  }
  const linkErrors = [];
  for (const build of group.builds) {
    try {
      await link(created.key, build);
    } catch (error) {
      console.log(error.message);
      linkErrors.push(error.message);
    }
  }
  return { workItem: created.key, linkErrors, unassigned };
};

// Successor alert — the folders (Jira projects) the app can see, for the setting on the Register page.
// Uses read:jira-work, which the app already has (checked in Atlassian's API spec, 25/11).
export const listFolders = async () => {
  const page = await askJira(route`/rest/api/3/project/search?maxResults=100&orderBy=name`, 'the folders');
  return page.values.map((project) => ({ key: project.key, name: project.name }));
};

// A paragraph that starts with a person: Jira shows their current name (a "mention"), so the app
// never needs to read people's names itself.
const personThen = (accountId, text) => ({
  type: 'paragraph',
  content: [
    { type: 'mention', attrs: { id: accountId } },
    { type: 'text', text },
  ],
});

// The alert for the person a check is offered to, in the chosen folder, assigned to them.
// If Jira refuses them as assignee, AssigneeRefused goes back to the caller, which refuses the offer.
export const openOfferAlert = async ({ folderKey, check, offeredBy, toAccountId }) => {
  const created = await openWorkItem(
    {
      project: { key: folderKey },
      issuetype: { name: 'Task' },
      summary: `Handover offer: the check "${check.name}" — accept or decline`,
      assignee: { accountId: toAccountId },
      description: {
        type: 'doc',
        version: 1,
        content: [
          personThen(offeredBy, ` offers you the check "${check.name}" (${check.object} · ${check.action}).`),
          ...asDocument([
            `Why it exists: ${check.why_it_exists}`,
            'Accept or decline on the Register page (Apps → Register of checks). Until you accept, the check stays with its current owner.',
            'Opened by the Register of checks.',
          ]).content,
        ],
      },
    },
    [check.name]
  );
  return created.key;
};

// A comment on a ticket. A failed comment is a warning, not a lost decision: the receipt is already signed.
export const addComment = async (issueKey, text) => {
  const response = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ body: asDocument([text]) }),
  });
  if (!response.ok) {
    throw new Error(`Could not comment on ${issueKey}: ${response.status} ${await response.text()}`);
  }
};

// Privacy report — a person's current name, looked up by account id (needs read:jira-user).
// Used when Atlassian says our copy of someone's name is out of date.
export const currentName = async (accountId) => {
  const user = await askJira(route`/rest/api/3/user?accountId=${accountId}`, `user ${accountId}`);
  return user.displayName;
};
