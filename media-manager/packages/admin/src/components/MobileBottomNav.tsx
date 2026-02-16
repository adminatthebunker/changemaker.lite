import { NavLink } from 'react-router-dom';
import { useMobileNav } from '../contexts/MobileNavContext';
import { bottomNavItems } from '../constants/navigation';

export function MobileBottomNav() {
  const { openDrawer } = useMobileNav();

  return (
    <div className="md:hidden fixed bottom-0 left-0 right-0 bg-gray-900 border-t border-gray-800 safe-area-bottom z-40">
      <nav className="flex items-center justify-around h-14">
        {bottomNavItems.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            end={item.path === '/'}
            className={({ isActive }) =>
              `flex flex-col items-center justify-center flex-1 h-full px-1 transition-colors ${
                isActive ? 'text-purple-400' : 'text-gray-500'
              }`
            }
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={item.icon} />
            </svg>
            <span className="text-[10px] mt-0.5">{item.label}</span>
          </NavLink>
        ))}
        {/* More button */}
        <button
          onClick={openDrawer}
          className="flex flex-col items-center justify-center flex-1 h-full px-1 text-gray-500"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 12h.01M12 12h.01M19 12h.01M6 12a1 1 0 11-2 0 1 1 0 012 0zm7 0a1 1 0 11-2 0 1 1 0 012 0zm7 0a1 1 0 11-2 0 1 1 0 012 0z" />
          </svg>
          <span className="text-[10px] mt-0.5">More</span>
        </button>
      </nav>
    </div>
  );
}
