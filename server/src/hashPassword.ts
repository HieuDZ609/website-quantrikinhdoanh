import { hashPassword } from './auth.js';

const password = process.argv[2];
if (!password) {
  console.error('Cách dùng: npm run hash-password -- "mat_khau_cua_ban"');
  process.exit(1);
}
console.log(hashPassword(password));
