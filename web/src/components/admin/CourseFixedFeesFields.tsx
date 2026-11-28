import { AdminField, AdminSelect } from "@/components/admin/AdminUi";
import { FIXED_COURSE_FEES, isFixedCourseFeeName } from "@/lib/courseFeeLabels";

type FeeRow = {
  cf_name: string | null;
  cf_amount: number | null;
  cf_status: number | null;
};

export function CourseFixedFeesFields({ fees = [] }: { fees?: FeeRow[] }) {
  return (
    <>
      {FIXED_COURSE_FEES.map((fee) => {
        const existing = fees.find(
          (row) => row.cf_name && isFixedCourseFeeName(row.cf_name, fee.name) && Number(row.cf_status) === 1,
        );
        const amount = Number(existing?.cf_amount) || 0;
        const enabled = amount > 0 ? 1 : 0;
        return (
          <AdminField key={fee.key} label={fee.name} span={6}>
            <div className="d-flex flex-column gap-2">
              <AdminSelect
                name={`fixed_fee_${fee.key}_enabled`}
                defaultValue={enabled}
                placeholder="Show on course cards..."
                options={[
                  { value: "0", label: "Hidden" },
                  { value: "1", label: "Shown" },
                ]}
              />
              <input
                name={`fixed_fee_${fee.key}_amount`}
                type="number"
                min={0}
                step="0.01"
                className="form-control"
                defaultValue={amount}
                placeholder="Amount (RM)"
              />
            </div>
          </AdminField>
        );
      })}
    </>
  );
}
