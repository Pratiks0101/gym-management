import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ['192.168.1.2:3000', '192.168.1.2:3000', '192.168.1.7', '192.168.1.7:3000'],
  images: {
    // Uploads are already resized and compressed, so skip Vercel Image Optimization.
    unoptimized: true,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'zghirooyegojovuddbmq.supabase.co',
        port: '',
        pathname: '/storage/v1/object/public/**'
      },
      {
        protocol: 'https',
        hostname: 'pemfzltnbrvvlfwlzgpw.supabase.co',
        port: '',
        pathname: '/storage/v1/object/public/**'
      }
    ],
  },
};

export default nextConfig;
