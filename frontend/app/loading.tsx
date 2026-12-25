import {
  CardSkeleton,
  Skeleton,
  StatStripSkeleton,
  TableSkeleton,
} from '@/components/ui/Skeleton';

export default function GlobalLoading() {
  return (
    <div
      className="mx-auto max-w-7xl space-y-5 p-4 sm:p-6"
      aria-busy="true"
      aria-label="Đang tải dữ liệu"
    >
      {/* Header Skeleton */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <Skeleton rounded="lg" className="h-7 w-64" />
          <Skeleton rounded="md" className="h-4 w-96 max-w-full" />
        </div>
        <Skeleton rounded="lg" className="h-10 w-40" />
      </div>

      {/* 4 StatCard Skeletons */}
      <StatStripSkeleton count={4} />

      {/* Middle Panels Skeleton */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <CardSkeleton lines={5} className="lg:col-span-7" />
        <CardSkeleton lines={5} className="lg:col-span-5" />
      </div>

      {/* DataTable Skeleton */}
      <TableSkeleton rows={5} cols={4} showToolbar />
    </div>
  );
}
