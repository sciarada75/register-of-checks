// Part 1 — the fixed lists (like an Excel dropdown).
// The builder can only pick these words, so two teams always write "expense claim" the same way
// and the filter can match them exactly. The gatekeeper refuses anything that is not on a list.
export const OBJECTS = ['expense claim', 'invoice', 'employee record', 'customer refund'];

export const ACTIONS = ['read', 'decide', 'change', 'notify', 'pay'];

// What the app shows where a person used to be, once Atlassian reports their account closed (privacy report).
export const FORMER_USER = 'Former user (account closed)';
