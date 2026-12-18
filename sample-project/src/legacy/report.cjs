const { sum } = require('../utils/math');
const csv = require('./csv.cjs');

function buildSalesReport() {
  const totals = [120000, 85000, 43000];
  return csv.toCsv([['total', sum(totals)]]);
}

module.exports = { buildSalesReport };
