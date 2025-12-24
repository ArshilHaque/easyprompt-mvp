/**
 * Auth helper for Chrome extension
 * Handles Supabase authentication and token storage using chrome.storage.local
 */

// Supabase client (will be initialized after loading Supabase library)
let supabaseClient = null;

// Promise for Supabase library loading (prevents duplicate loads)
let supabaseLibraryLoadPromise = null;

// Promise for Supabase client initialization (prevents duplicate initialization)
let supabaseClientInitPromise = null;

/**
 * Load Supabase library script asynchronously
 * Uses chrome.runtime.getURL to load from extension's web_accessible_resources
 * Waits for script to fully execute and verify createClient exists
 * @returns {Promise<void>}
 */
async function loadSupabaseLibrary() {
  // Return existing promise if already loading
  if (supabaseLibraryLoadPromise) {
    return supabaseLibraryLoadPromise;
  }

  // Check if already loaded and verified
  if (typeof window !== 'undefined' && window.supabase && typeof window.supabase.createClient === 'function') {
    console.log('Auth: Supabase library already loaded and verified');
    return Promise.resolve();
  }

  // Create new load promise
  supabaseLibraryLoadPromise = new Promise((resolve, reject) => {
    // Check if we're in a Chrome extension context
    if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.getURL) {
      const error = new Error('Chrome extension API not available');
      console.error('Auth:', error.message);
      reject(error);
      return;
    }

    // Check if script is already being loaded or loaded
    const existingScript = document.querySelector('script[src*="supabase"]');
    if (existingScript) {
      // Script exists, check if it's loaded and verified
      if (typeof window !== 'undefined' && 
          window.supabase && 
          typeof window.supabase.createClient === 'function') {
        console.log('Auth: Supabase library already loaded via existing script');
        resolve();
        return;
      }
      // Script exists but not loaded yet, wait for load event
      const checkLoaded = () => {
        // Wait a bit for script to execute
        setTimeout(() => {
          if (typeof window !== 'undefined' && 
              window.supabase && 
              typeof window.supabase.createClient === 'function') {
            console.log('Auth: Supabase library loaded via existing script');
            resolve();
          } else {
            // Retry checking
            const maxRetries = 20;
            let retries = 0;
            const retryCheck = setInterval(() => {
              retries++;
              if (typeof window !== 'undefined' && 
                  window.supabase && 
                  typeof window.supabase.createClient === 'function') {
                clearInterval(retryCheck);
                console.log('Auth: Supabase library loaded via existing script (after retry)');
                resolve();
              } else if (retries >= maxRetries) {
                clearInterval(retryCheck);
                reject(new Error('Supabase library script loaded but createClient not available after retries'));
              }
            }, 50);
          }
        }, 100);
      };
      existingScript.addEventListener('load', checkLoaded);
      existingScript.addEventListener('error', () => {
        reject(new Error('Failed to load existing Supabase library script'));
      });
      // If already loaded, check immediately
      if (existingScript.complete || existingScript.readyState === 'complete') {
        checkLoaded();
      }
      return;
    }

    // Create and inject script
    // CRITICAL: Protect window.supabase from being overwritten
    const originalSupabase = window.supabase;
    const script = document.createElement('script');
    const scriptUrl = chrome.runtime.getURL('libs/supabase.umd.js');
    script.src = scriptUrl;
    script.type = 'text/javascript';
    script.async = false; // Ensure synchronous execution order
    
    script.onload = () => {
      // Wait for script to fully execute and verify supabase is available
      // UMD bundles need a moment to execute the IIFE and assign to window.supabase
      const maxRetries = 30;
      let retries = 0;
      const checkSupabase = setInterval(() => {
        retries++;
        // CRITICAL: Verify window.supabase.createClient is a function
        // Goal: typeof window.supabase.createClient === "function"
        if (typeof window !== 'undefined' && 
            window.supabase && 
            typeof window.supabase.createClient === 'function') {
          clearInterval(checkSupabase);
          console.log('Auth: Supabase library loaded successfully from extension resources');
          console.log('Auth: Verified typeof window.supabase.createClient === "function"');
          resolve();
        } else if (retries >= maxRetries) {
          clearInterval(checkSupabase);
          const error = new Error('Supabase library loaded but createClient function not available after retries');
          console.error('Auth:', error.message);
          console.error('Auth: typeof window:', typeof window);
          console.error('Auth: typeof window.supabase:', typeof window.supabase);
          console.error('Auth: window.supabase:', window.supabase);
          if (window.supabase) {
            console.error('Auth: window.supabase keys:', Object.keys(window.supabase));
            console.error('Auth: typeof window.supabase.createClient:', typeof window.supabase.createClient);
          }
          // Restore original if it was overwritten
          if (originalSupabase && !window.supabase) {
            window.supabase = originalSupabase;
          }
          reject(error);
        }
      }, 50); // Check every 50ms, up to 1.5 seconds
    };
    
    script.onerror = () => {
      const error = new Error(`Failed to load Supabase library from extension resources: ${scriptUrl}`);
      console.error('Auth:', error.message);
      reject(error);
    };
    
    document.head.appendChild(script);
  });

  return supabaseLibraryLoadPromise;
}

