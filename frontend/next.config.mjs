/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Docker 이미지에 필요한 파일만 담기 위한 standalone 출력
  output: 'standalone',
  poweredByHeader: false,
  // next/image 를 사용하지 않으므로 이미지 최적화 엔드포인트를 끈다.
  images: { unoptimized: true },
};

export default nextConfig;
