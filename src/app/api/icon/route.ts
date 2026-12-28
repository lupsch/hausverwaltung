import { GET as logo } from "@/app/api/logo/route";

// Browser-Symbol: das eigene Logo des Mandanten, sonst das HaVeWa-Symbol
export async function GET() {
  const res = await logo();
  if (res.ok) return res;
  return new Response(null, { status: 307, headers: { Location: "/icon.png", "Cache-Control": "private, max-age=60" } });
}
