/** @type {import('next').NextConfig} */
const nextConfig = {
  // Permite un segundo servidor local (pruebas contra Supabase local) sin pisar la carpeta .next.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  experimental: {
    typedRoutes: true
  }
};

export default nextConfig;
