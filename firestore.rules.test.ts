import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const rules = fs.readFileSync('firestore.rules', 'utf8');
const blueprint = JSON.parse(fs.readFileSync('firebase-blueprint.json', 'utf8'));

test('firestore.rules includes default deny safety net and rules_version 2', () => {
  assert.match(rules, /rules_version = '2';/);
  assert.match(rules, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/);
});

test('firestore.rules enforces email verification, path ID validation, and owner isolation', () => {
  assert.match(rules, /request\.auth\.token\.email_verified == true/);
  assert.match(rules, /isValidId\(userId\)/);
  assert.match(rules, /isValidId\(invoiceId\)/);
  assert.match(rules, /allow list: if false;/);
  assert.match(rules, /existing\(\)\.ownerId == request\.auth\.uid/);
});

test('firestore.rules protects immutable fields, temporal integrity, and array bounds', () => {
  assert.match(rules, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rules, /incoming\(\)\.updatedAt == request\.time/);
  assert.match(rules, /incoming\(\)\.ownerId == existing\(\)\.ownerId/);
  assert.match(rules, /line_items\.size\(\) <= 100/);
  assert.match(rules, /passed_checks\.size\(\) <= 50/);
});

test('firebase-blueprint.json covers all Firestore collections', () => {
  assert.ok(blueprint.firestore['/users/{userId}']);
  assert.ok(blueprint.firestore['/users/{userId}/invoices/{invoiceId}']);
});
