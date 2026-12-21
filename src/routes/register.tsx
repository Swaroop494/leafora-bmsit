import { createFileRoute, redirect } from "@tanstack/react-router";

// Students no longer register separately: the first USN sign-in creates the account.
// Kept so old links and bookmarks land on the sign-in page.
export const Route = createFileRoute("/register")({
  beforeLoad: () => {
    throw redirect({ to: "/login" });
  },
});
