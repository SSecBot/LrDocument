import { readFileSync } from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';

// The build id of the running server; a deploy restarts the process, so reading it once is enough.
let buildId: string | null = null;

/** Lets open tabs and installed apps notice that a newer version has been deployed. */
export function GET() {
  if (buildId === null) {
    try {
      buildId = readFileSync(path.join(process.cwd(), '.next', 'BUILD_ID'), 'utf8').trim();
    } catch {
      buildId = '';
    }
  }
  return Response.json({ v: buildId }, { headers: { 'Cache-Control': 'no-store' } });
}
