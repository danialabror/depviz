function escapeCell(value) {
  return `"${String(value).replace(/"/g, '""')}"`;
}

exports.toCsv = function (rows) {
  return rows.map((r) => r.map(escapeCell).join(',')).join('\n');
};
