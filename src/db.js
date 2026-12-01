import { sql, migrationRunner } from '@forge/sql';
import { FORMER_USER } from './vocabulary';

// The migration.
// Each enqueue() is one step that builds or changes a table. The runner remembers which
// steps already ran on this site (in its own table, __migrations), so running it again is safe:
// finished steps are skipped. New steps get a new name (v002_..., v003_...), never an edit of an old one.
const migrations = migrationRunner
  .enqueue(
    'v001_create_checks_table',
    `CREATE TABLE IF NOT EXISTS checks (
       id INT PRIMARY KEY AUTO_INCREMENT,
       name VARCHAR(255) NOT NULL,
       owner VARCHAR(255) NOT NULL,
       object VARCHAR(100) NOT NULL,
       action VARCHAR(50) NOT NULL,
       why_it_exists TEXT,
       used_in VARCHAR(255)
     )`
  )
  // Part 2 — the second table: what each new build says it does.
  // One row per work item (issue_key is the primary key), so one pick per work item for now.
  .enqueue(
    'v002_create_declarations_table',
    `CREATE TABLE IF NOT EXISTS declarations (
       issue_key VARCHAR(50) PRIMARY KEY,
       object VARCHAR(100) NOT NULL,
       action VARCHAR(50) NOT NULL
     )`
  )
  // Act 2 — the owner's one line about what changed, shown to the builds that may be affected.
  .enqueue('v003_add_last_change_to_checks', 'ALTER TABLE checks ADD COLUMN last_change VARCHAR(500)')
  // Handover, stop 5 — remembers which builds had no active owner at the last alert (orphans).
  .enqueue(
    'v004_add_orphan_to_declarations',
    'ALTER TABLE declarations ADD COLUMN orphan BOOLEAN NOT NULL DEFAULT FALSE'
  )
  // Handover Half 2, stop 1 — the check's owner as a real Jira account (its accountId).
  // Empty until the first handover is accepted; the old `owner` words stay as the name shown in letters.
  .enqueue('v005_add_owner_account_to_checks', 'ALTER TABLE checks ADD COLUMN owner_account_id VARCHAR(128)')
  // The receipts book: one row per handover offer, never overwritten, so it is also the history.
  // status: waiting → accepted or declined. The check changes hands only on "accepted".
  .enqueue(
    'v006_create_handovers_table',
    `CREATE TABLE IF NOT EXISTS handovers (
       id INT PRIMARY KEY AUTO_INCREMENT,
       check_id INT NOT NULL,
       from_account_id VARCHAR(128),
       from_name VARCHAR(255) NOT NULL,
       offered_by VARCHAR(128) NOT NULL,
       to_account_id VARCHAR(128) NOT NULL,
       to_name VARCHAR(255) NOT NULL,
       status VARCHAR(20) NOT NULL,
       offered_at DATETIME NOT NULL,
       decided_at DATETIME
     )`
  )
  // Successor alert — the app's settings, one row per setting. First one: which folder (Jira project)
  // alerts about checks go into. A check lives only in our table, so it has no folder of its own.
  .enqueue(
    'v007_create_settings_table',
    `CREATE TABLE IF NOT EXISTS settings (
       name VARCHAR(50) PRIMARY KEY,
       value VARCHAR(255) NOT NULL
     )`
  )
  // Each handover remembers the alert opened for the successor, so History can link to it
  // and Accept / Decline can leave a comment on it.
  .enqueue('v008_add_alert_key_to_handovers', 'ALTER TABLE handovers ADD COLUMN alert_key VARCHAR(50)')
  // Fresh yellow box (26/11) — who was assigned when the build went into the box (empty = nobody).
  // On page open: someone *else*, active, assigned now → out of the box; same person → stays
  // (Jira can say "active" for someone it refuses as assignee, the lesson of 25/11).
  .enqueue('v009_add_orphan_owner_to_declarations', 'ALTER TABLE declarations ADD COLUMN orphan_owner VARCHAR(128)')
  // Privacy report (01/12) — the one list of every person the app keeps data about (Atlassian account id),
  // with the oldest time we got their data. The weekly report reads only this table (src/privacy.js).
  .enqueue(
    'v010_create_people_table',
    `CREATE TABLE IF NOT EXISTS people (
       account_id VARCHAR(128) PRIMARY KEY,
       seen_at DATETIME(3) NOT NULL
     )`
  )
  // A closed account is erased from handovers too, so these two may now be empty.
  .enqueue('v011_handovers_offered_by_nullable', 'ALTER TABLE handovers MODIFY offered_by VARCHAR(128) NULL')
  .enqueue('v012_handovers_to_account_nullable', 'ALTER TABLE handovers MODIFY to_account_id VARCHAR(128) NULL');

