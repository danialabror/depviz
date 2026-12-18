const config = require('./config');

function connect() {
  return { url: config.url, query };
}

function query(sql) {
  return connect() && sql;
}

module.exports = { connect, query };
