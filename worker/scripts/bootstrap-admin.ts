/**
 * One-time bootstrap: create the first Administrator account.
 *
 * Usage (from the worker/ directory):
 *   node --experimental-strip-types scripts/bootstrap-admin.ts <name> <email> <phone> <password>
 *
 * The password is hashed with the same PBKDF2-SHA256 scheme the Worker uses
 * (100,000 iterations, 16-byte salt) and ONLY the hash is printed. The script
 * prints the SQL to run — it never connects to D1 itself, so no credentials
 * are needed or exposed. Run the printed INSERT with:
 *   wrangler d1 execute academyflow --command "<insert>" --remote
 *
 * Delete this script after the first admin exists; further staff are created
 * through the app (Admin > Staff Management).
 */
import { hashPassword } from '../src/auth.ts';

function esc(s: string): string {
  return s.replace(/'/g, "''");
}

async function main(): Promise<void> {
  const [name, email, phone, password] = process.argv.slice(2);
  if (!name || !email || !phone || !password) {
    console.error('Usage: node --experimental-strip-types scripts/bootstrap-admin.ts <name> <email> <phone> <password>');
    process.exit(1);
  }
  if (password.length < 10 || !/[a-zA-Z]/.test(password) || !/\d/.test(password)) {
    console.error('Password must be at least 10 characters with letters and digits.');
    process.exit(1);
  }

  const id = crypto.randomUUID();
  const hash = await hashPassword(password);

  const sql =
    `INSERT INTO staff (id, name, role, email, phone, status, password_hash, token_version) ` +
    `VALUES ('${id}', '${esc(name)}', 'Administrator', '${esc(email.trim().toLowerCase())}', ` +
    `'${esc(phone)}', 'active', '${hash}', 1);`;

  console.log('\nRun this command to create the administrator:\n');
  console.log(`wrangler d1 execute academyflow --remote --command "${sql.replace(/"/g, '\\"')}"`);
  console.log('\nThen verify with:');
  console.log(`wrangler d1 execute academyflow --remote --command "SELECT id, name, role, email, status FROM staff WHERE id = '${id}'"`);
  console.log('\nDelete this script once the admin signs in successfully.');
}

void main();
