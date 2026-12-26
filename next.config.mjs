/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    serverActions: {
      bodySizeLimit: "6mb", // a 5MB receipt plus multipart overhead
    },
  },
};

export default nextConfig;
