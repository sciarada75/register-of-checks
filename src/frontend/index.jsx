import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Text,
  DynamicTable,
  Label,
  Select,
  Button,
  Stack,
  Inline,
  Box,
  xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';

// The columns the table shows. 'key' must match a column name in the checks table.
const COLUMNS = [
  { key: 'name', content: 'Check' },
  { key: 'owner', content: 'Owner' },
  { key: 'object', content: 'Object' },
  { key: 'action', content: 'Action' },
  { key: 'why_it_exists', content: 'Why it exists' },
  { key: 'used_in', content: 'Used in' },
  { key: 'last_change', content: 'Last change' },
];

// Each dropdown gets a fixed width; without it the box shrinks to the width of its empty value.
const FIELD = xcss({ width: '220px' });

// Select wants each choice as { label, value }; our lists are plain words.
const toOption = (word) => ({ label: word, value: word });

const App = () => {
  // null = still loading; then { objects, actions, declaration, checks } from the gatekeeper.
  const [panel, setPanel] = useState(null);
  // What the builder has picked in the two dropdowns (not saved until they click Save).
  const [object, setObject] = useState(null);
  const [action, setAction] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    // Ask the gatekeeper for the lists, this work item's saved pick, and the matching checks.
    invoke('getPanel').then((data) => {
      setPanel(data);
      setObject(data.declaration?.object ?? null);
      setAction(data.declaration?.action ?? null);
    });
  }, []);

  const save = async () => {
    setSaving(true);
    const result = await invoke('declare', { object, action });
    setPanel({ ...panel, ...result });
    setSaving(false);
  };

  if (panel === null) {
    return <Text>Loading the register…</Text>;
  }

  const { declaration, checks } = panel;

  // DynamicTable wants each row as { key, cells: [{ key, content }, ...] }.
  const rows = checks.map((check) => ({
    key: String(check.id),
    cells: COLUMNS.map((column) => ({ key: column.key, content: check[column.key] })),
  }));

  return (
    <Stack space="space.200">
      <Text>What does this build touch, and what does it do to it?</Text>
      <Inline space="space.200" alignBlock="end" shouldWrap>
        <Box xcss={FIELD}>
          <Label labelFor="object">Object</Label>
          <Select
            inputId="object"
            options={panel.objects.map(toOption)}
            value={object ? toOption(object) : null}
            onChange={(option) => setObject(option.value)}
          />
        </Box>
        <Box xcss={FIELD}>
          <Label labelFor="action">Action</Label>
          <Select
            inputId="action"
            options={panel.actions.map(toOption)}
            value={action ? toOption(action) : null}
            onChange={(option) => setAction(option.value)}
          />
        </Box>
        <Button appearance="primary" isDisabled={!object || !action || saving} onClick={save}>
          Save
        </Button>
      </Inline>
      {declaration ? (
        <>
          <Text>
            Checks already registered for {declaration.object} · {declaration.action}:
          </Text>
          <DynamicTable
            head={{ cells: COLUMNS }}
            rows={rows}
            isLoading={saving}
            emptyView="No check registered for this pair yet"
          />
        </>
      ) : (
        <Text>Pick an object and an action, then Save, to see the checks that already exist.</Text>
      )}
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
