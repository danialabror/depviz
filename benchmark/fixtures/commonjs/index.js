const users = require('./lib/users');

function main() {
  const all = users.listUsers(10);
  const helper = require('./lib/helper');
  return helper.pretty(all);
}

main();
