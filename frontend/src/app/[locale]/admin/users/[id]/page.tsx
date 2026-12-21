"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { ApiError, getErrorMessage } from "@/lib/apiClient";
import { deleteAdminUser, getAdminUser, setAdminUserRole } from "@/lib/adminApi";
import type { AdminUserActivity, AdminUserDetails } from "@/lib/adminApi";
import { UserRole } from "@/lib/userRole";
import { AdminUserRestrictionPanel } from "@/components/AdminUserRestrictionPanel";
import { AdminUserSpotsCarousel } from "@/components/AdminUserSpotsCarousel";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ErrorMessage } from "@/components/ErrorMessage";
import { StatusMessage } from "@/components/StatusMessage";
import { useToast } from "@/hooks/useToast";
import { useAuthStore } from "@/store/useAuthStore";

type LoadState =
  | { status: "loading" }
  | { status: "success"; user: AdminUserDetails }
  | { status: "notFound" }
  | { status: "error"; message: string };

const ACTIVITY_FIELDS: (keyof AdminUserActivity)[] = [
  "spotsApproved",
  "spotsPending",
  "spotsRejected",
  "comments",
  "checkIns",
  "ratings",
  "reportsFiled",
];

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col">
      <span className="text-xs text-dim">{label}</span>
      <span className="text-sm">{value}</span>
    </div>
  );
}

