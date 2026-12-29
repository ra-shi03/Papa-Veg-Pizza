// Routing file
import { Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Suspense, lazy, useEffect } from 'react'
import { AppShellSkeleton } from '@food/components/ui/loading-skeletons'

const NATIVE_LAST_ROUTE_KEY = 'native_last_route'

// Lazy load the Food service module (Quick-spicy app)
const FoodApp = lazy(() => import('../modules/Food/routes'))
const AuthApp = lazy(() => import('../modules/auth/routes'))
const DeliveryV2App = lazy(() => import('../modules/DeliveryV2'))
import ProtectedRoute from '@food/components/ProtectedRoute'

const PageLoader = () => <AppShellSkeleton />

/**
 * FoodAppWrapper — Quick-spicy App. को /food prefix के साथ render करता है.
 * 
 * Quick-spicy की App.jsx में routes /store, /usermain, /admin, /delivery
 * जैसे hain (bina /food prefix ke). Yahan hum useLocation se /food ke baad wala
 * path nikalne ke baad FoodApp render karte hain. FoodApp internally BrowserRouter
 * nahi use karta (sirf Routes use karta hai), isliye ye directly kaam karta hai.
 */
const FoodAppWrapper = () => {
  return (
    <Suspense fallback={<PageLoader />}>
      <FoodApp />
    </Suspense>
  )
}

const RedirectToFood = () => {
  const location = useLocation();
  // We safely replace the exact current pathname with a /food prefixed pathname
  // This effectively catches programmatic navigation to absolute paths like '/store/login'
  // and turns them into '/food/store/login'
  return <Navigate to={`/food${location.pathname}${location.search}`} replace />;
};

// const MasterLandingPage = lazy(() => import('./MasterLandingPage'))
const WelcomeScreen = lazy(() => import('../modules/Food/pages/user/WelcomeScreen'))
const LandingPage = lazy(() => import('../modules/Landing/LandingPage'))
const PanelLocale = lazy(() => import('../modules/Food/utils/panelLocale'))
const FranchiseAdminRouter = lazy(() => import('../modules/Food/pages/franchise-admin/routes/FranchiseAdminRouter'))
const SuperAdminRouter = lazy(() => import('../modules/Food/pages/superadmin/routes/SuperAdminRouter'))
const StoreManagerRouter = lazy(() => import('../modules/Food/pages/store-manager/routes/StoreManagerRouter'))

const SuperAdminLogin = lazy(() => import('../modules/Food/pages/superadmin/auth/SuperAdminLogin'))
const StoreLogin = lazy(() => import('../modules/Food/pages/store-manager/auth/StoreLogin'))
const FranchiseAdminLogin = lazy(() => import('../modules/Food/pages/franchise-admin/auth/AdminLogin'))


// papavegpizza.com opens the public landing page. The app shells (Flutter / React Native / Android webview) keep
// going straight to the welcome screen, as before.
const isNativeShell = () => {
  if (typeof window === 'undefined') return false
  const ua = String(window.navigator?.userAgent || '').toLowerCase()
  return Boolean(window.flutter_inappwebview) || Boolean(window.ReactNativeWebView) || window.location.protocol === 'file:' || ua.includes(' wv') || ua.includes('; wv')
}
const RootPage = ({ page = 'home' }) => (isNativeShell() ? <Navigate to="/welcome" replace /> : <LandingPage key={page} page={page} />)

