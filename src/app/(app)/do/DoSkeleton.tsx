import { Skeleton, TaskCardSkeleton } from "@/components/ui/Skeleton";

/** The Do page's shapes under the title, while the tasks are on their way. */
export function DoSkeleton() {
  return (
    <div role="status" aria-label="Loading tasks">
      <div className="do-count" />
      <div className="do-toolbar">
        <Skeleton className="h-6 w-52" />
        <Skeleton className="h-11 w-11 rounded-full md:w-32" />
      </div>
      <div className="do-columns mt-6">
        {[3, 2].map((cards, i) => (
          <div key={i}>
            <Skeleton className="mb-4 h-5 w-24" />
            <div className="space-y-2">
              {Array.from({ length: cards }, (_, j) => (
                <TaskCardSkeleton key={j} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
