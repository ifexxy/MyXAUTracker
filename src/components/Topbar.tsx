'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useGoldPrice } from '@/contexts/GoldPriceContext';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { fmtPrice } from '@/lib/api';
import { NAV_ITEMS } from '@/components/Drawer';

interface TopbarProps {
  onMenuClick: () => void;
  rightContent?: React.ReactNode;
}

/* Phone: menu button + name (unchanged).
   Desktop (1024px and up): the menu links sit in the header, with the live gold price,
   a light/dark switch and the account buttons. The slide-out menu is then not needed. */
export default function Topbar({ onMenuClick }: TopbarProps) {
  const { price } = useGoldPrice();
  const { user, loading } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const pathname = usePathname();
  const isDark = theme === 'dark';

  return (
    <div id="topbar" style={{ zIndex: 100 }}>
      <div className="topbar-inner" style={{ display: 'flex', alignItems: 'center', width: '100%', margin: '0 auto', justifyContent: 'space-between' }}>
        <div className="topbar-left">
          <button
            onClick={onMenuClick}
            className="menu-btn mobile-only"
            aria-label="Open menu"
          >
            <i className="fa-solid fa-bars" />
          </button>
          <Link href="/" className="topbar-wordmark">XauTracker</Link>
        </div>

        <nav className="topbar-nav desktop-only" aria-label="Main">
          {NAV_ITEMS.map((item) => (
            <Link key={item.href} href={item.href} className={pathname === item.href ? 'active' : ''}>
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="topbar-right desktop-only">
          {price && Number(price.price) > 0 && (
            <div className="topbar-price" title="Live XAU/USD">
              <small>XAU</small>${fmtPrice(Number(price.price))}
            </div>
          )}
          <button className="icon-btn" onClick={toggleTheme} aria-label="Switch light and dark mode">
            <i className={`fa-solid ${isDark ? 'fa-sun' : 'fa-moon'}`} />
          </button>
          {!loading && (user ? (
            <Link href="/account" className="topbar-btn solid">Account</Link>
          ) : (
            <>
              <Link href="/login" className="topbar-btn">Log in</Link>
              <Link href="/signup" className="topbar-btn solid">Start 3-day trial</Link>
            </>
          ))}
        </div>
      </div>
    </div>
  );
}
