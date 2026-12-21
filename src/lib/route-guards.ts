import { redirect } from "@tanstack/react-router";
import { apiFetch, fetchCurrentUser, safeInternalRedirect, type AuthUser } from "./auth";
import { checkServerAdminFn, getServerSessionFn } from "./auth-server";

function loginRedirect(location: { href: string; pathname?: string; searchStr?: string }) {
  const fromPath =
    location.pathname != null ? `${location.pathname}${location.searchStr ?? ""}` : location.href;
  return redirect({
    to: "/login",
    search: { redirect: safeInternalRedirect(fromPath, "/") },
    replace: true,
  });
}

export async function requireAuthBeforeLoad({
  location,
}: {
  location: { href: string; pathname?: string; searchStr?: string };
}): Promise<{ user: AuthUser }> {
  const user =
    typeof window === "undefined" ? await getServerSessionFn() : await fetchCurrentUser();

  if (!user) {
    throw loginRedirect(location);
  }

  return { user };
}

export async function requireAdminBeforeLoad({
  location,
}: {
  location: { href: string; pathname?: string; searchStr?: string };
}): Promise<{ user: AuthUser; forbidden: boolean }> {
  if (typeof window === "undefined") {
    const check = await checkServerAdminFn();
    if (check.status === 401 || !check.user) {
      throw loginRedirect(location);
    }
    return { user: check.user, forbidden: check.status === 403 };
  }

  const user = await fetchCurrentUser();
  if (!user) {
    throw loginRedirect(location);
  }

  const adminRes = await apiFetch("/admin/campus");
  if (adminRes.status === 401) {
    throw loginRedirect(location);
  }
  return { user, forbidden: adminRes.status === 403 || user.role !== "admin" };
}