function AdminUserDetailsContent({ id }: { id: string }) {
  const t = useTranslations("AdminUserDetails");
  const tUsers = useTranslations("AdminUsers");
  const format = useFormatter();
  const showToast = useToast();
  const router = useRouter();
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [confirmingRoleChange, setConfirmingRoleChange] = useState(false);
  const [changingRole, setChangingRole] = useState(false);
  const [roleError, setRoleError] = useState<string | null>(null);
  const [editingRestriction, setEditingRestriction] = useState(false);
  const currentUserId = useAuthStore((state) => state.user?.id);

  useEffect(() => {
    const controller = new AbortController();

    getAdminUser(id, controller.signal)
      .then((user) => setState({ status: "success", user }))
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 404) {
          setState({ status: "notFound" });
        } else {
          setState({ status: "error", message: getErrorMessage(err, t("unknownError")) });
        }
      });

    return () => controller.abort();
  }, [id, t]);

  async function handleRoleChange(newRole: UserRole) {
    setConfirmingRoleChange(false);
    setRoleError(null);
    setChangingRole(true);
    try {
      const updated = await setAdminUserRole(id, newRole);
      setState((current) =>
        current.status === "success" ? { ...current, user: { ...current.user, role: updated.role } } : current,
      );
      showToast(t("toastRoleChanged"));
    } catch (err) {
      setRoleError(getErrorMessage(err, t("roleChangeError")));
    } finally {
      setChangingRole(false);
    }
  }

  async function handleDelete() {
    setConfirmingDelete(false);
    setDeleteError(null);
    setDeleting(true);
    try {
      await deleteAdminUser(id);
      showToast(t("toastDeleted"));
      router.push("/admin/users");
    } catch (err) {
      setDeleteError(getErrorMessage(err, t("deleteError")));
      setDeleting(false);
    }
  }

  // The backend refuses an admin changing their own role, so the control isn't offered.
  const showRoleChange = state.status === "success" && state.user.id !== currentUserId;
  // Admins can't be deleted or restricted until demoted — the backend refuses both.
  const showDelete = state.status === "success" && state.user.role !== UserRole.Admin;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 p-8">
      <Link
        href="/admin/users"
        aria-label={t("backToUsers")}
        title={t("backToUsers")}
        className="btn-quiet self-start rounded-full px-3 py-1 text-2xl leading-none"
      >
        ←
      </Link>

      {state.status === "loading" ? (
        <StatusMessage>{t("loading")}</StatusMessage>
      ) : state.status === "notFound" ? (
        <p className="text-sm text-dim">{t("notFound")}</p>
      ) : state.status === "error" ? (
        <ErrorMessage>{state.message}</ErrorMessage>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-2xl font-semibold">{state.user.displayName}</h1>
            <span
              className={`rounded-full px-3 py-1 text-xs font-medium ${
                state.user.role === UserRole.Admin ? "bg-trail text-on-trail" : "bg-contour text-ink"
              }`}
            >
              {state.user.role === UserRole.Admin ? tUsers("roleAdmin") : tUsers("roleUser")}
            </span>
          </div>

          <section className="flex flex-col gap-3 rounded-2xl bg-card p-4">
            <h2 className="text-sm font-semibold">{t("accountHeading")}</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label={t("email")} value={state.user.email} />
              <Field label={t("emailVerified")} value={state.user.isEmailVerified ? t("yes") : t("no")} />
              <Field
                label={t("registeredAt")}
                value={format.dateTime(new Date(state.user.createdAt), { dateStyle: "medium" })}
              />
              <Field label={t("hasPassword")} value={state.user.hasPassword ? t("yes") : t("no")} />
              <Field
                label={t("linkedProviders")}
                value={state.user.linkedProviders.length > 0 ? state.user.linkedProviders.join(", ") : t("none")}
              />
            </div>
          </section>

          <section className="flex flex-col gap-3 rounded-2xl bg-card p-4">
            <h2 className="text-sm font-semibold">{t("activityHeading")}</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {ACTIVITY_FIELDS.map((field) => (
                <Field key={field} label={t(`activity.${field}`)} value={String(state.user.activity[field])} />
              ))}
            </div>
          </section>

          <AdminUserSpotsCarousel userId={state.user.id} />

          {showRoleChange || showDelete ? (
            <section className="flex flex-col gap-3 rounded-2xl bg-card p-4">
              <h2 className="text-sm font-semibold">{t("actionsHeading")}</h2>
              {roleError ? <ErrorMessage>{roleError}</ErrorMessage> : null}
              {deleteError ? <ErrorMessage>{deleteError}</ErrorMessage> : null}
              <div className="flex flex-wrap gap-2">
                {showRoleChange ? (
                  <button
                    onClick={() => setConfirmingRoleChange(true)}
                    disabled={changingRole}
                    className="btn-solid rounded-full px-4 py-2 text-sm font-medium disabled:opacity-50"
                  >
                    {state.user.role === UserRole.Admin ? t("demoteButton") : t("promoteButton")}
                  </button>
                ) : null}
                {showDelete ? (
                  <button
                    onClick={() => setEditingRestriction(true)}
                    disabled={editingRestriction}
                    className="btn-secondary rounded-full border border-contour px-4 py-2 text-sm font-medium disabled:opacity-50"
                  >
                    {state.user.activeRestriction ? t("editRestrictionButton") : t("restrictButton")}
                  </button>
                ) : null}
                {showDelete ? (
                  <button
                    onClick={() => setConfirmingDelete(true)}
                    disabled={deleting}
                    className="btn-danger rounded-full px-4 py-2 text-sm font-medium disabled:opacity-50 sm:ml-auto"
                  >
                    {t("deleteButton")}
                  </button>
                ) : null}
              </div>
              {showDelete ? (
                <AdminUserRestrictionPanel
                  userId={state.user.id}
                  displayName={state.user.displayName}
                  restriction={state.user.activeRestriction}
                  onChange={(activeRestriction) =>
                    setState((current) =>
                      current.status === "success"
                        ? { ...current, user: { ...current.user, activeRestriction } }
                        : current,
                    )
                  }
                  editing={editingRestriction}
                  onEditingEnd={() => setEditingRestriction(false)}
                />
              ) : null}
            </section>
          ) : null}

          {confirmingRoleChange ? (
            state.user.role === UserRole.Admin ? (
              <ConfirmDialog
                title={t("demoteConfirmTitle")}
                message={t("demoteConfirmMessage", { name: state.user.displayName })}
                confirmLabel={t("demoteButton")}
                onConfirm={() => handleRoleChange(UserRole.User)}
                onCancel={() => setConfirmingRoleChange(false)}
              />
            ) : (
              <ConfirmDialog
                title={t("promoteConfirmTitle")}
                message={t("promoteConfirmMessage", { name: state.user.displayName })}
                confirmLabel={t("promoteButton")}
                onConfirm={() => handleRoleChange(UserRole.Admin)}
                onCancel={() => setConfirmingRoleChange(false)}
              />
            )
          ) : null}

          {confirmingDelete ? (
            <ConfirmDialog
              title={t("deleteConfirmTitle")}
              message={t("deleteConfirmMessage", { name: state.user.displayName })}
              confirmLabel={t("deleteButton")}
              onConfirm={handleDelete}
              onCancel={() => setConfirmingDelete(false)}
            />
          ) : null}
        </>
      )}
    </div>
  );
}

export default function AdminUserDetailsPage() {
  const params = useParams<{ id: string }>();
  return <AdminUserDetailsContent id={params.id} />;
}