// The demo's checks (a made-up company).
// Row 1: Finance's check from the double-refund case — the one Support's refund agent should find.
// Row 2: Legal's check with a different pair, so the filter has something to leave out.
// INSERT IGNORE with a fixed id means "add it only if that row is not there yet",
// so this can run many times and no row is ever duplicated.
const SEED_CHECK = `
  INSERT IGNORE INTO checks (id, name, owner, object, action, why_it_exists, used_in)
  VALUES (?, ?, ?, ?, ?, ?, ?)`;

const DEMO_CHECKS = [
  [
    1,
    'Double-claim hold',
    'Paolo (Finance)',
    'expense claim',
    'decide',
    'Paid a team dinner twice in March: receipt uploaded as photo and as PDF',
    'Expense check',
  ],
  [
    2,
    'Invoice retention',
    'Legal',
    'invoice',
    'read',
    'Invoices must be kept for ten years; one deleted early means a fine',
    'Invoice archive',
  ],
  // Rows 3–8 (01/12): a register with two rows reads as a proof of concept, so a small crowd.
  // Row 3 = a second check on the same pair as row 1 (the builder sees two owners).
  // Row 4 = the story's second mistake (the refund agent also messages the employee).
  // Row 5 = same object, different action: a near miss the filter leaves out.
  [
    3,
    'Receipt age limit',
    'Expense team',
    'expense claim',
    'decide',
    'Company policy since the last audit: receipts older than 90 days are refused',
    'Expense check',
  ],
  [
    4,
    'One message per claim',
    'Finance',
    'expense claim',
    'notify',
    'An employee was told "approved" and "rejected" for the same claim by two tools on the same day',
    'Expense notifications',
  ],
  [
    5,
    'Thursday payment run',
    'Treasury',
    'expense claim',
    'pay',
    'Reimbursements leave only in the Thursday bank run, so the cash forecast holds',
    'Payment run',
  ],
  [
    6,
    'Supplier duplicate invoice',
    'Accounts payable',
    'invoice',
    'decide',
    'Same supplier, same amount, within 7 days = hold: one invoice was paid twice last year',
    'Invoice approval',
  ],
  [
    7,
    'Employee record access log',
    'Privacy',
    'employee record',
    'read',
    'Every read of an employee record is logged for the data-protection audit',
    'HR system',
  ],
  [
    8,
    'Refund approval limit',
    'Customer Support',
    'customer refund',
    'decide',
    'Refunds over €500 need a second person: a mistaken large refund could not be recovered',
    'Refund desk',
  ],
];

const BACKFILL_PEOPLE = `
  INSERT IGNORE INTO people (account_id, seen_at)
  SELECT account_id, UTC_TIMESTAMP(3) FROM (
    SELECT owner_account_id AS account_id FROM checks
    UNION SELECT from_account_id FROM handovers
    UNION SELECT offered_by FROM handovers
    UNION SELECT to_account_id FROM handovers
    UNION SELECT orphan_owner FROM declarations
  ) AS everyone
  WHERE account_id IS NOT NULL AND account_id <> 'unknown'`;

// Builds the tables (if needed) and puts the demo rows in.
// Called when the app is installed or upgraded on a site (see the trigger in manifest.yml),
// and as a fallback from withDatabase() if a table is missing.
export const setUpDatabase = async () => {
  const ran = await migrations.run();
  console.log('Migrations run now:', ran);
  for (const check of DEMO_CHECKS) {
    await sql.prepare(SEED_CHECK).bindParams(...check).execute();
  }
  // People stored before the list existed (sites installed before 01/12) join it now. We don't know when
  // their data was read, so "now" is the best date we have; INSERT IGNORE keeps any date already there.
  await sql.executeRaw(BACKFILL_PEOPLE);
};

// Runs a database job. If it fails because a table is not there yet (a new migration that the
// upgrade trigger did not run — the trigger fires only on major versions), builds the tables
// and tries once more.
const withDatabase = async (job) => {
  try {
    return await job();
  } catch (error) {
    console.log('Database job failed, setting up the database and retrying:', error.message);
    await setUpDatabase();
    return job();
  }
};

// Part 2 — remember the pick. Reads the work item's row in declarations (or null if it has none).
const DECLARATION_OF = 'SELECT issue_key, object, action FROM declarations WHERE issue_key = ?';

