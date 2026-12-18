import { redirect } from "next/navigation";

const adminConsoleUrl = process.env.NEXT_PUBLIC_ADMIN_CONSOLE_URL || "http://localhost:3001";

export default function LegacyAdminAccessRedirect() {
  redirect(`${adminConsoleUrl.replace(/\/$/, "")}/setup`);
}
