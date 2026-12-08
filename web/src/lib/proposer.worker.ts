// The bin proposer off the main thread (cell bins try many layouts: up to a second for small discs).
import { parseThing, propose, proposeMixed, ThingError, type Proposal, type Thing } from "./proposer";

export interface ProposeRequest { id: number; lines: string[]; mixed: boolean; limit: number }
export interface ThingResult { line: string; thing?: Thing; error?: [string, Record<string, string | number>]; proposals: Proposal[] }
export interface ProposeReply { id: number; results: ThingResult[]; mixed: ReturnType<typeof proposeMixed> }

self.onmessage = (e: MessageEvent<ProposeRequest>) => {
  const { id, lines, mixed, limit } = e.data;
  const results: ThingResult[] = lines.map((line) => {
    try {
      const thing = parseThing(line);
      return { line, thing, proposals: propose(thing, limit) };
    } catch (err) {
      const e2 = err instanceof ThingError ? err : new ThingError(String((err as Error).message ?? err));
      return { line, error: [e2.key, e2.vars], proposals: [] };
    }
  });
  const things = results.flatMap((r) => (r.thing ? [r.thing] : []));
  const reply: ProposeReply = { id, results, mixed: mixed && things.length > 1 ? proposeMixed(things) : null };
  (self as unknown as Worker).postMessage(reply);
};
