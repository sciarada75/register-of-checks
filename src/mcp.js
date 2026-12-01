import { getMatchingChecks } from './db';
import { OBJECTS, ACTIONS } from './vocabulary';

// Act 3 — the register's tool for AI agents (rovo:mcp in manifest.yml).
// An agent asks "which checks apply to <object> · <action>?" and gets the same answer the Act 1 panel
// gives a person: the same fixed word lists, the same SQL filter. It only reads — an agent cannot change
// the register. No Jira call, so it works the same whoever is asking (no asUser consent needed).

// Agents write freely ("Expense claims", " DECIDE "), so tidy the words before matching the fixed lists.
const tidy = (value) => String(value ?? '').trim().toLowerCase();

const describe = (check) =>
  [
    `"${check.name}" — owner: ${check.owner}`,
    check.why_it_exists ? `why it exists: ${check.why_it_exists}` : null,
    check.used_in ? `used in: ${check.used_in}` : null,
    check.last_change ? `last change: ${check.last_change}` : null,
  ]
    .filter(Boolean)
    .join('; ');

// The handler. Forge passes the tool's inputs as fields on `payload`; whatever we return goes back to the agent.
export const findChecks = async (payload) => {
  const object = tidy(payload?.object);
  const action = tidy(payload?.action);

  // A word that is not on a list is not an error to hide: tell the agent the words it can use.
  if (!OBJECTS.includes(object) || !ACTIONS.includes(action)) {
    return (
      `The register only knows these words. Objects: ${OBJECTS.join(', ')}. ` +
      `Actions: ${ACTIONS.join(', ')}. Ask again with one of each.`
    );
  }

  const checks = await getMatchingChecks(object, action);
  if (checks.length === 0) {
    return `No check in the register covers ${object} · ${action} yet. Nothing registered is not the same as nothing needed: ask the team that owns ${object}s.`;
  }
  return [
    `${checks.length === 1 ? 'One check covers' : `${checks.length} checks cover`} ${object} · ${action}. ` +
      'Talk to the owner before building something that does the same:',
    ...checks.map((check) => `- ${describe(check)}`),
  ].join('\n');
};
