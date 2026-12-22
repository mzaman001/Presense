import { ThinkLand } from "@/components/ui/ThinkLand";
import { ThreadBack, ThreadLoading } from "./ThreadLoading";

export default function Loading() {
  return (
    <div className="relative">
      <ThinkLand thread />
      <ThreadBack />
      <ThreadLoading />
    </div>
  );
}
