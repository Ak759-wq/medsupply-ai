"use client";

import { useId } from "react";
import { useApp } from "@/components/state/AppState";

/** Switch between the district officer's network view and a facility pharmacist's view. */
export function PersonaSwitch() {
  const { persona, setPersona, dataset } = useApp();
  const roleId = useId();
  const facId = useId();
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2" role="group" aria-label="Who is using MedSupply">
      <div className="flex items-center gap-2">
        <label htmlFor={roleId} className="t-label text-muted">
          I am the
        </label>
        <select
          id={roleId}
          className="field min-h-11"
          value={persona.role}
          onChange={(e) =>
            setPersona({ ...persona, role: e.target.value === "pharmacist" ? "pharmacist" : "district" })
          }
        >
          <option value="district">District supply officer</option>
          <option value="pharmacist">Facility pharmacist</option>
        </select>
      </div>
      {persona.role === "pharmacist" ? (
        <div className="flex items-center gap-2">
          <label htmlFor={facId} className="t-label text-muted">
            at
          </label>
          <select
            id={facId}
            className="field min-h-11"
            value={persona.facilityId}
            onChange={(e) => setPersona({ ...persona, facilityId: e.target.value })}
          >
            {dataset.facilities.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}
    </div>
  );
}