/**
 * Get or initialize Supabase client
 * Ensures library is loaded and client is initialized before returning
 * @returns {Promise<object>} Supabase client instance
 */
async function getSupabaseClient() {
  // Return existing client if already initialized
  if (supabaseClient) {
    return supabaseClient;
  }

  // Return existing init promise if already initializing
  if (supabaseClientInitPromise) {
    return supabaseClientInitPromise;
  }

  // Create new init promise
  supabaseClientInitPromise = (async () => {
    try {
      // Step 1: Load Supabase library
      await loadSupabaseLibrary();

      // Step 2: Verify supabase is available (never reference global directly, use window.supabase)
      // Wait a moment for UMD bundle to fully execute
      let retries = 0;
      const maxRetries = 10;
      while (retries < maxRetries) {
        if (typeof window !== 'undefined' && window.supabase && typeof window.supabase.createClient === 'function') {
          break; // Found it!
        }
        if (retries === 0) {
          // First check - wait a bit longer for script execution
          await new Promise(resolve => setTimeout(resolve, 100));
        } else {
          await new Promise(resolve => setTimeout(resolve, 50));
        }
        retries++;
      }
      
      if (typeof window === 'undefined' || !window.supabase || typeof window.supabase.createClient !== 'function') {
        console.error('Auth: window.supabase:', typeof window.supabase);
        console.error('Auth: window.supabase.createClient:', typeof window.supabase?.createClient);
        throw new Error('Supabase library loaded but createClient function not available after verification');
      }
      
      console.log('Auth: Verified window.supabase.createClient is available');

      // Step 3: Get Supabase config from window (set by config.js)
      const SUPABASE_URL = window.SUPABASE_URL;
      const SUPABASE_ANON_KEY = window.SUPABASE_ANON_KEY;

      if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
        throw new Error(`Supabase configuration not found. URL: ${SUPABASE_URL ? 'Present' : 'Missing'}, Key: ${SUPABASE_ANON_KEY ? 'Present' : 'Missing'}`);
      }

      // Step 4: Verify we're using ANON_KEY (public key), not service role key
      if (SUPABASE_ANON_KEY.includes('service_role') || SUPABASE_ANON_KEY.length < 100) {
        throw new Error('ERROR - Using service role key or invalid key! Extension must use SUPABASE_ANON_KEY');
      }

      // Step 5: Initialize Supabase client with Chrome extension-specific configuration
      // CRITICAL: Disable session persistence, auto-refresh, and URL detection
      // Chrome extensions must handle session storage manually via chrome.storage.local
      supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: {
          persistSession: false,        // Don't use localStorage
          autoRefreshToken: false,     // Don't auto-refresh (we'll handle manually)
          detectSessionInUrl: false,    // Don't detect session in URL
          storage: {
            getItem: async (key) => {
              // Custom storage that uses chrome.storage.local
              if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
                const result = await chrome.storage.local.get([key]);
                return result[key] || null;
              }
              return null;
            },
            setItem: async (key, value) => {
              // Custom storage that uses chrome.storage.local
              if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
                await chrome.storage.local.set({ [key]: value });
              }
            },
            removeItem: async (key) => {
              // Custom storage that uses chrome.storage.local
              if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
                await chrome.storage.local.remove([key]);
              }
            }
          }
        }
      });
      
      console.log('Auth: Supabase client initialized with extension configuration');
      
      // Step 6: Restore session from storage
      await restoreSession();
      
      return supabaseClient;
    } catch (error) {
      // Reset init promise on error so it can be retried
      supabaseClientInitPromise = null;
      console.error('Auth: Error initializing Supabase client:', error);
      throw error;
    }
  })();

  return supabaseClientInitPromise;
}