export const getDeclaration = (issueKey) =>
  withDatabase(async () => {
    const result = await sql.prepare(DECLARATION_OF).bindParams(issueKey).execute();
    return result.rows[0] || null;
  });

// Writes the pick. If the work item already has a row, its object and action are replaced.
const SAVE_DECLARATION = `
  INSERT INTO declarations (issue_key, object, action) VALUES (?, ?, ?)
  ON DUPLICATE KEY UPDATE object = VALUES(object), action = VALUES(action)`;

export const saveDeclaration = (issueKey, object, action) =>
  withDatabase(() => sql.prepare(SAVE_DECLARATION).bindParams(issueKey, object, action).execute());

// Part 3 — the filter. The two ? are placeholders: the gatekeeper fills them with the builder's pick.
const CHECK_COLUMNS = 'id, name, owner, owner_account_id, object, action, why_it_exists, used_in, last_change';

const MATCHING_CHECKS = `
  SELECT ${CHECK_COLUMNS} FROM checks
  WHERE object = ? AND action = ? ORDER BY id`;

export const getMatchingChecks = (object, action) =>
  withDatabase(async () => {
    const result = await sql.prepare(MATCHING_CHECKS).bindParams(object, action).execute();
    return result.rows;
  });

// Act 2 — the register page: every check, and one check by its id.
const ALL_CHECKS = `SELECT ${CHECK_COLUMNS} FROM checks ORDER BY id`;
const CHECK_BY_ID = `SELECT ${CHECK_COLUMNS} FROM checks WHERE id = ?`;

export const getAllChecks = () =>
  withDatabase(async () => {
    const result = await sql.executeRaw(ALL_CHECKS);
    return result.rows;
  });

export const getCheck = (id) =>
  withDatabase(async () => {
    const result = await sql.prepare(CHECK_BY_ID).bindParams(id).execute();
    return result.rows[0] || null;
  });

// Act 2, change — the owner's line about what changed.
const SAVE_LAST_CHANGE = 'UPDATE checks SET last_change = ? WHERE id = ?';

export const saveLastChange = (id, note) =>
  withDatabase(() => sql.prepare(SAVE_LAST_CHANGE).bindParams(note, id).execute());

// Act 2, find — the Act 1 filter turned around: which builds declared the same pair as this check?
const BUILDS_DECLARING = 'SELECT issue_key FROM declarations WHERE object = ? AND action = ? ORDER BY issue_key';

export const getBuildsDeclaring = (object, action) =>
  withDatabase(async () => {
    const result = await sql.prepare(BUILDS_DECLARING).bindParams(object, action).execute();
    return result.rows.map((row) => row.issue_key);
  });

// Handover, stop 5 — mark a build as orphan (no active owner) or not, each time an alert looks it up.
// `ownerAccountId` = who was assigned at that moment (null = nobody); cleared when the mark is lifted.
const SET_ORPHAN = 'UPDATE declarations SET orphan = ?, orphan_owner = ? WHERE issue_key = ?';

// (remember runs as its own database job: if it had to retry, the main write must not run twice.)
export const setOrphan = async (issueKey, orphan, ownerAccountId = null) => {
  await withDatabase(() =>
    sql
      .prepare(SET_ORPHAN)
      .bindParams(orphan ? 1 : 0, orphan ? ownerAccountId : null, issueKey)
      .execute()
  );
  if (orphan) {
    await withDatabase(() => remember(ownerAccountId));
  }
};

// The orphans list for the register page, with what each build declares and who was assigned then.
const ORPHANS =
  'SELECT issue_key, object, action, orphan_owner FROM declarations WHERE orphan = TRUE ORDER BY issue_key';

export const getOrphans = () =>
  withDatabase(async () => {
    const result = await sql.executeRaw(ORPHANS);
    return result.rows;
  });

// Handover Half 2 — the receipts book.
// Dates come back as text ("2026-11-23 18:05", UTC) so the page can show them as they are.
const HANDOVER_COLUMNS = `h.id, h.check_id, c.name AS check_name, h.from_account_id, h.from_name, h.offered_by,
  h.to_account_id, h.to_name, h.status, h.alert_key,
  DATE_FORMAT(h.offered_at, '%Y-%m-%d %H:%i') AS offered_at,
  DATE_FORMAT(h.decided_at, '%Y-%m-%d %H:%i') AS decided_at`;
