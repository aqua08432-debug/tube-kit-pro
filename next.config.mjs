/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    unoptimized: true,
    domains: ["img.youtube.com", "i.ytimg.com", "yt3.googleusercontent.com", "yt3.ggpht.com"],
  },
};

export default nextConfig;
