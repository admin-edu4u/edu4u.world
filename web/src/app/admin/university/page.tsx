import { Suspense } from "react";
import { requireAdmin } from "@/lib/admin/auth";
import { createServiceClient } from "@/lib/supabase/server";
import {
  AdminBtn,
  AdminCard,
  AdminPageHeader,
  AdminPagination,
  AdminRow,
  AdminStatusActions,
  AdminStatusTabs,
  AdminTable,
  AdminThumb,
  EmptyState,
  formatAdminDateTime,
  labelFromMap,
} from "@/components/admin/AdminUi";
import { AdminListSearch } from "@/components/admin/AdminListSearch";
import { pageRange, parsePagination } from "@/lib/admin/pagination";
import { listSearchOrFilter, parseListSearchQuery } from "@/lib/admin/listSearch";
import { applyStatusFilter, countStatusTabs, parseStatusTab, statusLabel } from "@/lib/admin/status";
import {
  activateUniversity,
  archiveUniversity,
  deactivateUniversity,
  restoreUniversity,
  deleteUniversity,
} from "./actions";
import { COUNTRY_OPTIONS } from "@/lib/admin/constants";
import { formatUniversityLocation, universityCountryName } from "@/lib/universityLocation";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string; perPage?: string; q?: string }>;
}) {
  await requireAdmin();
  const sp = await searchParams;
  const tab = parseStatusTab(sp.status);
  const { page, perPage } = parsePagination(sp);
  const q = parseListSearchQuery(sp.q);
  const { from, to } = pageRange(page, perPage);
  const keep = {
    status: tab === "active" ? undefined : tab,
    q: q || undefined,
  };
  const supabase = createServiceClient();
  let query = supabase
    .from("universities")
    .select("u_id,u_name,u_type,u_status,u_country,u_state,u_logo,created_at", { count: "exact" })
    .order("u_id", { ascending: false });
  query = applyStatusFilter(query, "u_status", tab);
  const searchFilter = listSearchOrFilter(["u_name"], q, "u_id");
  if (searchFilter) query = query.or(searchFilter);
  const [{ data: rows, count }, { data: types }, { data: states }, counts] = await Promise.all([
    query.range(from, to),
    supabase.from("university_type").select("ut_id,ut_name"),
    supabase.from("states").select("state_id,state_name").eq("state_status", 1),
    countStatusTabs(supabase, "universities", "u_status"),
  ]);
  const typeMap = new Map((types || []).map((t) => [t.ut_id, t.ut_name]));
  const stateMap = new Map((states || []).map((s) => [s.state_id, s.state_name]));
  const countryMap = new Map(COUNTRY_OPTIONS.map((c) => [Number(c.value), c.label]));
  const total = count ?? 0;

  return (
    <>
      <AdminPageHeader
        title="Universities"
        actions={
          <div className="admin-actions admin-page-header-tools">
            <Suspense fallback={null}>
              <AdminListSearch
                basePath="/admin/university"
                placeholder="Search university name or id…"
                keep={{
                  status: tab === "active" ? undefined : tab,
                  perPage: perPage !== 25 ? perPage : undefined,
                }}
              />
            </Suspense>
            <AdminBtn href="/admin/university/new">Add university</AdminBtn>
          </div>
        }
      />
      <AdminStatusTabs
        basePath="/admin/university"
        current={tab}
        keep={{ perPage, q: q || undefined }}
        counts={counts}
      />
      <AdminCard>
        <div className="card-body p-0">
          {!rows?.length ? (
            <EmptyState message={q ? "No universities match your search." : "No universities in this view."} />
          ) : (
            <AdminTable headers={["Name", "Type", "Location", "Status", "Created", ""]}>
              {rows.map((r) => {
                const href = `/admin/university/${r.u_id}`;
                const location = formatUniversityLocation(
                  r.u_state ? stateMap.get(r.u_state) || stateMap.get(Number(r.u_state)) || "" : "",
                  universityCountryName(r.u_country) || countryMap.get(Number(r.u_country)) || "",
                );
                return (
                  <AdminRow key={r.u_id} href={href}>
                    <td className="admin-table-primary">
                      <div className="admin-entity-cell">
                        <AdminThumb folder="university/logo" filename={r.u_logo} alt="" />
                        <div className="admin-entity-text">
                          <span className="admin-entity-title">{r.u_name}</span>
                        </div>
                      </div>
                    </td>
                    <td>{labelFromMap(typeMap, r.u_type)}</td>
                    <td>{location || "—"}</td>
                    <td>{statusLabel(r.u_status)}</td>
                    <td className="admin-table-date">{formatAdminDateTime(r.created_at)}</td>
                    <td className="admin-table-actions">
                      <AdminStatusActions
                        status={r.u_status}
                        editHref={href}
                        onActivate={activateUniversity.bind(null, r.u_id)}
                        onDeactivate={deactivateUniversity.bind(null, r.u_id)}
                        onArchive={archiveUniversity.bind(null, r.u_id)}
                        onRestore={restoreUniversity.bind(null, r.u_id)}
                        onDelete={deleteUniversity.bind(null, r.u_id)}
                      />
                    </td>
                  </AdminRow>
                );
              })}
            </AdminTable>
          )}
          <AdminPagination basePath="/admin/university" page={page} perPage={perPage} total={total} keep={keep} />
        </div>
      </AdminCard>
    </>
  );
}