/**
 * Initialize Supabase client (legacy function for compatibility)
 * @returns {Promise<void>}
 */
async function initSupabase() {
  try {
    await getSupabaseClient();
  } catch (error) {
    console.error('Auth: initSupabase failed:', error);
    throw error;
  }
}

/**
 * Restore Supabase session from chrome.storage.local
 * For Chrome extensions, we restore the session manually
 * @returns {Promise<void>}
 */
async function restoreSession() {
  try {
    // Ensure client is initialized
    const client = await getSupabaseClient();
    if (!client) {
      console.warn('Auth: Cannot restore session - Supabase client not initialized');
      return;
    }

    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      const result = await chrome.storage.local.get(['supabase_session', 'authToken']);
      
      // Try to restore full session first
      if (result.supabase_session) {
        try {
          const session = JSON.parse(result.supabase_session);
          if (session.access_token) {
            // Verify token is not expired
            if (session.expires_at && session.expires_at * 1000 < Date.now()) {
              console.warn('Auth: Stored session expired, clearing');
              await chrome.storage.local.remove(['supabase_session', 'authToken']);
              return;
            }

            // Set session in Supabase client
            // Note: With persistSession: false, this won't persist automatically
            const { data, error } = await client.auth.setSession({
              access_token: session.access_token,
              refresh_token: session.refresh_token
            });
            
            if (error) {
              console.warn('Auth: Error setting session, token may be invalid', error);
              // Clear invalid session
              await chrome.storage.local.remove(['supabase_session', 'authToken']);
            } else {
              console.log('Auth: Session restored successfully');
              // Update storage with fresh session data if available
              if (data.session) {
                await chrome.storage.local.set({
                  authToken: data.session.access_token,
                  supabase_session: JSON.stringify({
                    access_token: data.session.access_token,
                    refresh_token: data.session.refresh_token,
                    expires_at: data.session.expires_at,
                    expires_in: data.session.expires_in,
                    token_type: data.session.token_type,
                    user: data.session.user
                  })
                });
              }
            }
          }
        } catch (parseError) {
          console.warn('Auth: Error parsing session', parseError);
          // Clear corrupted session
          await chrome.storage.local.remove(['supabase_session']);
        }
      } else if (result.authToken) {
        // Fallback: if we only have authToken, verify it's still valid
        console.log('Auth: Found authToken, verifying validity...');
        // We'll verify when getAuthToken() is called
      }
    }
  } catch (error) {
    console.warn('Auth: Error restoring session', error);
  }
}

/**
 * Set authentication token (legacy function for compatibility)
 * @param {string} token - The Supabase access token to store
 * @returns {Promise<void>}
 */
async function setAuthToken(token) {
  try {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      await chrome.storage.local.set({ authToken: token });
    }
  } catch (error) {
    console.warn('Auth: Error saving token', error);
    throw error;
  }
}

/**
 * Get authentication token
 * For Chrome extensions, primarily uses chrome.storage.local
 * Returns null if no token (allows anonymous flows)
 * @returns {Promise<string|null>} The token or null if not found
 */
