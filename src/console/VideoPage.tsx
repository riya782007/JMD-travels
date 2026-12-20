import type { Fields } from "@/domain/model";
import { current, type EventRow } from "./intelligence";
import { Title } from "./Sales";
import { Studio } from "./Studio";
import { defaults, brand } from "./video";
export function VideoPage({
  rows,
  f,
  unit,
}: {
  rows: EventRow[];
  f: Fields;
  unit: string;
}) {
  const kit = brand.safeParse(current(rows, "brand")[0]?.body);
  const live =
    unit !== "owner" &&
    process.env.VIDEO_PROVIDER === "omni" &&
    process.env.VIDEO_APPROVED_REGION === "IN";
  return (
    <>
      <Title
        name="Video studio"
        summary="Private projects · Local editing and exports"
      >
        <span className="badge" data-state="active">
          Browser renderer · ₹0
        </span>
      </Title>
      <Studio
        key={JSON.stringify(f)}
        unit={unit}
        kit={kit.success ? kit.data : defaults}
        query={f}
        videos={rows.filter((r) => r.kind === "video")}
        jobs={current(rows, "job").map((r) => ({
          id: r.id,
          status: r.body.status,
          output: r.body.output || "",
          project: r.body.project,
        }))}
        rate={live ? Number(process.env.OMNI_USD_PER_SECOND) || 0 : 0}
        cap={live ? Number(process.env.VIDEO_JOB_LIMIT_USD) || 0 : 0}
      />
    </>
  );
}