const FROM_HANDOVERS = 'FROM handovers h JOIN checks c ON c.id = h.check_id';

const HANDOVER_BY_ID = `SELECT ${HANDOVER_COLUMNS} ${FROM_HANDOVERS} WHERE h.id = ?`;
const WAITING_OFFER_ON = `SELECT ${HANDOVER_COLUMNS} ${FROM_HANDOVERS} WHERE h.check_id = ? AND h.status = 'waiting'`;
const ALL_WAITING = `SELECT ${HANDOVER_COLUMNS} ${FROM_HANDOVERS} WHERE h.status = 'waiting' ORDER BY h.id`;
const HISTORY = `SELECT ${HANDOVER_COLUMNS} ${FROM_HANDOVERS} ORDER BY h.id DESC`;

export const getHandover = (id) =>
  withDatabase(async () => {
    const result = await sql.prepare(HANDOVER_BY_ID).bindParams(id).execute();
    return result.rows[0] || null;
  });

// The one offer still waiting on a check, or null (rule 3: one offer at a time).
export const getWaitingOffer = (checkId) =>
  withDatabase(async () => {
    const result = await sql.prepare(WAITING_OFFER_ON).bindParams(checkId).execute();
    return result.rows[0] || null;
  });

export const getWaitingOffers = () =>
  withDatabase(async () => {
    const result = await sql.executeRaw(ALL_WAITING);
    return result.rows;
  });

export const getHistory = () =>
  withDatabase(async () => {
    const result = await sql.executeRaw(HISTORY);
    return result.rows;
  });

// A new receipt: status "waiting". `offer` = { checkId, fromAccountId, fromName, offeredBy, toAccountId, toName }.
// `offer.alertKey` = the alert already opened for the successor (opened first, so a refused successor
// stops the offer before any receipt is written).
const NEW_OFFER = `
  INSERT INTO handovers (check_id, from_account_id, from_name, offered_by, to_account_id, to_name, status, offered_at, alert_key)
  VALUES (?, ?, ?, ?, ?, ?, 'waiting', NOW(), ?)`;

export const saveOffer = async (offer) => {
  await withDatabase(() =>
    sql
      .prepare(NEW_OFFER)
      .bindParams(
        offer.checkId,
        offer.fromAccountId,
        offer.fromName,
        offer.offeredBy,
        offer.toAccountId,
        offer.toName,
        offer.alertKey
      )
      .execute()
  );
  await withDatabase(() => remember(offer.fromAccountId, offer.offeredBy, offer.toAccountId));
};

// Settings: read one (or null), write one.
const SETTING = 'SELECT value FROM settings WHERE name = ?';
const SAVE_SETTING = 'INSERT INTO settings (name, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)';

export const getSetting = (name) =>
  withDatabase(async () => {
    const result = await sql.prepare(SETTING).bindParams(name).execute();
    return result.rows[0]?.value ?? null;
  });

export const saveSetting = (name, value) =>
  withDatabase(() => sql.prepare(SAVE_SETTING).bindParams(name, value).execute());

// Signs the receipt: waiting → accepted or declined. "AND status = 'waiting'" means a receipt can be signed once:
// a second click finds nothing to change. Returns true if this call was the one that signed it.
const DECIDE_OFFER = "UPDATE handovers SET status = ?, decided_at = NOW() WHERE id = ? AND status = 'waiting'";

export const decideOffer = (id, status) =>
  withDatabase(async () => {
    const result = await sql.prepare(DECIDE_OFFER).bindParams(status, id).execute();
    return result.rows.affectedRows === 1;
  });

// The check changes hands: new owner account, and their name for the letters.
const SET_OWNER = 'UPDATE checks SET owner_account_id = ?, owner = ? WHERE id = ?';

export const setCheckOwner = async (checkId, accountId, name) => {
  await withDatabase(() => sql.prepare(SET_OWNER).bindParams(accountId, name, checkId).execute());
  await withDatabase(() => remember(accountId));
};

// ——— Privacy report (01/12) ———
// Atlassian's rule for apps that store people: report every account id once a week, then erase the ones
// Atlassian says are closed and refresh the ones it says are updated (GDPR "right to erasure").

// Adds people to the list, or keeps them there. LEAST keeps the oldest date: if we hold several things about
// one person, Atlassian wants the age of the oldest. Empty ids and Jira's placeholder "unknown" are skipped.
const REMEMBER = `
  INSERT INTO people (account_id, seen_at) VALUES (?, UTC_TIMESTAMP(3))
  ON DUPLICATE KEY UPDATE seen_at = LEAST(seen_at, VALUES(seen_at))`;

