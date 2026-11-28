import { requireAdmin } from "@/lib/admin/auth";
import { createServiceClient } from "@/lib/supabase/server";
import {
  AdminBtn,
  AdminCard,
  AdminPageHeader,
  AdminRow,
  AdminStatusActions,
  AdminStatusTabs,
  AdminTable,
  AdminThumb,
  EmptyState,
  formatAdminDateTime,
  formatAdminMoney,
} from "@/components/admin/AdminUi";
import { applyStatusFilter, countStatusTabs, parseStatusTab, statusLabel } from "@/lib/admin/status";
import {
  activateCharacter,
  archiveCharacter,
  deactivateCharacter,
  restoreCharacter,
  deleteCharacter,
} from "./actions";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  await requireAdmin();
  const sp = await searchParams;
  const tab = parseStatusTab(sp.status);
  const supabase = createServiceClient();
  let query = supabase
    .from("characters")
    .select("c_id,c_name,c_aver_salary,c_status,c_img_male,c_img_female,created_at")
    .order("c_id", { ascending: false });
  query = applyStatusFilter(query, "c_status", tab);
  const [{ data: rows }, counts] = await Promise.all([
    query,
    countStatusTabs(supabase, "characters", "c_status"),
  ]);

  return (
    <>
      <AdminPageHeader title="Characters" actions={<AdminBtn href="/admin/characters/new">Add character</AdminBtn>} />
      <AdminStatusTabs basePath="/admin/characters" current={tab} counts={counts} />
      <AdminCard>
        <div className="card-body p-0">
          {!rows?.length ? (
            <EmptyState message="No characters in this view." />
          ) : (
            <AdminTable headers={["Name", "Salary", "Status", "Created", ""]}>
              {rows.map((r) => {
                const href = `/admin/characters/${r.c_id}`;
                return (
                  <AdminRow key={r.c_id} href={href}>
                    <td className="admin-table-primary">
                      <div className="admin-entity-cell">
                        <AdminThumb
                          folder="characters"
                          filename={r.c_img_male || r.c_img_female}
                          alt=""
                        />
                        <div className="admin-entity-text">
                          <span className="admin-entity-title">{r.c_name}</span>
                        </div>
                      </div>
                    </td>
                    <td>{formatAdminMoney(r.c_aver_salary)}</td>
                    <td>{statusLabel(r.c_status)}</td>
                    <td className="admin-table-date">{formatAdminDateTime(r.created_at)}</td>
                    <td className="admin-table-actions">
                      <AdminStatusActions
                        status={r.c_status}
                        editHref={href}
                        onActivate={activateCharacter.bind(null, r.c_id)}
                        onDeactivate={deactivateCharacter.bind(null, r.c_id)}
                        onArchive={archiveCharacter.bind(null, r.c_id)}
                        onRestore={restoreCharacter.bind(null, r.c_id)}
                        onDelete={deleteCharacter.bind(null, r.c_id)}
                      />
                    </td>
                  </AdminRow>
                );
              })}
            </AdminTable>
          )}
        </div>
      </AdminCard>
    </>
  );
}