export function AppRoutes() {
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    if (typeof window === 'undefined') return

    const protocol = String(window.location?.protocol || '').toLowerCase()
    const userAgent = String(window.navigator?.userAgent || '').toLowerCase()
    const isNativeLikeShell =
      Boolean(window.flutter_inappwebview) ||
      Boolean(window.ReactNativeWebView) ||
      protocol === 'file:' ||
      userAgent.includes(' wv') ||
      userAgent.includes('; wv')

    if (!isNativeLikeShell) return

    const route = `${location.pathname || ''}${location.search || ''}`
    if (route.startsWith('/admin') || route.startsWith('/superadmin') || (route.startsWith('/food/') && localStorage.getItem('user_authenticated') === 'true')) {
      localStorage.setItem(NATIVE_LAST_ROUTE_KEY, route)
    }
  }, [location.pathname, location.search])

  // Staff panels outside /food (super admin, franchise admin, store operations) and the delivery app register this
  // browser for push the same way the /food apps do. The delivery app used to register only when its Profile tab was
  // opened, so a rider who stayed on Home never got a token. Loaded on demand so the Firebase SDK stays out of the first bundle.
  useEffect(() => {
    const path = location.pathname || ''
    if (!/^\/(superadmin|franchise-admin|store-operations|food\/delivery)(\/|$)/.test(path)) return
    import('@food/utils/firebaseMessaging')
      .then(({ registerWebPushForCurrentModule }) => registerWebPushForCurrentModule(path))
      .catch(() => {})
  }, [location.pathname])

  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        {/* Auth Module */}
        <Route path="/delivery/auth/*" element={<Suspense fallback={<PageLoader />}><AuthApp /></Suspense>} />
        <Route path="/store/auth/*" element={<Suspense fallback={<PageLoader />}><AuthApp /></Suspense>} />

        {/* Delivery V2 Module */}
        <Route path="/delivery" element={<Navigate to="/food/delivery/welcome" replace />} />
        <Route path="/delivery/*" element={<Navigate to="/food/delivery/welcome" replace />} />
        <Route path="/food/delivery/*" element={<Suspense fallback={<PageLoader />}><DeliveryV2App /></Suspense>} />

        {/* Food Module - Handle both /food and root / for the user app */}
        <Route path="/food/*" element={<FoodAppWrapper />} />

        {/* Unified Authentication Routes */}
        <Route path="/superadmin/login" element={<Suspense fallback={<PageLoader />}><PanelLocale><SuperAdminLogin /></PanelLocale></Suspense>} />
        <Route path="/admin/login" element={<Navigate to="/superadmin/login" replace />} />
        <Route path="/franchise-admin/login" element={<Suspense fallback={<PageLoader />}><PanelLocale><FranchiseAdminLogin /></PanelLocale></Suspense>} />
        <Route path="/store-operation/login" element={<Suspense fallback={<PageLoader />}><PanelLocale><StoreLogin /></PanelLocale></Suspense>} />

        {/* Redirects for Store operations shortcut URLs */}
        <Route path="/store/dashboard" element={<Navigate to="/store-operations/dashboard" replace />} />
        <Route path="/store/my-tasks" element={<Navigate to="/store-operations/tasks" replace />} />

        {/* Global Franchise Admin Portal */}
        <Route path="/franchise-admin/*" element={
          <ProtectedRoute module="admin" requiredRole="franchise-admin" loginPath="/franchise-admin/login">
            <Suspense fallback={<PageLoader />}>
              <PanelLocale><FranchiseAdminRouter /></PanelLocale>
            </Suspense>
          </ProtectedRoute>
        } />
        <Route path="/admin/*" element={<Navigate to="/franchise-admin/dashboard" replace />} />
        
        {/* Unified Store Operations Panel (Role-Based) */}
        <Route path="/store-operations/*" element={
          <ProtectedRoute module="admin" requiredRole={["store-manager"]} loginPath="/store-operation/login">
            <Suspense fallback={<PageLoader />}>
              <PanelLocale><StoreManagerRouter /></PanelLocale>
            </Suspense>
          </ProtectedRoute>
        } />

        {/* Super Admin Portal */}
        <Route path="/superadmin/*" element={
          <ProtectedRoute module="admin" requiredRole="superadmin" loginPath="/superadmin/login">
            <Suspense fallback={<PageLoader />}><PanelLocale><SuperAdminRouter /></PanelLocale></Suspense>
          </ProtectedRoute>
        } />


        {/* Welcome Screen */}
        <Route path="/welcome" element={<Suspense fallback={<PageLoader />}><WelcomeScreen /></Suspense>} />

        {/* Handle root and other paths via FoodAppWrapper */}
        <Route path="/" element={<RootPage />} />
        <Route path="/terms" element={<RootPage page="terms" />} />
        <Route path="/privacy" element={<RootPage page="privacy" />} />
        <Route path="/contact" element={<RootPage page="contact" />} />
        <Route path="/*" element={<FoodAppWrapper />} />
      </Routes>
    </Suspense>
  )
}

export default AppRoutes
