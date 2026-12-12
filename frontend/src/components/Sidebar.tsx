import { useEffect, useMemo, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Send,
  FolderOpen,
  Clock,
  Settings2,
  ChevronRight,
  ChevronDown,
  Folder,
  Layers,
  Languages,
  Sun,
  Moon,
  BarChart3,
  Play,
} from 'lucide-react';
import { collectionsApi, requestsApi } from '../api';
import type { ApiRequest, Collection } from '../types';
import MethodBadge from './MethodBadge';
import { type Language, translations } from '../utils/i18n';

export default function Sidebar() {
  const navigate = useNavigate();
  const location = useLocation();

  const [lang, setLang] = useState<Language>(() => {
    return (localStorage.getItem('app_lang') as Language) || 'uk';
  });

  const [isDark, setIsDark] = useState<boolean>(() => {
    const saved = localStorage.getItem('app_theme');
    if (saved) return saved === 'dark';
    return document.documentElement.classList.contains('dark');
  });

  const handleToggleTheme = () => {
    const nextTheme = !isDark;
    setIsDark(nextTheme);
    if (nextTheme) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('app_theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('app_theme', 'light');
    }
  };

  useEffect(() => {
    // Ensure document reflects initial theme
    const saved = localStorage.getItem('app_theme');
    if (saved === 'light') {
      document.documentElement.classList.remove('dark');
    } else {
      document.documentElement.classList.add('dark');
    }
  }, []);

  const t = translations[lang];

  const handleToggleLang = () => {
    const nextLang: Language = lang === 'uk' ? 'en' : 'uk';
    setLang(nextLang);
    localStorage.setItem('app_lang', nextLang);
    window.dispatchEvent(new Event('app_lang_change'));
  };

  const navItems = [
    { to: '/',             icon: Send,       label: t.workspace },
    { to: '/collections',  icon: FolderOpen, label: t.collections },
    { to: '/history',      icon: Clock,      label: t.history },
    { to: '/analytics',    icon: BarChart3,  label: t.analytics },
    { to: '/runner',       icon: Play,       label: t.runner },
    { to: '/environments', icon: Settings2,  label: t.environments },
  ] as const;

  const [collections, setCollections] = useState<Collection[]>([]);
  const [requests, setRequests] = useState<ApiRequest[]>([]);
  const [collapsedCollections, setCollapsedCollections] = useState<Record<number, boolean>>({});
  const [unassignedCollapsed, setUnassignedCollapsed] = useState(false);

  // Load collections & requests to populate the sidebar tree
  useEffect(() => {
    let active = true;
    Promise.all([collectionsApi.getAll(), requestsApi.getAll()])
      .then(([cols, reqs]) => {
        if (!active) return;
        setCollections(cols);
        setRequests(reqs);
      })
      .catch(() => {
        // Silently ignore if offline
      });
    return () => {
      active = false;
    };
  }, [location.pathname, location.key]);

  const toggleCollection = (colId: number, e: React.MouseEvent) => {
    e.stopPropagation();
    setCollapsedCollections((prev) => ({ ...prev, [colId]: !prev[colId] }));
  };

  const requestsByCollection = useMemo(() => {
    const map = new Map<number, ApiRequest[]>();
    for (const r of requests) {
      if (r.collection_id !== null) {
        const list = map.get(r.collection_id) ?? [];
        list.push(r);
        map.set(r.collection_id, list);
      }
    }
    return map;
  }, [requests]);

  const unassignedRequests = useMemo(
    () => requests.filter((r) => r.collection_id === null),
    [requests],
  );

  const handleOpenRequest = (req: ApiRequest) => {
    navigate('/', { state: { loadRequest: req } });
  };

  return (
    <>
      <aside className="hidden md:flex md:w-60 shrink-0 flex-col h-screen sticky top-0
                        border-r border-neutral-800
                        bg-[#111111] select-none">

      {/* Logo */}
      <div className="flex items-center gap-2 px-3.5 py-4 border-b border-neutral-800">
        <div className="w-7 h-7 rounded-lg bg-blue-600 flex items-center justify-center shrink-0">
          <Send size={14} className="text-white" strokeWidth={2.5} />
        </div>
        <span className="hidden md:block font-semibold text-sm text-neutral-100 truncate">
          API Client
        </span>
      </div>

      {/* Primary Navigation */}
      <nav className="flex flex-col gap-0.5 p-2 shrink-0">
        {navItems.map(({ to, icon: Icon, label }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              `flex items-center gap-3 px-2 py-2 rounded-lg text-sm transition-colors
               ${isActive
                 ? 'bg-neutral-700/60 text-white font-medium'
                 : 'text-neutral-400 hover:bg-neutral-800 hover:text-neutral-100'
               }`
            }
          >
            <Icon size={17} className="shrink-0" />
            <span className="hidden md:block">{label}</span>
          </NavLink>
        ))}
      </nav>

      {/* Divider */}
      <div className="hidden md:block mx-3 my-1 border-t border-neutral-800" />

      {/* Saved Requests Tree Section (hidden on narrow screens) */}
      <div className="hidden md:flex flex-col flex-1 min-h-0">
        <div className="px-3.5 py-1.5 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
          <span>{t.savedRequests}</span>
          <span className="text-[10px] bg-neutral-800 px-1.5 py-0.2 rounded text-neutral-400">
            {requests.length}
          </span>
        </div>

        <div className="flex-1 overflow-y-auto px-2 py-1 flex flex-col gap-1">
          {collections.length === 0 && unassignedRequests.length === 0 ? (
            <p className="text-xs text-neutral-600 px-2 py-4 text-center">
              {t.noSavedRequests}
            </p>
          ) : (
            <>
              {/* Collections with nested requests */}
              {collections.map((col) => {
                const colRequests = requestsByCollection.get(col.id) ?? [];
                const isCollapsed = Boolean(collapsedCollections[col.id]);

                return (
                  <div key={col.id} className="flex flex-col">
                    <button
                      type="button"
                      onClick={(e) => toggleCollection(col.id, e)}
                      className="flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md text-xs
                                 text-neutral-300 hover:bg-neutral-800/80 hover:text-neutral-100 cursor-pointer group text-left"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-neutral-500 group-hover:text-neutral-300">
                          {isCollapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                        </span>
                        <Folder size={13} className="text-neutral-400 shrink-0" />
                        <span className="truncate font-medium">{col.name}</span>
                      </div>
                      <span className="text-[10px] text-neutral-600 group-hover:text-neutral-400">
                        {colRequests.length}
                      </span>
                    </button>

                    {/* Nested Requests */}
                    {!isCollapsed && colRequests.length > 0 && (
                      <div className="pl-4 flex flex-col gap-0.5 mt-0.5 border-l border-neutral-800/60 ml-3">
                        {colRequests.map((req) => (
                          <button
                            key={req.id}
                            type="button"
                            onClick={() => handleOpenRequest(req)}
                            className="flex items-center gap-2 px-2 py-1 rounded text-xs text-neutral-400
                                       hover:bg-neutral-800 hover:text-neutral-200 cursor-pointer text-left truncate"
                            title={`${req.method} ${req.url}`}
                          >
                            <MethodBadge method={req.method} size="sm" />
                            <span className="truncate font-mono text-[11px]">{req.name}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Unassigned Requests */}
              {unassignedRequests.length > 0 && (
                <div className="flex flex-col mt-1">
                  <button
                    type="button"
                    onClick={() => setUnassignedCollapsed((v) => !v)}
                    className="flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md text-xs
                               text-neutral-400 hover:bg-neutral-800/80 hover:text-neutral-200 cursor-pointer group text-left"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-neutral-500 group-hover:text-neutral-300">
                        {unassignedCollapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                      </span>
                      <Layers size={13} className="text-neutral-500 shrink-0" />
                      <span className="truncate font-medium">Unassigned</span>
                    </div>
                    <span className="text-[10px] text-neutral-600">
                      {unassignedRequests.length}
                    </span>
                  </button>

                  {!unassignedCollapsed && (
                    <div className="pl-4 flex flex-col gap-0.5 mt-0.5 border-l border-neutral-800/60 ml-3">
                      {unassignedRequests.map((req) => (
                        <button
                          key={req.id}
                          type="button"
                          onClick={() => handleOpenRequest(req)}
                          className="flex items-center gap-2 px-2 py-1 rounded text-xs text-neutral-400
                                     hover:bg-neutral-800 hover:text-neutral-200 cursor-pointer text-left truncate"
                          title={`${req.method} ${req.url}`}
                        >
                          <MethodBadge method={req.method} size="sm" />
                          <span className="truncate font-mono text-[11px]">{req.name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Footer, Theme & Language Switchers */}
      <div className="p-3 border-t border-neutral-800 mt-auto flex flex-col gap-2">
        {/* Theme Toggle Button */}
        <button
          type="button"
          onClick={handleToggleTheme}
          className="flex items-center justify-between w-full px-2.5 py-1.5 rounded-lg border border-neutral-800 bg-[#141414] hover:bg-neutral-800 text-neutral-300 text-xs transition-colors cursor-pointer"
          title="Toggle Light / Dark Mode"
        >
          <div className="flex items-center gap-2">
            {isDark ? (
              <Moon size={14} className="text-amber-400" />
            ) : (
              <Sun size={14} className="text-amber-500" />
            )}
            <span className="hidden md:inline font-medium">
              {isDark ? t.themeDark : t.themeLight}
            </span>
          </div>
          <span className="text-[10px] uppercase font-bold text-neutral-500 bg-neutral-900 px-1 py-0.5 rounded">
            {isDark ? 'DARK' : 'LIGHT'}
          </span>
        </button>

        {/* Language Switcher */}
        <button
          type="button"
          onClick={handleToggleLang}
          className="flex items-center justify-between w-full px-2.5 py-1.5 rounded-lg border border-neutral-800 bg-[#141414] hover:bg-neutral-800 text-neutral-300 text-xs transition-colors cursor-pointer"
          title="Switch Language (UA / EN)"
        >
          <div className="flex items-center gap-2">
            <Languages size={14} className="text-blue-400" />
            <span className="hidden md:inline font-medium">
              {lang === 'uk' ? 'Українська' : 'English'}
            </span>
          </div>
          <span className="text-[10px] uppercase font-bold text-neutral-500 bg-neutral-900 px-1 py-0.5 rounded">
            {lang}
          </span>
        </button>

        <p className="hidden md:block text-[11px] text-neutral-600 text-center">
          Web API Client v1.0
        </p>
      </div>
    </aside>

      {/* Mobile Bottom Navigation */}
      <nav className="flex md:hidden order-last border-t border-neutral-800 bg-[#111111] px-1 py-1.5 justify-around items-center shrink-0 select-none">
        {navItems.map(({ to, icon: Icon, label }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              `flex flex-col items-center gap-0.5 px-2 py-1 rounded-lg text-[10px] transition-colors min-w-0
               ${isActive ? 'text-blue-400 font-medium' : 'text-neutral-400 hover:text-neutral-200'}`
            }
          >
            <Icon size={17} className="shrink-0" />
            <span className="truncate max-w-[58px]">{label}</span>
          </NavLink>
        ))}
        <button
          type="button"
          onClick={handleToggleLang}
          className="flex flex-col items-center gap-0.5 px-2 py-1 rounded-lg text-[10px] text-neutral-400 hover:text-neutral-200 cursor-pointer"
          title="Switch Language"
        >
          <Languages size={17} />
          <span className="uppercase">{lang}</span>
        </button>
      </nav>
    </>
  );
}
