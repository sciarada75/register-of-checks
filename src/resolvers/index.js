import Resolver from '@forge/resolver';
import {
  getDeclaration,
  saveDeclaration,
  getMatchingChecks,
  getAllChecks,
  getCheck,
  saveLastChange,
  getBuildsDeclaring,
  setOrphan,
  getOrphans,
  getHandover,
  getWaitingOffer,
  getWaitingOffers,
  getHistory,
  saveOffer,
  decideOffer,
  setCheckOwner,
  getSetting,
  saveSetting,
} from '../db';
import { OBJECTS, ACTIONS } from '../vocabulary';
import {
  recipientFor,
  buildFacts,
  sendLetter,
  projectLead,
  AssigneeRefused,
  listFolders,
  openOfferAlert,
  addComment,
} from '../jira';

// The setting that says which folder (Jira project) alerts about checks go into.
const ALERT_FOLDER = 'alert_folder';

const resolver = new Resolver();

// Which work item the panel is open on. Forge tells the gatekeeper itself (context),
// so the panel cannot claim to be on a different work item.
const issueKeyOf = (req) => req.context.extension.issue.key;

// The checks that match a pick, or none if the work item has not declared anything yet.
const matchesFor = (declaration) =>
  declaration ? getMatchingChecks(declaration.object, declaration.action) : [];

// The panel calls this when it opens: the fixed lists, this work item's pick, and the matching checks.
resolver.define('getPanel', async (req) => {
  const declaration = await getDeclaration(issueKeyOf(req));
  return {
    objects: OBJECTS,
    actions: ACTIONS,
    declaration,
    checks: await matchesFor(declaration),
  };
});

// The panel calls this when the builder clicks Save. Words not on the fixed lists are refused.
resolver.define('declare', async (req) => {
  const { object, action } = req.payload;
  if (!OBJECTS.includes(object) || !ACTIONS.includes(action)) {
    throw new Error(`Not on the fixed lists: ${object} · ${action}`);
  }
  await saveDeclaration(issueKeyOf(req), object, action);
  const declaration = { object, action };
  return { declaration, checks: await matchesFor(declaration) };
});

// Who is clicking. Forge tells the gatekeeper with every call; the page cannot claim to be someone else.
const viewerOf = (req) => req.context.accountId;

// Everything the register page shows. `you` lets the page pick out the offers waiting for the viewer;
// the gatekeeper still checks every Accept itself (rule 2), so the page cannot accept for someone else.
// The folders the app can see, or none if Jira does not answer (the page still opens).
const foldersOrNone = async () => {
  try {
    return await listFolders();
  } catch (error) {
    console.log(error.message);
    return [];
  }
};

// The yellow box, checked again each time the page opens (26/11): one question to Jira per build in it.
// Nobody assigned, or the account is off → stays. The same person still assigned → stays (Jira may say
// "active" for someone it refuses as assignee — 25/11 — so only the next alert can tell).
// Someone else, active, assigned now → out of the box: someone took it over.
// Each build comes back with its title, so the box never shows a code.
const freshOrphans = async () => {
  const fresh = [];
  for (const row of await getOrphans()) {
    try {
      const { owner, title } = await buildFacts(row.issue_key);
      if (owner?.active && owner.accountId !== row.orphan_owner) {
        await setOrphan(row.issue_key, false);
        continue;
      }
      fresh.push({ ...row, title });
    } catch (error) {
      // Jira cannot read the build (deleted, no access): keep it in the box, the code is all we have.
      console.log(error.message);
      fresh.push({ ...row, title: row.issue_key });
    }
  }
  return fresh;
};

// The permission rule (27/11): "the owner acts, the project lead is the safety net."
// The safety net = the lead of the folder that alerts about checks go into (the setting at the top of the page).
// No folder picked, or Jira does not answer → no safety net: only owners act.
const safetyNetLead = async () => {
  const folderKey = await getSetting(ALERT_FOLDER);
  if (!folderKey) {
    return null;
  }
  try {
    return (await projectLead(folderKey))?.accountId ?? null;
  } catch (error) {
    console.log(error.message);
    return null;
  }
};

// Who may say "I changed this" or "Hand over" on a check: its owner, or the safety-net lead.
// The lead also covers a check whose owner has left, and one with no owner account yet.
const mayAct = (check, you, leadId) => Boolean(you) && (check.owner_account_id === you || leadId === you);

