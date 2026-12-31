import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { LoginModal } from './components/auth/LoginModal';
import { AuthProvider } from './context/AuthContext';
import { BasketProvider } from './context/BasketContext';
import { AdminPage } from './pages/AdminPage';
import { LandingPage } from './pages/LandingPage';
import { LeaderboardPage } from './pages/LeaderboardPage';
import { SupermarketPage } from './pages/SupermarketPage';

function AppRoutes() {
  const navigate = useNavigate();

  return (
    <>
      <Routes>
        <Route
          path="/"
          element={
            <LandingPage
              onStartShopping={() => {
                navigate('/shop');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          }
        />
        <Route
          path="/shop"
          element={
            <SupermarketPage
              onBackHome={() => {
                navigate('/');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          }
        />
        <Route path="/leaderboard" element={<LeaderboardPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <LoginModal />
    </>
  );
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <BasketProvider>
          <AppRoutes />
        </BasketProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
