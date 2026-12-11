const fs = require('fs');
const { loadRules, buildReport } = require('./evaluate');

const transactionsPath = 'data/transactions.json';
const rulesPath = 'data/rules.csv';

try {
    const rules = loadRules(rulesPath);
    const transactionsData = fs.readFileSync(transactionsPath, 'utf8').replace(/^\uFEFF/, ''); //remove Byte order mark
    const data = JSON.parse(transactionsData);

    if (!data || !Array.isArray(data.transactions)) {
        throw new Error('transactions.json needs a "transactions" array');
    }
    console.log(buildReport(data.transactions, rules));
}
catch (error) {
    console.error('Error:', error.message);
    process.exit(1);
}
