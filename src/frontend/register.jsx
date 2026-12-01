import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Text,
  Heading,
  DynamicTable,
  Button,
  Textfield,
  Label,
  Stack,
  Inline,
  SectionMessage,
  Lozenge,
  User,
  UserPicker,
  Select,
  Link,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { FORMER_USER } from '../vocabulary';

// Act 2 — the register's own page (jira:globalPage in manifest.yml), under Apps in Jira.
// Owners see every check and say "I changed this"; the gatekeeper then tells the builds that may be affected.
// Handover Half 2 — owners hand a check over; the person named accepts or declines; History keeps every receipt.

// The columns the table shows. 'key' must match a column name in the checks table.
const COLUMNS = [
  { key: 'name', content: 'Check' },
  { key: 'owner', content: 'Owner' },
  { key: 'object', content: 'Object' },
  { key: 'action', content: 'Action' },
  { key: 'why_it_exists', content: 'Why it exists' },
  { key: 'last_change', content: 'Last change' },
];

// A person on the page: their Jira name and photo if we know their account, else the old words.
// An erased person (privacy report: account closed) shows only "Former user (account closed)".
const Person = ({ accountId, name }) => {
  if (accountId) {
    return <User accountId={accountId} />;
  }
  return <Text>{name === FORMER_USER ? name : `${name} (no account yet)`}</Text>;
};

// The Owner cell: the owner, and the offer waiting on this check, if there is one.
const OwnerCell = ({ check, offer }) => (
  <Stack space="space.050">
    <Person accountId={check.owner_account_id} name={check.owner} />
    {offer && <Lozenge appearance="inprogress">{`Offered to ${offer.to_name} — waiting`}</Lozenge>}
  </Stack>
);

// The builds an alert is about, by their titles (keys only when Jira could not be read).
const namesOf = (alert) => (alert.titles ?? alert.builds).map((title) => `"${title}"`).join(', ');

const STATUS_LOOK = { waiting: 'inprogress', accepted: 'success', declined: 'removed', 'account closed': 'removed' };

const HISTORY_COLUMNS = [
  { key: 'offered_at', content: 'Offered (UTC)' },
  { key: 'check', content: 'Check' },
  { key: 'from', content: 'From' },
  { key: 'to', content: 'To' },
  { key: 'status', content: 'Status' },
  { key: 'decided_at', content: 'Decided (UTC)' },
  { key: 'alert', content: 'Alert' },
];

// Select wants each choice as { label, value }. People see the folder's name; the key stays behind, for Jira.
const folderOption = (folder) => ({ label: folder.name, value: folder.key });