async function getAuthToken() {
  try {
    // Primary source: chrome.storage.local (extension storage)
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      const result = await chrome.storage.local.get(['authToken', 'supabase_session']);
      
      // Check if we have a stored token
      if (result.authToken) {
        // Verify token is not expired if we have session data
        if (result.supabase_session) {
          try {
            const session = JSON.parse(result.supabase_session);
            if (session.expires_at && session.expires_at * 1000 < Date.now()) {
              console.warn('Auth: Stored token expired, clearing');
              await chrome.storage.local.remove(['authToken', 'supabase_session']);
              return null;
            }
          } catch (e) {
            // If we can't parse session, just use the token
            console.warn('Auth: Could not parse session, using token anyway');
          }
        }
        
        // Ensure Supabase client is initialized (for session management)
        try {
          const client = await getSupabaseClient();
          
          // Try to restore session in Supabase client if not already set
          if (client) {
            const { data: { session } } = await client.auth.getSession();
            if (!session && result.supabase_session) {
              // Try to restore session
              try {
                const sessionData = JSON.parse(result.supabase_session);
                await client.auth.setSession({
                  access_token: sessionData.access_token,
                  refresh_token: sessionData.refresh_token
                });
              } catch (e) {
                // If restoration fails, still return the token
                console.warn('Auth: Could not restore session in client, using token from storage');
              }
            }
          }
        } catch (e) {
          // If client initialization fails, still return the token
          console.warn('Auth: Could not initialize client, using token from storage');
        }
        
        return result.authToken;
      }
    }

    // Fallback: try Supabase client session (if somehow set)
    try {
      const client = await getSupabaseClient();
      if (client) {
        const { data: { session } } = await client.auth.getSession();
        if (session && session.access_token) {
          // Sync to chrome.storage.local
          if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
            chrome.storage.local.set({
              authToken: session.access_token,
              supabase_session: JSON.stringify({
                access_token: session.access_token,
                refresh_token: session.refresh_token,
                expires_at: session.expires_at,
                expires_in: session.expires_in,
                token_type: session.token_type,
                user: session.user
              })
            }).catch(err => console.warn('Auth: Error syncing token to storage', err));
          }
          return session.access_token;
        }
      }
    } catch (e) {
      // If client not available, continue to return null (anonymous flow)
      console.warn('Auth: Could not get client session, continuing with anonymous flow');
    }
    
    // No token found - return null (allows anonymous flows)
    return null;
  } catch (error) {
    console.warn('Auth: Error reading token', error);
    return null; // Return null on error to allow anonymous flows
  }
}

/**
 * Remove authentication token
 * @returns {Promise<void>}
 */
async function removeAuthToken() {
  try {
    // Sign out from Supabase
    try {
      const client = await getSupabaseClient();
      if (client) {
        await client.auth.signOut();
      }
    } catch (e) {
      // If client not available, continue with cleanup
      console.warn('Auth: Could not sign out from Supabase client, continuing with cleanup');
    }

    // Remove from chrome.storage.local
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      await chrome.storage.local.remove(['authToken', 'supabase_session']);
    }
    
    // Also remove from localStorage (website token)
    if (typeof window !== 'undefined' && window.localStorage) {
      localStorage.removeItem('supabase_token');
    }
  } catch (error) {
    console.warn('Auth: Error removing token', error);
    throw error;
  }
}

/**
 * Login with email and password
 * Manual login using signInWithPassword for Chrome extensions
 * @param {string} email - User email
 * @param {string} password - User password
 * @returns {Promise<{success: boolean, error?: string, message?: string}>}
 */
async function login(email, password) {
  try {
    // Validate inputs
    if (!email || !email.trim()) {
      return { success: false, error: 'Email is required' };
    }
    if (!password || !password.trim()) {
      return { success: false, error: 'Password is required' };
    }

    // Get Supabase client (ensures library is loaded and client is initialized)
    const client = await getSupabaseClient();
    if (!client) {
      console.error('Auth: Supabase client not initialized after getSupabaseClient()');
      return { success: false, error: 'Supabase client not initialized. Please refresh the page.' };
    }

    console.log('Auth: Attempting login for:', email);

    // Sign in with Supabase using signInWithPassword
    const { data, error } = await client.auth.signInWithPassword({
      email: email.trim(),
      password: password
    });

    if (error) {
      // Log full error details for debugging
      console.error('Auth: Login error details:', {
        message: error.message,
        status: error.status,
        name: error.name,
        error: error
      });
      
      // Return user-friendly error message
      return { 
        success: false, 
        error: error.message || 'Login failed. Please check your email and password.' 
      };
    }

    if (!data || !data.session) {
      console.error('Auth: No session received from Supabase');
      return { success: false, error: 'No session received. Please try again.' };
    }

    // Store session in chrome.storage.local
    // Store both access_token and full session for compatibility
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      const sessionData = {
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token,
        expires_at: data.session.expires_at,
        expires_in: data.session.expires_in,
        token_type: data.session.token_type,
        user: data.session.user
      };

      await chrome.storage.local.set({
        authToken: data.session.access_token,
        supabase_session: JSON.stringify(sessionData)
      });

      console.log('Auth: Login successful, session stored in chrome.storage.local');
      console.log('Auth: User ID:', data.session.user?.id);
      console.log('Auth: User email:', data.session.user?.email);
    } else {
      console.warn('Auth: chrome.storage.local not available, session not persisted');
      return { success: false, error: 'Storage not available. Please check extension permissions.' };
    }

    return { success: true };
  } catch (error) {
    // Log full exception for debugging
    console.error('Auth: Login exception:', {
      message: error.message,
      stack: error.stack,
      error: error
    });
    
    return { 
      success: false, 
      error: error.message || 'An unexpected error occurred. Please try again.' 
    };
  }
}

