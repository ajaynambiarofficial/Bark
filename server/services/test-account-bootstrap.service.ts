import { eq } from "drizzle-orm";
import { hashPassword } from "../auth/password.js";
import { env } from "../config/env.js";
import { db } from "../db/client.js";
import { roles, users } from "../db/schema.js";

const testAccounts = [
  {
    employeeCode: "BARK-TEST-MANAGER-001",
    email: env.TEST_MANAGER_EMAIL,
    password: env.TEST_MANAGER_PASSWORD,
    displayName: "Bark Test Manager",
    roleKey: "sales-manager",
    department: "Bark Testing",
    assignment: "Manager view",
    clearanceLevel: 60,
  },
  {
    employeeCode: "BARK-TEST-AGENT-001",
    email: env.TEST_AGENT_EMAIL,
    password: env.TEST_AGENT_PASSWORD,
    displayName: "Bark Test Agent",
    roleKey: "sales-agent",
    department: "Bark Testing",
    assignment: "Agent view",
    clearanceLevel: 10,
  },
  {
    employeeCode: "BARK-TEST-OUTSOURCE-001",
    email: env.TEST_OUTSOURCE_EMAIL,
    password: env.TEST_OUTSOURCE_PASSWORD,
    displayName: "Bark Test Outsource Agent",
    roleKey: "outsource-agent",
    department: "Bark Testing",
    assignment: "Outsource view",
    clearanceLevel: 10,
  },
] as const;

export async function bootstrapTestAccounts() {
  const configured = testAccounts.filter(({ email, password }) => Boolean(email || password));
  if (!configured.length) return;
  if (configured.length !== testAccounts.length || testAccounts.some(({ email, password }) => !email || !password)) {
    throw new Error("Configure all three test account emails and passwords together, or leave them all unset.");
  }

  for (const account of testAccounts) {
    const email = account.email!.toLowerCase();
    const [role] = await db.select({ id: roles.id }).from(roles).where(eq(roles.key, account.roleKey)).limit(1);
    if (!role) throw new Error(`Cannot create ${account.roleKey} test account: role is missing. Run the database seed first.`);

    const [existingCode] = await db.select({ id: users.id, email: users.email, roleId: users.roleId })
      .from(users).where(eq(users.employeeCode, account.employeeCode)).limit(1);
    if (existingCode) {
      if (existingCode.email.toLowerCase() !== email || existingCode.roleId !== role.id) {
        throw new Error(`The ${account.roleKey} test employee code is already assigned to another account.`);
      }
      continue;
    }

    const [existingEmail] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
    if (existingEmail) throw new Error(`The ${account.roleKey} test email is already assigned to another account.`);

    await db.insert(users).values({
      employeeCode: account.employeeCode,
      email,
      displayName: account.displayName,
      passwordHash: await hashPassword(account.password!),
      roleId: role.id,
      department: account.department,
      assignment: account.assignment,
      clearanceLevel: account.clearanceLevel,
    });
  }
}
