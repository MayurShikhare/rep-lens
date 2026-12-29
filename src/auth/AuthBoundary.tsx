import {ClerkProvider, SignIn, UserButton, useAuth} from '@clerk/react';
import {createContext, useCallback, useContext, useRef, type ReactNode} from 'react';

type TokenGetter = () => Promise<string | null>;
const TokenContext = createContext<TokenGetter | null>(null);
const localToken: TokenGetter = async () => null;

export function useSessionToken(): TokenGetter {
  const getter = useContext(TokenContext);
  if (!getter) throw new Error('useSessionToken must be used inside AuthBoundary.');
  return getter;
}

function SessionBoundary({children}: {children: ReactNode}) {
  const {isLoaded, isSignedIn, userId, getToken} = useAuth();
  const getterRef = useRef(getToken);
  getterRef.current = getToken;
  const tokenGetter = useCallback<TokenGetter>(() => getterRef.current(), []);
  if (!isLoaded) return <main aria-busy="true"><p>Loading your session…</p></main>;
  if (!isSignedIn) return <main className="auth-screen"><h1>Sign in to RepLens</h1>
    <p>Access is by invitation. Use the email address on your invitation.</p>
    <SignIn routing="hash" />
  </main>;
  return <TokenContext.Provider key={userId} value={tokenGetter}>
    <div className="auth-account"><UserButton /></div>
    {children}
  </TokenContext.Provider>;
}

export function AuthBoundary({publishableKey, children, localDevelopment = false}: {
  publishableKey?: string; children: ReactNode; localDevelopment?: boolean;
}) {
  if (localDevelopment && import.meta.env.DEV) return <TokenContext.Provider value={localToken}>
    <p role="status">Local development — authentication is disabled.</p>{children}
  </TokenContext.Provider>;
  if (!publishableKey?.trim()) return <main role="alert"><h1>Sign-in is not configured</h1>
    <p>The application owner needs to finish authentication setup.</p></main>;
  return <ClerkProvider publishableKey={publishableKey}>
    <SessionBoundary>{children}</SessionBoundary>
  </ClerkProvider>;
}
