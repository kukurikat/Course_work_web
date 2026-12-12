import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Sidebar from './components/Sidebar';
import Workspace from './pages/Workspace';
import Collections from './pages/Collections';
import History from './pages/History';
import Environments from './pages/Environments';
import Analytics from './pages/Analytics';
import Runner from './pages/Runner';

export default function App() {
  return (
    <BrowserRouter>
      <div className="flex flex-col md:flex-row h-screen overflow-hidden bg-[#0d0d0d] text-neutral-100">
        <Sidebar />

        <main className="flex-1 min-w-0 overflow-y-auto">
          <Routes>
            <Route path="/"             element={<Workspace />} />
            <Route path="/collections"  element={<Collections />} />
            <Route path="/history"      element={<History />} />
            <Route path="/analytics"    element={<Analytics />} />
            <Route path="/runner"       element={<Runner />} />
            <Route path="/environments" element={<Environments />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  );
}