const remember = async (...accountIds) => {
  for (const accountId of new Set(accountIds)) {
    if (accountId && accountId !== 'unknown') {
      await sql.prepare(REMEMBER).bindParams(accountId).execute();
    }
  }
};

// The list, in the shape Atlassian's report wants: account id + date as RFC 3339 text (UTC).
const PEOPLE = `SELECT account_id, DATE_FORMAT(seen_at, '%Y-%m-%dT%H:%i:%s.%fZ') AS seen_at FROM people`;

export const getPeople = () =>
  withDatabase(async () => {
    const result = await sql.executeRaw(PEOPLE);
    return result.rows;
  });

// "closed": erase the person from all five places. The checks and the history stay; only the person goes.
// An offer still waiting for (or from) them can never be signed, so it is closed too — else it would block
// the check from being offered again (rule 3: one offer at a time).
const ERASE = [
  "UPDATE handovers SET status = 'account closed', decided_at = NOW() WHERE status = 'waiting' AND (to_account_id = ? OR from_account_id = ?)",
  'UPDATE checks SET owner_account_id = NULL, owner = ? WHERE owner_account_id = ?',
  'UPDATE handovers SET from_account_id = NULL, from_name = ? WHERE from_account_id = ?',
  'UPDATE handovers SET to_account_id = NULL, to_name = ? WHERE to_account_id = ?',
  'UPDATE handovers SET offered_by = NULL WHERE offered_by = ?',
  'UPDATE declarations SET orphan_owner = NULL WHERE orphan_owner = ?',
  'DELETE FROM people WHERE account_id = ?',
];

export const eraseAccount = (accountId) =>
  withDatabase(async () => {
    const [closeOffers, checks, from, to, offeredBy, orphans, people] = ERASE;
    await sql.prepare(closeOffers).bindParams(accountId, accountId).execute();
    await sql.prepare(checks).bindParams(FORMER_USER, accountId).execute();
    await sql.prepare(from).bindParams(FORMER_USER, accountId).execute();
    await sql.prepare(to).bindParams(FORMER_USER, accountId).execute();
    await sql.prepare(offeredBy).bindParams(accountId).execute();
    await sql.prepare(orphans).bindParams(accountId).execute();
    await sql.prepare(people).bindParams(accountId).execute();
  });

// "updated": our copy of the name is stale. Write the name Jira gives now, and the date we read it.
const REFRESH = [
  'UPDATE checks SET owner = ? WHERE owner_account_id = ?',
  'UPDATE handovers SET from_name = ? WHERE from_account_id = ?',
  'UPDATE handovers SET to_name = ? WHERE to_account_id = ?',
  'UPDATE people SET seen_at = UTC_TIMESTAMP(3) WHERE account_id = ?',
];

export const refreshName = (accountId, name) =>
  withDatabase(async () => {
    const [checks, from, to, people] = REFRESH;
    await sql.prepare(checks).bindParams(name, accountId).execute();
    await sql.prepare(from).bindParams(name, accountId).execute();
    await sql.prepare(to).bindParams(name, accountId).execute();
    await sql.prepare(people).bindParams(accountId).execute();
  });

// The test (development only): check 99, owned by Atlassian's test account that always answers "closed".
// Planted when the test switch is on; removed by the next report once the switch is off.
const PRIVACY_TEST_ID = 99;
const PLANT_TEST = `
  INSERT IGNORE INTO checks (id, name, owner, owner_account_id, object, action, why_it_exists, used_in)
  VALUES (?, 'Privacy test', 'Atlassian test account', ?, 'invoice', 'notify',
          'Test of the weekly privacy report: removed after the test', 'Test only')`;

// True if it planted the check now (false = it was already there, or already erased).
export const plantPrivacyTest = async (accountId) => {
  const result = await withDatabase(() => sql.prepare(PLANT_TEST).bindParams(PRIVACY_TEST_ID, accountId).execute());
  if (result.rows.affectedRows !== 1) {
    return false;
  }
  await withDatabase(() => remember(accountId));
  return true;
};

export const removePrivacyTest = () =>
  withDatabase(() =>
    sql.prepare("DELETE FROM checks WHERE id = ? AND name = 'Privacy test'").bindParams(PRIVACY_TEST_ID).execute()
  );

// Handler for the install/upgrade trigger declared in manifest.yml.
export const runMigrations = async () => {
  await setUpDatabase();
};
