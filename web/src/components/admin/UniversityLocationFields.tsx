"use client";

import { useMemo, useState } from "react";
import { AdminField } from "@/components/admin/AdminForm";
import { SearchableSelect } from "@/components/ui/SearchableSelect";

type StateOption = { value: string; label: string; countryId: number };

export function UniversityLocationFields({
  countries,
  states,
  defaultCountry = "",
  defaultState = "",
}: {
  countries: { value: string; label: string }[];
  states: StateOption[];
  defaultCountry?: string | number | null;
  defaultState?: string | number | null;
}) {
  const initialCountry = String(defaultCountry || "") || "129";
  const initialState = String(defaultState || "") || "";
  const [country, setCountry] = useState(initialCountry);
  const [state, setState] = useState(initialState);

  const stateOptions = useMemo(() => {
    const filtered = states.filter((option) => String(option.countryId) === country);
    return filtered.map(({ value, label }) => ({ value, label }));
  }, [states, country]);

  return (
    <>
      <AdminField label="Country" span={6}>
        <SearchableSelect
          name="u_country"
          placeholder="Search country..."
          options={countries}
          value={country}
          onChange={(value) => {
            const next = Array.isArray(value) ? value[0] || "" : value;
            setCountry(next);
            const stillValid = states.some(
              (option) => option.value === state && String(option.countryId) === next,
            );
            if (!stillValid) setState("");
          }}
          inputClassName="form-select"
        />
      </AdminField>
      <AdminField label="State" span={6}>
        <SearchableSelect
          name="u_state"
          placeholder={country ? "Search state..." : "Select a country first"}
          options={stateOptions}
          value={state}
          onChange={(value) => setState(Array.isArray(value) ? value[0] || "" : value)}
          emptyLabel={stateOptions.length ? undefined : "No states for this country"}
          inputClassName="form-select"
        />
      </AdminField>
    </>
  );
}
