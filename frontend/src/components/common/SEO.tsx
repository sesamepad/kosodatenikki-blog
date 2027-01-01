type SEOProps = {
  title: string;
  description: string;
  url?: string;
  image?: string;
  type?: "website" | "article";
  noindex?: boolean;
  robots?: string;
  omitCanonical?: boolean;
};

export default function SEO({
  title,
  description,
  url,
  image,
  type = "website",
  noindex = false,
  robots,
  omitCanonical = false,
}: SEOProps) {
  const siteName = "ちゃそママ子育て日記";
  const trimmedUrl = url?.trim();
  const pageUrl =
    trimmedUrl && trimmedUrl.length > 0
      ? trimmedUrl
      : typeof window !== "undefined"
        ? window.location.href
        : "https://kosodatenikki.jp/";
  const robotsContent = robots ?? (noindex ? "noindex, follow" : undefined);

  return (
    <>
      <title>{`${title} | ${siteName}`}</title>
      <meta name="description" content={description} />
      {!omitCanonical && <link rel="canonical" href={pageUrl} />}
      {robotsContent && <meta name="robots" content={robotsContent} />}

      {/* OGP */}
      <meta property="og:site_name" content={siteName} />
      <meta property="og:locale" content="ja_JP" />
      <meta property="og:title" content={title} />
      <meta property="og:description" content={description} />
      <meta property="og:type" content={type} />
      {!omitCanonical && <meta property="og:url" content={pageUrl} />}
      {image && <meta property="og:image" content={image} />}

      {/* Twitterカード */}
      <meta
        name="twitter:card"
        content={image ? "summary_large_image" : "summary"}
      />
      <meta name="twitter:title" content={title} />
      <meta name="twitter:description" content={description} />
      {image && <meta name="twitter:image" content={image} />}
    </>
  );
}
