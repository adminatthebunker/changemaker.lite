import { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { Spin, Result } from 'antd';
import axios from 'axios';
import type { LandingPage as LandingPageType } from '@/types/api';

export default function PublicLandingPage() {
  const { slug } = useParams<{ slug: string }>();
  const [page, setPage] = useState<LandingPageType | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    const fetchPage = async () => {
      try {
        const { data } = await axios.get<LandingPageType>(`/api/pages/${slug}/view`);
        setPage(data);

        // Set SEO meta
        document.title = data.seoTitle || data.title;
        const metaDesc = document.querySelector('meta[name="description"]');
        if (metaDesc && data.seoDescription) {
          metaDesc.setAttribute('content', data.seoDescription);
        }
        const metaOgImage = document.querySelector('meta[property="og:image"]');
        if (metaOgImage && data.seoImage) {
          metaOgImage.setAttribute('content', data.seoImage);
        }
      } catch {
        setNotFound(true);
      } finally {
        setLoading(false);
      }
    };
    fetchPage();
  }, [slug]);

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh', background: '#0d1b2a' }}>
        <Spin size="large" />
      </div>
    );
  }

  if (notFound || !page) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh', background: '#0d1b2a' }}>
        <Result
          status="404"
          title="Page Not Found"
          subTitle="The page you're looking for doesn't exist or hasn't been published yet."
          style={{ color: '#fff' }}
        />
      </div>
    );
  }

  // HTML/CSS is admin-authored via GrapesJS editor (not user-submitted content).
  // Only authenticated admins can create/edit pages, so XSS risk is accepted.
  return (
    <>
      {page.cssOutput && <style dangerouslySetInnerHTML={{ __html: page.cssOutput }} />}
      <div dangerouslySetInnerHTML={{ __html: page.htmlOutput || '' }} />
    </>
  );
}
