const fs = require('fs');

const allFields = ['transaction_id', 'timestamp', 'timestamp.hour', 'amount', 'currency',
  'country', 'customer_id', 'account_type', 'transaction_type'];
const numberFields = ['amount', 'timestamp.hour'];
const operators = ['gt', 'lt', 'eq', 'neq', 'in'];
const severities = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

// split a csv line by comma, but we need to avoid when the comma is inside quotes
function splitLine(line) {
  const parts = [];
  let current = '';
  let inQuotes = false;

  for (const ch of line) {
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      parts.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  parts.push(current.trim());
  return parts;
}

// read the rules file, if any rule is wrong we stop with an error
function loadRules(path) {
  const text = fs.readFileSync(path, 'utf8').replace(/^\uFEFF/, '');
  const lines = text.split(/\r?\n/);

  // header line
  if (!lines[0].startsWith('rule_id,')) {
    throw new Error('rules file has no header line');
  }

  const rules = [];
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === '') continue;

    const line = 'rules line ' + (i + 1) + ': ';
    const p = splitLine(lines[i]);
    if (p.length !== 6) throw new Error(line + 'expected 6 columns, got ' + p.length);

    const rule = { id: p[0], field: p[2], operator: p[3], value: p[4], severity: p[5] };

    if (!allFields.includes(rule.field)) throw new Error(line + 'unknown field ' + rule.field);
    if (!operators.includes(rule.operator)) throw new Error(line + 'unknown operator ' + rule.operator);
    if (!severities.includes(rule.severity)) throw new Error(line + 'unknown severity ' + rule.severity);
    if (rule.value === '') throw new Error(line + 'value is empty');

    // now check valid value
    if (!numberFields.includes(rule.field) && (rule.operator === 'gt' || rule.operator === 'lt')) {
      throw new Error(line + 'gt and lt only work on numbers');
    }
    if (numberFields.includes(rule.field)) {
      const values = rule.value.split(',');
      for (const v of values) {
        if (v.trim() === '' || isNaN(Number(v))) throw new Error(line + v + ' is not a number');
      }
    }

    for (const r of rules) {
      if (r.id === rule.id) throw new Error(line + 'rule id ' + rule.id + ' is repeated');
    }
    rules.push(rule);
  }

  // sort by rule id
  rules.sort((a, b) => (a.id < b.id ? -1 : 1));
  return rules;
}



// check hour of timestamp
function getHour(time) {
  // we need to check if timestamp is valid or not, 2026-12-11T08:30:00.123456+05:30
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(time)) return undefined;

  // check day and hour
  const day = time.slice(0, 10);
  if (new Date(day).toISOString().slice(0, 10) !== day) return undefined;
  if (Number(time.slice(11, 13)) > 23) return undefined;

  //check date
  const date = new Date(time);
  if (isNaN(date)) return undefined;
  return date.getUTCHours();
}

// return true if the transaction breaks the rule
function isBreached(rule, transaction, name) {
  let actual;
  if (rule.field === 'timestamp.hour') {
    actual = getHour(transaction.timestamp);
  } else {
    actual = transaction[rule.field];
  }

  // check if the data fields are valid with actual datatypes
  const wantNumber = numberFields.includes(rule.field);
  if ((wantNumber && typeof actual !== 'number') || (!wantNumber && typeof actual !== 'string')) {
    console.error('warning: ' + (name || transaction.transaction_id) + ' has bad ' + rule.field + ', skipping rule ' + rule.id);
    return false;
  }

  // the value in the csv is text, so change it to what we need
  let expected = rule.value;
  if (rule.operator === 'in') expected = rule.value.split(',').map((v) => v.trim());
  if (wantNumber) expected = Array.isArray(expected) ? expected.map(Number) : Number(expected);

  if (rule.operator === 'gt') return actual > expected;
  if (rule.operator === 'lt') return actual < expected;
  if (rule.operator === 'eq') return actual === expected;
  if (rule.operator === 'neq') return actual !== expected;
  return expected.includes(actual);
}

// per line trasaction report
function buildReport(transactions, rules) {
  const lines = ['Transaction    Breached Rules'];

  for (let i = 0; i < transactions.length; i++) {
    const t = transactions[i];
    const isObject = t !== null && typeof t === 'object';

    // if there is no id we show the row number
    let name = '<row ' + (i + 1) + '>';
    if (isObject && t.transaction_id) name = t.transaction_id;

    const breached = [];
    if (isObject) {
      for (const rule of rules) {
        if (isBreached(rule, t, name)) breached.push(rule.id + ' (' + rule.severity + ')');
      }
    } else {
      console.error('warning: ' + name + ' is not a transaction, skipping it');
    }

    lines.push(name + '    ' + (breached.length > 0 ? breached.join(', ') : 'none'));
  }

  return lines.join('\n');
}

module.exports = { splitLine, loadRules, isBreached, buildReport };
