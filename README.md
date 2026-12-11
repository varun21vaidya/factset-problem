# Transaction Compliance Evaluator

Reads `transactions.json` and `rules.csv` and prints which rules each transaction breaches.
Plain Node.js, no packages to install.

## How to run

    npm start

Needs Node 18 or later.

## How to run the tests

    npm test

## How it works

- `src/index.js` reads the two files and prints the report.
- `src/evaluate.js` has the logic:
  - `loadRules` reads the CSV into a list of rules, sorted by rule_id.
  - `isBreached` checks one rule against one transaction.
  - `buildReport` goes through each transaction and builds the output lines.
- `test/evaluate.test.js` has the tests.

## Assumptions and unexpected data

- A bad rules file stops the program with an error, because a wrong rule would make every result wrong. This covers: missing or wrong header, wrong number of columns, unknown field, unknown operator, unknown severity, empty value, a non-number value on `amount` or `timestamp.hour`, `gt`/`lt` on a text field, and a repeated rule_id.
- A transaction with a bad field (missing, `amount` as text, timestamp with no time zone, or an impossible date like 30 Feb or hour 24) does not stop the program. The rule that needs that field is skipped and a warning goes to stderr. The transaction is still printed.
- A transaction with no `transaction_id` is printed as `<row N>`. An entry that is not an object (like `null`) is printed as `<row N>  none` with a warning.
- A transaction whose rules were skipped can print `none`, so check stderr for warnings.
- `amount` and `timestamp.hour` are compared as numbers. All other fields are compared as exact, case-sensitive text.
- The after-hours rule is strictly greater than 22, so 22:30 does not breach.
- Timestamps with an offset like `+05:30` are converted to UTC.
- Quoted values containing a comma (like `"IR,KP,SY"`) are supported. Escaped quotes and multi-line values are not.
- Rule ids are sorted as text, which works for ids like R001, R002.

## What I would do next

- Show skipped rules in the output (for example `incomplete`), not only as a warning on stderr, so a transaction with bad data is never reported as clean.
- Use a proper CSV library to support escaped quotes and multi-line values.
- Add more operators (such as `gte`, `lte`) with a boundary test for each.
- Add a test that runs the whole program on files with bad data.
- Support a larger input by reading transactions as a stream.

## Tools used

- Node.js and its built-in test runner.
- Took help: Copilot was used to generate some test cases and this README. 

## Time taken

About 1 hour 20 minutes, including time spent reviewing.