// The lock itself, in the gatekeeper: the page greys the buttons out, but only this refusal is safe.
const requireOwnerOrLead = async (check, you, doing) => {
  if (!mayAct(check, you, await safetyNetLead())) {
    throw new Error(
      `Only the owner of "${check.name}" (${check.owner}) or the lead of the alerts folder can ${doing}.`
    );
  }
};

const registerFor = async (req) => ({
  you: viewerOf(req),
  lead: await safetyNetLead(),
  checks: await getAllChecks(),
  orphans: await freshOrphans(),
  waiting: await getWaitingOffers(),
  history: await getHistory(),
  alertFolder: await getSetting(ALERT_FOLDER),
  folders: await foldersOrNone(),
});

// The Register page's setting: which folder alerts about checks go into. Only a folder Jira lists is accepted.
// Who may change it (29/11): the setting decides the safety-net lead, so only the current lead may move it —
// otherwise any project lead could point it at their own folder and gain power over every check.
// No folder picked yet → whoever sets it first. Folder set but its lead unknown → nobody (refuse, don't guess).
resolver.define('saveAlertFolder', async (req) => {
  const { folderKey } = req.payload;
  if (await getSetting(ALERT_FOLDER)) {
    if ((await safetyNetLead()) !== viewerOf(req)) {
      throw new Error('Only the lead of the current alerts folder can change this setting.');
    }
  }
  const folders = await listFolders();
  if (!folders.some((folder) => folder.key === folderKey)) {
    throw new Error('That folder is not one Jira shows to the app.');
  }
  await saveSetting(ALERT_FOLDER, folderKey);
  return registerFor(req);
});

// Act 2 — the register page calls this when it opens.
resolver.define('getRegister', registerFor);

// Handover Half 2, rule 1 — offering a check. Only its owner or the safety-net lead may offer it (27/11; before,
// anyone could offer a check with no owner account yet — now that is the lead's job, like an owner who left).
// Rule 3 — one offer at a time. The check does not change hands here: only on Accept.
resolver.define('offerHandover', async (req) => {
  const { checkId, toAccountId, toName } = req.payload;
  const you = viewerOf(req);
  const name = String(toName ?? '').trim();
  if (!toAccountId || !name || name.length > 255) {
    throw new Error('Pick the person you are handing over to.');
  }
  const check = await getCheck(checkId);
  if (!check) {
    throw new Error(`No check with id ${checkId}`);
  }
  await requireOwnerOrLead(check, you, 'hand it over');
  if (check.owner_account_id === toAccountId) {
    throw new Error(`${name} already owns "${check.name}".`);
  }
  if (await getWaitingOffer(checkId)) {
    throw new Error(`"${check.name}" already has an offer waiting. It must be accepted or declined first.`);
  }
  const folderKey = await getSetting(ALERT_FOLDER);
  if (!folderKey) {
    throw new Error('First pick the folder that alerts about checks go into (top of this page).');
  }
  // The alert first: if Jira refuses the person, no offer is written — an offer never waits for
  // someone who will never see it (the "two switches" lesson of 24/11).
  let alertKey;
  try {
    alertKey = await openOfferAlert({ folderKey, check, offeredBy: you, toAccountId });
  } catch (error) {
    if (error instanceof AssigneeRefused) {
      throw new Error(`Jira can't give ${name} tickets in this folder, so they would never see the offer. Pick someone who can.`);
    }
    throw error;
  }
  await saveOffer({
    checkId,
    fromAccountId: check.owner_account_id ?? null,
    fromName: check.owner,
    offeredBy: you,
    toAccountId,
    toName: name,
    alertKey,
  });
  return registerFor(req);
});

