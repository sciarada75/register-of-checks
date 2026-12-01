import { privacy } from '@forge/api';
import { getPeople, eraseAccount, refreshName, plantPrivacyTest, removePrivacyTest } from './db';
import { currentName } from './jira';

// The weekly privacy report (scheduledTrigger in manifest.yml). Atlassian's rule for apps that store people:
// 1. send the list of everyone we hold (account id + when we got their data);
// 2. Atlassian answers "closed" (the person left: erase them) or "updated" (our copy is stale: refresh it);
//    no answer about someone = nothing to do.
// The report only sees the `people` table; db.js keeps it in step with the five places that store people.
export const privacyReport = async () => {
  // The test switch (development only): PRIVACY_TEST_ACCOUNT = Atlassian's test account that always answers
  // "closed". First run plants the "Privacy test" check and stops, so the page can show it before it is erased.
  const testAccount = process.env.PRIVACY_TEST_ACCOUNT;
  if (testAccount) {
    if (await plantPrivacyTest(testAccount)) {
      console.log('Privacy test: planted the test check; the next report will erase its owner.');
      return;
    }
  } else {
    await removePrivacyTest();
  }

  const people = await getPeople();
  if (people.length === 0) {
    console.log('Privacy report: nobody stored, nothing to report.');
    return;
  }
  const answers = await privacy.reportPersonalData(
    people.map((person) => ({ accountId: person.account_id, updatedAt: person.seen_at }))
  );

  let erased = 0;
  let refreshed = 0;
  for (const { accountId, status } of answers) {
    if (status === 'closed') {
      await eraseAccount(accountId);
      erased += 1;
    } else if (status === 'updated') {
      try {
        await refreshName(accountId, await currentName(accountId));
        refreshed += 1;
      } catch (error) {
        // Jira could not give the name this time: keep the old one, the next report asks again.
        console.log(error.message);
      }
    }
  }
  // Counts only, never account ids: logs are not a place for personal data.
  console.log(`Privacy report: ${people.length} reported, ${erased} erased, ${refreshed} refreshed.`);
};
