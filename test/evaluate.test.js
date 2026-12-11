const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { splitLine, loadRules, isBreached, buildReport } = require('../src/evaluate');

const header = 'rule_id,rule_name,field,operator,value,severity\n';
const dataFolder = path.join(__dirname, '..', 'data');

// write the text to a temp file and load it as rules
function loadText(text) {
  const file = path.join(os.tmpdir(), 'rules-test-' + process.pid + '.csv');
  fs.writeFileSync(file, text);
  return loadRules(file);
}

// check that a bad rule line makes loadRules throw
function expectBad(line) {
  assert.throws(() => loadText(header + line), Error, line);
}

test('gt and lt are strict', () => {
  const gt = { id: 'R1', field: 'amount', operator: 'gt', value: '10000' };
  assert.strictEqual(isBreached(gt, { amount: 10000 }), false);
  assert.strictEqual(isBreached(gt, { amount: 10001 }), true);

  const lt = { id: 'R2', field: 'amount', operator: 'lt', value: '1000' };
  assert.strictEqual(isBreached(lt, { amount: 1000 }), false);
  assert.strictEqual(isBreached(lt, { amount: 999 }), true);
});

test('eq, neq and in are case-sensitive', () => {
  const eq = { id: 'R1', field: 'account_type', operator: 'eq', value: 'BUSINESS' };
  assert.strictEqual(isBreached(eq, { account_type: 'BUSINESS' }), true);
  assert.strictEqual(isBreached(eq, { account_type: 'business' }), false);

  const neq = { id: 'R2', field: 'currency', operator: 'neq', value: 'USD' };
  assert.strictEqual(isBreached(neq, { currency: 'EUR' }), true);
  assert.strictEqual(isBreached(neq, { currency: 'USD' }), false);

  const inRule = { id: 'R3', field: 'country', operator: 'in', value: 'IR,KP,SY' };
  assert.strictEqual(isBreached(inRule, { country: 'KP' }), true);
  assert.strictEqual(isBreached(inRule, { country: 'kp' }), false);
  assert.strictEqual(isBreached(inRule, { country: 'US' }), false);
});

test('timestamp.hour uses UTC', () => {
  const rule = { id: 'R1', field: 'timestamp.hour', operator: 'gt', value: '22' };
  assert.strictEqual(isBreached(rule, { timestamp: '2024-01-15T22:59:00Z' }), false);
  assert.strictEqual(isBreached(rule, { timestamp: '2024-01-15T23:00:00Z' }), true);
  // 04:30 at +05:30 is 23:00 UTC
  assert.strictEqual(isBreached(rule, { timestamp: '2024-01-16T04:30:00+05:30' }), true);
});

test('bad data does not crash and does not breach', () => {
  const amountRule = { id: 'R1', field: 'amount', operator: 'gt', value: '10' };
  assert.strictEqual(isBreached(amountRule, { transaction_id: 'T', amount: '5000' }), false);
  assert.strictEqual(isBreached(amountRule, { transaction_id: 'T' }), false);

  const hourRule = { id: 'R2', field: 'timestamp.hour', operator: 'gt', value: '22' };
  assert.strictEqual(isBreached(hourRule, { transaction_id: 'T', timestamp: '2024-01-15T23:00:00' }), false);
  assert.strictEqual(isBreached(hourRule, { transaction_id: 'T', timestamp: 'nonsense' }), false);
});

test('impossible timestamps are treated as bad data', () => {
  const rule = { id: 'R1', field: 'timestamp.hour', operator: 'gt', value: '-1' };
  assert.strictEqual(isBreached(rule, { transaction_id: 'T', timestamp: '2024-02-30T23:00:00Z' }), false);
  assert.strictEqual(isBreached(rule, { transaction_id: 'T', timestamp: '2024-01-15T24:00:00Z' }), false);
  assert.strictEqual(isBreached(rule, { transaction_id: 'T', timestamp: '2024-01-15T00:00:00Z' }), true);
});

test('splitLine keeps quoted commas together', () => {
  assert.deepStrictEqual(splitLine('a,"b,c",d'), ['a', 'b,c', 'd']);
});

test('rules with the wrong columns or operator throw', () => {
  expectBad('R1,x,amount,gte,5,LOW');
  expectBad('R1,x,country,in,IR,KP,LOW');
});

test('rules with a bad value throw', () => {
  expectBad('R1,x,amount,gt,,LOW'); // empty value
  expectBad('R1,x,amount,gt,abc,LOW'); // not a number
  expectBad('R1,x,amount,in,"5,abc",LOW'); // bad number inside a list
});

test('gt and lt on a text field throw', () => {
  expectBad('R1,x,country,gt,IR,LOW');
  expectBad('R1,x,currency,lt,USD,LOW');
});

test('unknown severity throws', () => {
  expectBad('R1,x,amount,gt,5,SEVERE');
});

test('unknown field throws', () => {
  expectBad('R1,x,amout,gt,5,LOW');
});

test('duplicate rule_id throws', () => {
  expectBad('R1,x,amount,gt,5,LOW\nR1,y,amount,lt,2,LOW');
});

test('missing header throws', () => {
  assert.throws(() => loadText('R1,x,amount,gt,5,LOW\nR2,y,amount,lt,2,LOW'));
});

test('rules file with Windows line endings and a BOM loads', () => {
  const rules = loadText('\uFEFF' + header.replace('\n', '\r\n') + 'R1,x,amount,gt,5,LOW\r\n');
  assert.strictEqual(rules.length, 1);
  assert.strictEqual(rules[0].severity, 'LOW');
});

test('a null transaction does not stop the others', () => {
  const rules = loadText(header + 'R1,x,amount,gt,5,LOW');
  const report = buildReport([null, { transaction_id: 'T2', amount: 10 }], rules);
  assert.strictEqual(report, 'Transaction    Breached Rules\n<row 1>    none\nT2    R1 (LOW)');
});

test('a transaction with no id is shown as <row N>', () => {
  const rules = loadText(header + 'R1,x,amount,gt,5,LOW');
  const report = buildReport([{ amount: 10 }], rules);
  assert.strictEqual(report, 'Transaction    Breached Rules\n<row 1>    R1 (LOW)');
});

test('sample files give the expected output', () => {
  const rules = loadRules(path.join(dataFolder, 'rules.csv'));
  const data = JSON.parse(fs.readFileSync(path.join(dataFolder, 'transactions.json'), 'utf8'));

  const expected = [
    'Transaction    Breached Rules',
    'TXN001    R001 (HIGH), R003 (MEDIUM), R006 (MEDIUM)',
    'TXN002    R002 (HIGH), R005 (LOW), R007 (LOW), R008 (LOW)',
    'TXN003    R005 (LOW)',
    'TXN004    R001 (HIGH), R002 (HIGH), R003 (MEDIUM), R006 (MEDIUM), R007 (LOW)',
    'TXN005    R002 (HIGH), R008 (LOW)',
    'TXN006    R005 (LOW)',
    'TXN007    R001 (HIGH), R004 (CRITICAL), R006 (MEDIUM), R007 (LOW)',
    'TXN008    R001 (HIGH), R002 (HIGH), R003 (MEDIUM), R006 (MEDIUM), R007 (LOW), R008 (LOW)',
  ].join('\n');

  assert.strictEqual(buildReport(data.transactions, rules), expected);
});