// Rule 2 — accepting or declining. Only the person named in the offer. On Accept, the check changes hands.
resolver.define('decideHandover', async (req) => {
  const { handoverId, accept } = req.payload;
  const handover = await getHandover(handoverId);
  if (!handover) {
    throw new Error(`No handover with id ${handoverId}`);
  }
  if (handover.to_account_id !== viewerOf(req)) {
    throw new Error(`This offer is for ${handover.to_name}. Only they can accept or decline it.`);
  }
  const signed = await decideOffer(handoverId, accept ? 'accepted' : 'declined');
  if (!signed) {
    throw new Error('This offer was already accepted or declined.');
  }
  if (accept) {
    await setCheckOwner(handover.check_id, handover.to_account_id, handover.to_name);
  }
  // Close the loop on the alert. The receipt is already signed, so a failed comment is only a warning.
  let commentError = null;
  if (handover.alert_key) {
    try {
      await addComment(
        handover.alert_key,
        accept
          ? `Accepted on the Register page: ${handover.to_name} now owns "${handover.check_name}".`
          : `Declined on the Register page: "${handover.check_name}" stays with its current owner.`
      );
    } catch (error) {
      console.log(error.message);
      commentError = error.message;
    }
  }
  return { ...(await registerFor(req)), commentError };
});

// Stop 2 — sort the builds into one pile per recipient. Orphans get their own pile even when the
// project lead also owns builds of their own, so the lead can tell "mine" from "caught for nobody".
const groupByRecipient = (routed) => {
  const groups = new Map();
  for (const { build, title, person, projectKey, orphan } of routed) {
    const key = `${person?.accountId ?? 'nobody'}|${orphan}`;
    if (!groups.has(key)) {
      groups.set(key, { person, projectKey, orphan, builds: [], titles: [] });
    }
    groups.get(key).builds.push(build);
    groups.get(key).titles.push(title);
  }
  return [...groups.values()];
};

// Act 2 + handover — the register page calls this when an owner saves "what changed" on a check.
// Change: save the line. Find: the builds that declared the same pair. Route: ask Jira who owns each
// build and whether they are still active (orphans go to the project lead). Tell: one letter per person.
resolver.define('reportChange', async (req) => {
  const { checkId, note } = req.payload;
  const line = String(note ?? '').trim();
  if (!line || line.length > 500) {
    throw new Error('Write what changed in one line (up to 500 characters).');
  }
  const check = await getCheck(checkId);
  if (!check) {
    throw new Error(`No check with id ${checkId}`);
  }
  // The lock comes before anything is saved or sent: a refused click leaves no trace and sends no alert.
  await requireOwnerOrLead(check, viewerOf(req), 'report a change');
  await saveLastChange(checkId, line);
  // `check` was read before the save: the letters must quote the line just typed, not the previous one
  // (bug found 02/12 — every alert since 4.0.0 quoted the change before).
  check.last_change = line;
  const builds = await getBuildsDeclaring(check.object, check.action);

  // Route: one question to Jira per build. A build Jira cannot read (deleted, no access) is reported, not fatal.
  const routed = [];
  const alerts = [];
  for (const build of builds) {
    try {
      const recipient = await recipientFor(build);
      await setOrphan(build, recipient.orphan, recipient.ownerId);
      routed.push({ build, ...recipient });
    } catch (error) {
      console.log(error.message);
      alerts.push({ builds: [build], error: error.message });
    }
  }

  // Tell: one letter per pile. If Jira refuses the owner as assignee (account active, but no access here),
  // the letter escalates to the project lead as "no active owner" — never lost (the bug of 24/11).
  for (const group of groupByRecipient(routed)) {
    let letter = group;
    let refused = null;
    try {
      let sent;
      try {
        sent = await sendLetter(letter, check);
      } catch (error) {
        if (!(error instanceof AssigneeRefused) || group.orphan) {
          throw error;
        }
        console.log(`Escalating to the project lead: ${error.message}`);
        refused = group.person?.displayName ?? 'the owner';
        letter = { ...group, person: await projectLead(group.projectKey), orphan: true };
        for (const build of group.builds) {
          await setOrphan(build, true, group.person?.accountId);
        }
        sent = await sendLetter(letter, check);
      }
      alerts.push({ builds: group.builds, titles: group.titles, to: letter.person?.displayName ?? 'nobody', orphan: letter.orphan, refused, ...sent });
    } catch (error) {
      console.log(error.message);
      alerts.push({ builds: group.builds, titles: group.titles, to: letter.person?.displayName ?? 'nobody', orphan: letter.orphan, refused, error: error.message });
    }
  }
  return { ...(await registerFor(req)), alerts };
});

export const handler = resolver.getDefinitions();
