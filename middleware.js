import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

// Keep this file small: it runs on the Edge runtime, which has a bundle size
// limit. Do not import Prisma, Arcjet or app code here. Rate limiting happens
// inside the server actions.
const isProtectedRoute = createRouteMatcher([
  "/dashboard(.*)",
  "/account(.*)",
  "/transaction(.*)",
]);

export default clerkMiddleware(async (auth, req) => {
  // /api/inngest is deliberately not protected: Inngest calls it without a
  // Clerk session and the SDK verifies its own request signature.
  if (!isProtectedRoute(req)) return;

  const { userId, redirectToSignIn } = await auth();
  if (!userId) return redirectToSignIn();
});

export const config = {
  matcher: [
    // Skip Next.js internals and all static files, unless found in search params
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run for API routes
    "/(api|trpc)(.*)",
  ],
};