const App = () => {
  // null = still loading; then everything getRegister returns (you, checks, orphans, waiting, history).
  const [register, setRegister] = useState(null);
  // "I changed this": the check, and the owner's line about what changed.
  const [changing, setChanging] = useState(null);
  const [note, setNote] = useState('');
  // "Hand over": the check, and the person picked in the UserPicker.
  const [handingOver, setHandingOver] = useState(null);
  const [successor, setSuccessor] = useState(null);
  // The folder picked in the setting at the top, before Save.
  const [folderChoice, setFolderChoice] = useState(null);
  const [busy, setBusy] = useState(false);
  // After a change: which work items were opened (or why one could not be).
  const [alerts, setAlerts] = useState(null);
  // A short success line, or the gatekeeper's refusal in its own words.
  const [done, setDone] = useState(null);
  const [failure, setFailure] = useState(null);

  useEffect(() => {
    invoke('getRegister').then(setRegister);
  }, []);

  const clearMessages = () => {
    setAlerts(null);
    setDone(null);
    setFailure(null);
  };

  // Every button goes through here: ask the gatekeeper, show the new register, or show its refusal.
  const ask = async (call, payload, onSuccess) => {
    setBusy(true);
    clearMessages();
    try {
      const result = await invoke(call, payload);
      setRegister(result);
      onSuccess(result);
    } catch (error) {
      // Forge wraps the gatekeeper's words in "There was an error invoking the function - "; show only its words.
      setFailure(String(error.message).replace(/^There was an error invoking the function - /, ''));
    }
    setBusy(false);
  };

  const startChange = (check) => {
    clearMessages();
    setHandingOver(null);
    setChanging(check);
    setNote('');
  };

  const startHandover = (check) => {
    clearMessages();
    setChanging(null);
    setHandingOver(check);
    setSuccessor(null);
  };

  const saveChange = () =>
    ask('reportChange', { checkId: changing.id, note }, (result) => {
      setAlerts(result.alerts);
      setChanging(null);
    });

  const sendOffer = () =>
    ask('offerHandover', { checkId: handingOver.id, toAccountId: successor.id, toName: successor.name }, () => {
      setDone(`Offer sent: "${handingOver.name}" to ${successor.name}, with an alert for them in Jira. It stays with its owner until they accept.`);
      setHandingOver(null);
    });

  const saveFolder = () =>
    ask('saveAlertFolder', { folderKey: folderChoice.value }, () => {
      setDone(`Alerts about checks now go to ${folderChoice.label}.`);
      setFolderChoice(null);
    });

  const decide = (offer, accept) =>
    ask('decideHandover', { handoverId: offer.id, accept }, (result) =>
      setDone(
        (accept ? `"${offer.check_name}" is yours now.` : `You declined "${offer.check_name}". It stays with its owner.`) +
          (result.commentError ? ` (The note on the alert could not be written: ${result.commentError})` : '')
      )
    );

  const checks = register?.checks ?? [];
  const waiting = register?.waiting ?? [];
  const offerOn = (check) => waiting.find((offer) => offer.check_id === check.id);
  const waitingForYou = waiting.filter((offer) => offer.to_account_id === register?.you);
  // The permission rule, shown on the page: buttons greyed out for checks you may not act on.
  // Only a hint — the gatekeeper refuses the click anyway (requireOwnerOrLead).
  const youMayAct = (check) =>
    Boolean(register?.you) && (check.owner_account_id === register.you || register.lead === register.you);
  // The folder setting: only its current lead may move it; anyone may set it the first time (saveAlertFolder).
  const youMaySetFolder = !register?.alertFolder || (Boolean(register?.you) && register.lead === register.you);

  // DynamicTable wants each row as { key, cells: [{ key, content }, ...] }; the last cell holds the buttons.
  const rows = checks.map((check) => ({
    key: String(check.id),
    cells: [
      ...COLUMNS.map((column) => ({
        key: column.key,
        content: column.key === 'owner' ? <OwnerCell check={check} offer={offerOn(check)} /> : check[column.key],
      })),
      {
        key: 'buttons',
        content: (
          <Inline space="space.100">
            <Button isDisabled={!youMayAct(check)} onClick={() => startChange(check)}>I changed this</Button>
            <Button isDisabled={!youMayAct(check)} onClick={() => startHandover(check)}>Hand over</Button>
          </Inline>
        ),
      },
    ],
  }));

  const historyRows = (register?.history ?? []).map((item) => ({
    key: String(item.id),
    cells: [
      { key: 'offered_at', content: item.offered_at },
      { key: 'check', content: item.check_name },
      { key: 'from', content: <Person accountId={item.from_account_id} name={item.from_name} /> },
      { key: 'to', content: <Person accountId={item.to_account_id} name={item.to_name} /> },
      { key: 'status', content: <Lozenge appearance={STATUS_LOOK[item.status] ?? 'default'}>{item.status}</Lozenge> },
      { key: 'decided_at', content: item.decided_at ?? '' },
      {
        key: 'alert',
        content: item.alert_key ? (
          <Text>
            <Link href={`/browse/${item.alert_key}`} openNewTab>
              Open alert
            </Link>
          </Text>
        ) : (
          ''
        ),
      },
    ],
  }));

  const folders = register?.folders ?? [];
  const currentFolder = folders.find((folder) => folder.key === register?.alertFolder);

  return (
    <Stack space="space.300">
      {register && (
        <Inline space="space.100" alignBlock="end" shouldWrap>
          <Stack space="space.050">
            <Label labelFor="alert-folder">Alerts about checks go to folder</Label>
            <Select
              inputId="alert-folder"
              options={folders.map(folderOption)}
              value={folderChoice ?? (currentFolder ? folderOption(currentFolder) : null)}
              placeholder="Pick a folder"
              onChange={setFolderChoice}
              isDisabled={!youMaySetFolder}
            />
          </Stack>
          <Button isDisabled={!youMaySetFolder || !folderChoice || busy} onClick={saveFolder}>
            Save folder
          </Button>
        </Inline>
      )}
      {waitingForYou.length > 0 && (
        <SectionMessage appearance="information" title="Waiting for you">
          {waitingForYou.map((offer) => (
            <Stack key={offer.id} space="space.100">
              <Inline space="space.050" alignBlock="center">
                <Text>{`"${offer.check_name}" — offered by`}</Text>
                {offer.offered_by ? <User accountId={offer.offered_by} /> : <Text>{FORMER_USER}</Text>}
              </Inline>
              <Inline space="space.100">
                <Button appearance="primary" isDisabled={busy} onClick={() => decide(offer, true)}>
                  Accept
                </Button>
                <Button isDisabled={busy} onClick={() => decide(offer, false)}>
                  Decline
                </Button>
              </Inline>
            </Stack>
          ))}
        </SectionMessage>
      )}
      {/* What a click opens (forms) and its answer (messages) sit above the table, where the eye already is. */}
      {changing && (
        <Stack space="space.100">
          <Label labelFor="what-changed">What changed in "{changing.name}"?</Label>
          <Textfield
            id="what-changed"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="One line, e.g. now also holds two claims with the same amount on the same day"
          />
          <Inline space="space.100">
            <Button appearance="primary" isDisabled={!note.trim() || busy} onClick={saveChange}>
              Save and tell the builds
            </Button>
            <Button appearance="subtle" onClick={() => setChanging(null)}>
              Cancel
            </Button>
          </Inline>
        </Stack>
      )}
      {handingOver && (
        <Stack space="space.100">
          <UserPicker
            label={`Hand over "${handingOver.name}" to`}
            name="successor"
            placeholder="Type a name"
            onChange={setSuccessor}
          />
          <Inline space="space.100">
            <Button appearance="primary" isDisabled={!successor || busy} onClick={sendOffer}>
              Send offer
            </Button>
            <Button appearance="subtle" onClick={() => setHandingOver(null)}>
              Cancel
            </Button>
          </Inline>
        </Stack>
      )}
      {failure && (
        <SectionMessage appearance="error" title="Not done">
          <Text>{failure}</Text>
        </SectionMessage>
      )}
      {done && (
        <SectionMessage appearance="success" title="Done">
          <Text>{done}</Text>
        </SectionMessage>
      )}
      {alerts && (
        <SectionMessage appearance={alerts.some((alert) => alert.error) ? 'warning' : 'success'} title="Change saved">
          {alerts.length === 0 && <Text>No build declares this object and action, so nobody was told.</Text>}
          {alerts.map((alert) => (
            <Text key={alert.builds.join(',') + (alert.to ?? '')}>
              {alert.error
                ? `${namesOf(alert)}: could not open an alert (${alert.error})`
                : <>
                    {`Alert opened for ${alert.unassigned ? 'nobody (unassigned in the folder)' : alert.to}${alert.orphan ? ' (project lead, no active owner)' : ''}${alert.refused ? ` — Jira cannot assign work to ${alert.refused} here, so it escalated` : ''} — about ${namesOf(alert)}${alert.linkErrors?.length ? ` (not linked: ${alert.linkErrors.join('; ')})` : ''}. `}
                    <Link href={`/browse/${alert.workItem}`} openNewTab>
                      Open alert
                    </Link>
                  </>}
            </Text>
          ))}
        </SectionMessage>
      )}
      <Text>Every check in the register, with its owner. When you change one, say what changed: the builds that declare the same object and action get an alert in Jira. No longer yours? Hand it over: it stays yours until the new owner accepts.</Text>
      <Text>You can change or hand over only the checks you own. The lead of the alerts folder can act on any check.</Text>
      <DynamicTable
        head={{ cells: [...COLUMNS, { key: 'buttons', content: '' }] }}
        rows={rows}
        isLoading={register === null}
        emptyView="No checks registered yet"
      />
      {(register?.orphans ?? []).length > 0 && (
        <SectionMessage appearance="warning" title="Builds with no active owner">
          <Text>Checked in Jira each time this page opens: nobody assigned, the person has left, or Jira refused them at the last alert. Alerts about these builds go to the project lead until someone else is assigned in Jira.</Text>
          {register.orphans.map((orphan) => (
            <Text key={orphan.issue_key}>{`"${orphan.title}" — declares ${orphan.object} · ${orphan.action}`}</Text>
          ))}
        </SectionMessage>
      )}
      <Heading as="h2">History of handovers</Heading>
      <DynamicTable
        head={{ cells: HISTORY_COLUMNS }}
        rows={historyRows}
        isLoading={register === null}
        emptyView="No handovers yet"
      />
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
