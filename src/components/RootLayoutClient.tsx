'use client';

import { useState, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { AuthProvider } from '@/contexts/AuthContext';
import { GoldPriceProvider } from '@/contexts/GoldPriceContext';
import Topbar from '@/components/Topbar';
import Drawer from '@/components/Drawer';
import Toast from '@/components/Toast';

// How wide the page content may be on tablets and desktops (see "DESKTOP + TABLET LAYOUT" in globals.css).
function layoutFor(path: string | null): 'narrow' | 'form' | 'wide' | 'grid' {
  const p = path || '/';
  if (p === '/login' || p === '/signup') return 'form';
  if (p.startsWith('/predict')) return 'grid';
  if (p === '/' || p === '/signals-record' || p.startsWith('/admin')) return 'wide';
  return 'narrow';
}

export default function RootLayoutClient({ children }: { children: React.ReactNode }) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    setDrawerOpen(false);
    const gtag = (window as any).gtag;
    if (typeof gtag === 'function') {
      gtag('config', 'G-1T072J6769', { page_path: pathname });
    }
  }, [pathname]);

  useEffect(() => {
    document.body.style.overflow = drawerOpen ? 'hidden' : '';
  }, [drawerOpen]);

  return (
    <ThemeProvider>
      <AuthProvider>
        <GoldPriceProvider>
          <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />
          <div id="app-shell">
            <Topbar onMenuClick={() => setDrawerOpen(true)} />
            <div id="content" data-layout={layoutFor(pathname)}>{children}</div>
          </div>
          <Toast />
        </GoldPriceProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
