import { Clock, Database } from "lucide-react";
import type { DataProvenance } from "../../types/market";
import { dataStatusLabel } from "../../utils/formatters";
import { Badge } from "./Primitives";

export function DataProvenanceBar({ provenance }: { provenance: DataProvenance }) {
  const status = dataStatusLabel(provenance.data_status);

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#1E2633] bg-[#0D1117] px-3.5 py-2 text-[11px] text-[#94A3B8]">
      <div className="flex flex-wrap items-center gap-2.5">
        <Badge tone={status.tone}>{status.label}</Badge>
        <span className="inline-flex items-center gap-1.5 font-mono-num text-[#CBD5E1]">
          <Clock className="h-3 w-3 text-[#64748B]" />
          As of {provenance.as_of}
        </span>
        <span className="hidden sm:inline text-[#2D3A4F]">|</span>
        <span className="inline-flex items-center gap-1.5 text-[#64748B]">
          <Database className="h-3 w-3" />
          {provenance.source}
        </span>
      </div>
      <span className="text-[11px] text-[#64748B]">{provenance.disclaimer}</span>
    </div>
  );
}