/**
 * Sign up with email and password
 * @param {string} email - User email
 * @param {string} password - User password
 * @returns {Promise<{success: boolean, error?: string, message?: string}>}
 */
async function signUp(email, password) {
  try {
    // Validate inputs
    if (!email || !email.trim()) {
      return { success: false, error: 'Email is required' };
    }
    if (!password || !password.trim()) {
      return { success: false, error: 'Password is required' };
    }

    // Get Supabase client (ensures library is loaded and client is initialized)
    const client = await getSupabaseClient();
    if (!client) {
      console.error('Auth: Supabase client not initialized after getSupabaseClient()');
      return { success: false, error: 'Supabase client not initialized. Please refresh the page.' };
    }

    console.log('Auth: Attempting sign up for:', email);

    // Sign up with Supabase
    const { data, error } = await client.auth.signUp({
      email: email.trim(),
      password: password
    });

    if (error) {
      // Log full error details for debugging
      console.error('Auth: Sign up error details:', {
        message: error.message,
        status: error.status,
        name: error.name,
        error: error
      });
      
      return { 
        success: false, 
        error: error.message || 'Sign up failed. Please try again.' 
      };
    }

    // If session is immediately available (email confirmation disabled), store it
    if (data.session) {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        const sessionData = {
          access_token: data.session.access_token,
          refresh_token: data.session.refresh_token,
          expires_at: data.session.expires_at,
          expires_in: data.session.expires_in,
          token_type: data.session.token_type,
          user: data.session.user
        };

        await chrome.storage.local.set({
          authToken: data.session.access_token,
          supabase_session: JSON.stringify(sessionData)
        });

        console.log('Auth: Sign up successful, session stored');
        return { success: true };
      } else {
        return { success: false, error: 'Storage not available. Please check extension permissions.' };
      }
    }

    // Otherwise, user needs to confirm email
    console.log('Auth: Sign up successful, email confirmation required');
    return { 
      success: true, 
      message: 'Please check your email to confirm your account' 
    };
  } catch (error) {
    // Log full exception for debugging
    console.error('Auth: Sign up exception:', {
      message: error.message,
      stack: error.stack,
      error: error
    });
    
    return { 
      success: false, 
      error: error.message || 'An unexpected error occurred. Please try again.' 
    };
  }
}

/**
 * Logout user
 * @returns {Promise<void>}
 */
async function logout() {
  await removeAuthToken();
}

/**
 * Get current user
 * @returns {Promise<object|null>} User object or null
 */
async function getCurrentUser() {
  try {
    const client = await getSupabaseClient();
    if (client) {
      const { data: { user } } = await client.auth.getUser();
      return user;
    }
  } catch (error) {
    console.warn('Auth: Error getting user', error);
  }
  return null;
}

/**
 * Check if user has an authentication token
 * @returns {Promise<boolean>}
 */
async function hasAuthToken() {
  const token = await getAuthToken();
  return !!token;
}

// Export functions
// Use a single export object to avoid conflicts
if (typeof module !== 'undefined' && module.exports) {
  // Clear any existing exports first
  const authExports = { 
    setAuthToken, 
    getAuthToken, 
    removeAuthToken, 
    hasAuthToken,
    login,
    signUp,
    logout,
    getCurrentUser,
    initSupabase,
    restoreSession,
    getSupabaseClient
  };
  module.exports = authExports;
}

// Also make available on window for direct access (if needed)
if (typeof window !== 'undefined') {
  window.EasyPromptAuth = { 
    setAuthToken, 
    getAuthToken, 
    removeAuthToken, 
    hasAuthToken,
    login,
    signUp,
    logout,
    getCurrentUser,
    initSupabase,
    restoreSession,
    getSupabaseClient
  };
  console.log("EASYPROMPT_AUTH_LOADED");
  
  // Initialize Supabase on load (non-blocking, will be ready when needed)
  // Don't block on this - getSupabaseClient() will handle initialization when called
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      initSupabase().catch(err => console.warn('Auth: Failed to pre-initialize Supabase', err));
    });
  } else {
    initSupabase().catch(err => console.warn('Auth: Failed to pre-initialize Supabase', err));
  }
}
