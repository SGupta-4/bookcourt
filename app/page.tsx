import { matchCase } from "@/lib/server/match";
import { roomsAvailable } from "@/lib/server/session";
import { caseIds } from "@/lib/shared/contracts";
import { CasePage } from "@/components/CasePage";
import { NewMatch } from "@/components/NewMatch";
export default function Home() {
  const cases = caseIds.map((id) => ({
    id,
    question: matchCase(id).question,
  }));
  return (
    <CasePage id="abandonment">
      <NewMatch cases={cases} rooms={roomsAvailable} />
    </CasePage>
  );
}
