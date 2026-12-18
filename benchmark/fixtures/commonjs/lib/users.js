const { query } = require('./db');
const db = require('./db');
const log = require('./log');

exports.findUser = function (id) {
  log('find ' + id);
  return query('SELECT ' + id);
};

exports.listUsers = (limit) => {
  db.connect();
  return [1, 2, 3].slice(0, limit).map(exports.findUser);
};
