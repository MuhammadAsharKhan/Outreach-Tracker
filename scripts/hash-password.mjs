import { hash } from "bcryptjs";

const password = process.argv[2];

if (!password) {
  console.error('Usage: npm run hash-password -- "my password"');
  process.exit(1);
}

if (password.length < 10) {
  console.warn("Warning: use a longer password (12+ characters) for a private tracker.");
}

const rounds = 12;
const hashed = await hash(password, rounds);

console.log("Set this as OWNER_PASSWORD_HASH. Nothing was written to disk.");
console.log("");
console.log(hashed);
