import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {isolatedPilotDeployment,isPilotPath,pilotRuntimeConfig} from "@/lib/hcc-brain/pilot/runtime-policy";
export async function proxy(request: NextRequest) {
  if(isolatedPilotDeployment(process.env)){
    const cfg=pilotRuntimeConfig(process.env);
    if(!cfg)return new NextResponse("Isolated pilot unavailable",{status:503,headers:{"Cache-Control":"private,no-store"}});
    if(request.nextUrl.pathname==="/")return NextResponse.redirect(new URL("/brain-pilot",cfg.origin));
    if(!isPilotPath(request.nextUrl.pathname))return new NextResponse("Not available in isolated pilot",{status:404,headers:{"Cache-Control":"private,no-store"}});
    const pilot=NextResponse.next({request});pilot.headers.set("Cache-Control","private,no-store");pilot.headers.set("X-Robots-Tag","noindex, nofollow");return pilot;
  }
  let response = NextResponse.next({ request });
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  )
    return response;
  const client = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (values) => {
          values.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          values.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );
  await client.auth.getUser();
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
export const config = {
  matcher: ["/((?!_next/static|_next/image|images|favicon.ico).*)"],
};
