// ========================================
// EASYPROMPT INJECTION CONFIRMATION
// ========================================
// Immediately log to verify script is loading
try {
  console.log("EASYPROMPT_SCRIPT_LOADED");
  console.log(
    "%c🚀 EASYPROMPT INJECTED 🚀",
    "font-size: 24px; font-weight: bold; color: #3b82f6; background: #dbeafe; padding: 10px 20px; border-radius: 8px; border: 3px solid #3b82f6;"
  );
} catch(e) {
  console.error("EASYPROMPT_INIT_ERROR", e);
}
console.log(
  "%c✅ EasyPrompt content script successfully injected into ChatGPT",
  "font-size: 16px; font-weight: bold; color: #059669; background: #d1fae5; padding: 8px 16px; border-radius: 6px;"
);
console.log(
  "%c📍 URL: " + window.location.href,
  "font-size: 14px; color: #374151; background: #f3f4f6; padding: 6px 12px; border-radius: 4px;"
);
console.log(
  "%c📊 Document State: " + document.readyState,
  "font-size: 14px; color: #374151; background: #f3f4f6; padding: 6px 12px; border-radius: 4px;"
);
console.log("EasyPrompt content script loaded");
console.log("EasyPrompt: Current URL:", window.location.href);
console.log("EasyPrompt: Document ready state:", document.readyState);

// Get API_BASE_URL from config.js (already set on window by config.js)
// Use window.API_BASE_URL directly - don't redeclare to avoid conflicts
// Since config.js is loaded first in manifest.json, window.API_BASE_URL is available
const getApiBaseUrl = function() {
  if (typeof window !== 'undefined' && window.API_BASE_URL) {
    return window.API_BASE_URL;
  }
  if (typeof module !== 'undefined' && module.exports && module.exports.API_BASE_URL) {
    return module.exports.API_BASE_URL;
  }
  // Fallback if config.js didn't load
  return 'https://easyprompt-backend-production.up.railway.app';
};

// Use the function result - this creates a new binding, not a redeclaration
// We assign the result of the function call, not the variable itself
const API_BASE_URL = getApiBaseUrl();

// Log API_BASE_URL on startup and validate it
console.log("EasyPrompt: API_BASE_URL =", API_BASE_URL);

// Validate API_BASE_URL - prevent localhost usage
if (API_BASE_URL.includes('localhost') || API_BASE_URL.includes('127.0.0.1') || API_BASE_URL.startsWith('http://')) {
  const errorMsg = `EasyPrompt ERROR: Invalid API_BASE_URL detected: ${API_BASE_URL}. Only production backend allowed!`;
  console.error(errorMsg);
  throw new Error(errorMsg);
}

// ========================================
// AUTHENTICATION - Background.js Only
// ========================================
// All authentication is handled via background.js to avoid "Extension context invalidated" errors
// content.js never initializes or uses Supabase directly

/**
 * Get auth token from background.js
 * Background.js is the single source of truth for authentication
 * Returns authToken or proToken (prefers proToken if available)
 */
const getAuthTokenFromBackground = async () => {
  try {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage(
        { action: 'GET_AUTH_TOKEN' },
        (response) => {
          if (chrome.runtime.lastError) {
            console.error('[AUTH] Content: Error getting auth token:', chrome.runtime.lastError);
            resolve(null);
            return;
          }
          
          if (response && typeof response.token === 'string' && response.token.trim().length > 0) {
            resolve(response.token);
          } else {
            resolve(null);
          }
        }
      );
    });
  } catch (error) {
    console.error('[AUTH] Content: Error getting auth token from background', error);
    return null;
  }
};

/**
 * Check if user is authenticated (has authToken or proToken)
 * This determines whether to use backend credits (authenticated) or anonymous credits (not authenticated)
 * Uses background.js as single source of truth to avoid "Extension context invalidated" errors
 */
const isUserAuthenticated = async () => {
  try {
    // Send message to background.js to check auth status
    // Background.js reads tokens from chrome.storage.local safely
    return new Promise((resolve) => {
      chrome.runtime.sendMessage(
        { action: 'CHECK_AUTH_STATUS' },
        (response) => {
          if (chrome.runtime.lastError) {
            console.error('[AUTH] Content: Error checking auth status:', chrome.runtime.lastError);
            // On error, assume not authenticated to be safe
            resolve(false);
            return;
          }
          
          if (response && typeof response.authenticated === 'boolean') {
            resolve(response.authenticated);
          } else {
            console.warn('[AUTH] Content: Invalid response from background:', response);
            resolve(false);
          }
        }
      );
    });
  } catch (error) {
    console.error('[AUTH] Content: Error checking authentication status', error);
    // On error, assume not authenticated to be safe
    return false;
  }
};

/**
 * Check if extension has Pro token (Follow-up gating)
 * Follow-up requires proToken, not just connection
 */
const hasProToken = async () => {
  try {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      const result = await chrome.storage.local.get(['proToken']);
      return !!result.proToken;
    }
    return false;
  } catch (error) {
    console.error('EasyPrompt: Error checking proToken', error);
    return false;
  }
};

/**
 * Get Pro token for API calls
 */
const getProToken = async () => {
  try {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      const result = await chrome.storage.local.get(['proToken']);
      return result.proToken || null;
    }
    return null;
  } catch (error) {
    console.error('EasyPrompt: Error getting proToken', error);
    return null;
  }
};

/**
 * Check if extension is connected (kept for backward compatibility)
 * Extension connection is based on "connected" flag
 */
const isExtensionConnected = async () => {
  try {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      const result = await chrome.storage.local.get(['connected']);
      return result.connected === true;
    }
    return false;
  } catch (error) {
    console.error('EasyPrompt: Error checking connection flag', error);
    return false;
  }
};

/**
 * Check if extension has Pro token (from website handoff)
 * Extension auth is based ONLY on extension_pro_token
 * (Kept for backward compatibility, but Follow-up now uses connected flag)
 */
const hasExtensionProToken = async () => {
  try {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      const result = await chrome.storage.local.get(['extension_pro_token']);
      return !!result.extension_pro_token;
    }
    return false;
  } catch (error) {
    console.error('EasyPrompt: Error checking extension_pro_token', error);
    return false;
  }
};

/**
 * Get extension Pro token (from website handoff)
 */
const getExtensionProToken = async () => {
  try {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      const result = await chrome.storage.local.get(['extension_pro_token']);
      return result.extension_pro_token || null;
    }
    return null;
  } catch (error) {
    console.error('EasyPrompt: Error getting extension_pro_token', error);
    return null;
  }
};

// Authentication is handled exclusively via background.js
// No Supabase initialization or auth functions in content.js

console.log("EasyPrompt loaded");

// ========================================
// ANONYMOUS CREDIT TRACKING
// ========================================

const ANONYMOUS_DAILY_CREDITS = 3;
const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Reset anonymous credits if 24 hours have passed
 * Returns true if reset occurred, false otherwise
 */
async function resetAnonCreditsIfNeeded() {
  try {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      const result = await chrome.storage.local.get(['anonCredits', 'anonLastReset']);
      const now = Date.now();
      const lastReset = result.anonLastReset || 0;
      
      // If anonLastReset is missing OR 24 hours have passed, reset credits
      if (!result.anonLastReset || (now - lastReset) >= MILLISECONDS_PER_DAY) {
        await chrome.storage.local.set({
          anonCredits: ANONYMOUS_DAILY_CREDITS,
          anonLastReset: now
        });
        console.log(`[ANON CREDITS] Reset anonymous credits to ${ANONYMOUS_DAILY_CREDITS} (24h reset)`);
        return true;
      }
      return false;
    }
    return false;
  } catch (error) {
    console.error('EasyPrompt: Error resetting anonymous credits', error);
    return false;
  }
}

/**
 * Get current anonymous credits (with automatic daily reset)
 */
async function getAnonCredits() {
  try {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      // Check and reset if needed
      await resetAnonCreditsIfNeeded();
      
      const result = await chrome.storage.local.get(['anonCredits']);
      const credits = result.anonCredits ?? ANONYMOUS_DAILY_CREDITS;
      
      // Ensure credits are never negative
      if (credits < 0) {
        await chrome.storage.local.set({ anonCredits: 0 });
        return 0;
      }
      
      return credits;
    }
    return ANONYMOUS_DAILY_CREDITS;
  } catch (error) {
    console.error('EasyPrompt: Error getting anonymous credits', error);
    return 0;
  }
}

/**
 * Decrement anonymous credits by 1
 * Returns the new credit count, or throws error if insufficient
 */
async function decrementAnonCredits() {
  try {
    // Ensure credits are reset if needed before decrementing
    await resetAnonCreditsIfNeeded();
    
    const currentCredits = await getAnonCredits();
    
    if (currentCredits <= 0) {
      throw new Error('No free credits remaining');
    }
    
    const newCredits = currentCredits - 1;
    await chrome.storage.local.set({ anonCredits: newCredits });
    console.log(`[ANON CREDITS] Decremented anonymous credits. Remaining: ${newCredits}`);
    
    return newCredits;
  } catch (error) {
    console.error('EasyPrompt: Error decrementing anonymous credits', error);
    throw error;
  }
}

// Initialize anonymous credits on extension load
(async () => {
  try {
    await resetAnonCreditsIfNeeded();
  } catch (error) {
    console.error('EasyPrompt: Error initializing anonymous credits', error);
  }
})();

// Listen for Pro status updates from background script
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'EASYPROMPT_PRO_UPDATED') {
    console.log('Content: EASYPROMPT_PRO_UPDATED message received');
    console.log('Content: proToken provided:', !!message.proToken);
    
    // Store proToken in chrome.storage.local
    const storageData = {
      proToken: message.proToken || null
    };
    
    // Also store as extension_pro_token for backward compatibility
    if (message.proToken) {
      storageData.extension_pro_token = message.proToken;
    }
    
    chrome.storage.local.set(storageData, () => {
      if (chrome.runtime.lastError) {
        console.error('Content: Error saving proToken:', chrome.runtime.lastError);
      } else {
        console.log('Content: Pro token synced successfully');
        if (message.proToken) {
          console.log('Content: Pro status updated - Follow-up is now unlocked');
        } else {
          console.log('Content: Pro token cleared - Follow-up is now locked');
        }
      }
    });
    
    return true; // Keep channel open for async response
  }
  
  return false; // Not handling this message
});

/**
 * Helper function to validate and log API requests
 * @param {string} url - The full API URL
 * @param {RequestInit} options - Fetch options
 * @returns {Promise<Response>} - Fetch response
 */
async function loggedFetch(url, options = {}) {
  // Validate URL - prevent localhost usage
  if (url.includes('localhost') || url.includes('127.0.0.1') || url.startsWith('http://')) {
    const errorMsg = `EasyPrompt ERROR: Invalid API URL detected: ${url}. Only production backend allowed!`;
    console.error(errorMsg);
    throw new Error(errorMsg);
  }

  // Log request URL
  console.log(`EasyPrompt: API Request → ${options.method || 'GET'} ${url}`);

  // Make the fetch call
  const response = await fetch(url, options);

  // Log response status
  console.log(`EasyPrompt: API Response ← ${response.status} ${response.statusText} (${url})`);

  return response;
}

// Global state
let buttonInstance = null;
let dropdownOpen = false;
let observer = null;

// Pro status is determined by background.js via CHECK_AUTH_STATUS
// No local Pro status cache needed


/**
 * Save prompt history to API
 * @param {Object} params - Parameters object
 * @param {string} params.prompt - The prompt text to save
 * @param {string} params.action - The action type (e.g., 'improve', 'refine', 'followup')
 * @param {string} params.token - Authentication token (ignored, read from storage instead)
 * @returns {Promise<Object>} Response data from the API
 * @throws {Error} Network or server error
 */
async function savePromptHistory({ prompt, action, token }) {
  try {
    // Get auth token from background.js
    const authToken = await getAuthTokenFromBackground();
    
    // If no token, don't call backend
    if (!authToken) {
      return;
    }
    
    // Build headers - include Authorization header for consistency
    const headers = {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${authToken}`
    };
    
    const response = await loggedFetch(`${API_BASE_URL}/api/history/save`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        prompt,
        action,
        token: authToken
      })
    });
  
    if (!response.ok) {
      // Handle 401/403 - invalid or expired token
      if (response.status === 401 || response.status === 403) {
        // Silently fail - don't block UI
        return null;
      }
      
      let errorMessage = `Server error: ${response.status}`;
      try {
        const errorData = await response.json();
        errorMessage = errorData.message || errorData.error || errorMessage;
      } catch (e) {
        // If response is not JSON, use status text
        errorMessage = response.statusText || errorMessage;
      }
      throw new Error(errorMessage);
    }
  
    const data = await response.json();
    return data;
  } catch (error) {
    // Silently handle errors - don't block UI
    return null;
  }
}

// Export the function
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { savePromptHistory };
}

/**
 * Improve prompt using backend API
 * Fetches auth token from background.js before making API call
 */
async function improvePromptWithAPI(rawPrompt) {
  console.log('CALLING BACKEND: improvePromptWithAPI entered');
  
  // Get auth token from background.js (prefers proToken, falls back to authToken)
  const authToken = await getAuthTokenFromBackground();
  
  console.log('CALLING BACKEND: Auth token present:', !!authToken);
  if (authToken) {
    console.log('CALLING BACKEND: Auth token length:', authToken.length);
  } else {
    console.log('CALLING BACKEND: No auth token - proceeding with anonymous access');
  }
  
  const backendUrl = `${API_BASE_URL}/api/prompts/improve`;
  console.log('CALLING BACKEND: Backend URL:', backendUrl);
  console.log('CALLING BACKEND: Request payload:', { 
    token: authToken ? `[TOKEN:${authToken.length}chars]` : null,
    original_prompt: rawPrompt.substring(0, 50) + '...'
  });
  
  // Build headers - include Authorization header only if token exists
  const headers = {
    'Content-Type': 'application/json'
  };
  if (authToken) {
    headers['Authorization'] = `Bearer ${authToken}`;
  }
  
  // Build request body - ONLY include token if it exists (never null/undefined/empty)
  const requestBody = {
    original_prompt: rawPrompt
  };
  // Only add token to body if it's a valid non-empty string
  if (authToken && typeof authToken === 'string' && authToken.trim().length > 0) {
    requestBody.token = authToken;
  }
  
  const response = await loggedFetch(backendUrl, {
    method: 'POST',
    headers: headers,
    body: JSON.stringify(requestBody)
  });
  
  if (!response.ok) {
    // Always get backend error message first
    let errorMessage = `API error: ${response.status}`;
    try {
      const errorData = await response.json();
      errorMessage = errorData.error || errorMessage;
    } catch (e) {
      // If response is not JSON, use status text
      errorMessage = response.statusText || errorMessage;
    }
    
    // Handle 401/403 - invalid or expired token (only if we sent a token)
    // For Improve/Refine, always show backend error message, don't override
    if (response.status === 401 || response.status === 403) {
      // Token invalid - backend will handle this, just show error
      throw new Error(errorMessage);
    }
    
    // Handle 402 (Payment Required) - no credits remaining
    if (response.status === 402) {
      // Always use backend error message
      throw new Error(errorMessage);
    }
    
    // For all other errors, use backend error message
    throw new Error(errorMessage);
  }
  
  const data = await response.json();
  
  // Log credits remaining to console (console only, not shown in UI)
  if (data.creditsRemaining !== undefined) {
    console.log(`EasyPrompt: Credits remaining: ${data.creditsRemaining}`);
  }
  
  return data.output || '';
}

/**
 * Refine prompt using backend API (simple, direct refinement like improve)
 * Fetches auth token from background.js before making API call
 */
async function refinePromptWithAPI(rawPrompt) {
  console.log('CALLING BACKEND: refinePromptWithAPI entered');
  
  // Get auth token from background.js (prefers proToken, falls back to authToken)
  const authToken = await getAuthTokenFromBackground();
  
  console.log('CALLING BACKEND: Auth token present:', !!authToken);
  if (authToken) {
    console.log('CALLING BACKEND: Auth token length:', authToken.length);
  } else {
    console.log('CALLING BACKEND: No auth token - proceeding with anonymous access');
  }
  
  const backendUrl = `${API_BASE_URL}/api/prompts/refine`;
  console.log('CALLING BACKEND: Backend URL:', backendUrl);
  console.log('CALLING BACKEND: Request payload:', { 
    token: authToken ? `[TOKEN:${authToken.length}chars]` : null,
    original_prompt: rawPrompt.substring(0, 50) + '...'
  });
  
  // Build headers - include Authorization header only if token exists
  const headers = {
    'Content-Type': 'application/json'
  };
  if (authToken) {
    headers['Authorization'] = `Bearer ${authToken}`;
  }
  
  // Build request body - ONLY include token if it exists (never null/undefined/empty)
  const requestBody = {
    original_prompt: rawPrompt
  };
  // Only add token to body if it's a valid non-empty string
  if (authToken && typeof authToken === 'string' && authToken.trim().length > 0) {
    requestBody.token = authToken;
  }
  
  const response = await loggedFetch(backendUrl, {
    method: 'POST',
    headers: headers,
    body: JSON.stringify(requestBody)
  });
  
  if (!response.ok) {
    // Always get backend error message first
    let errorMessage = `API error: ${response.status}`;
    try {
      const errorData = await response.json();
      errorMessage = errorData.error || errorMessage;
    } catch (e) {
      // If response is not JSON, use status text
      errorMessage = response.statusText || errorMessage;
    }
    
    // Handle 401/403 - invalid or expired token (only if we sent a token)
    // For Improve/Refine, always show backend error message, don't override
    if (response.status === 401 || response.status === 403) {
      // Token invalid - backend will handle this, just show error
      throw new Error(errorMessage);
    }
    
    // Handle 402 (Payment Required) - no credits remaining
    if (response.status === 402) {
      // Always use backend error message
      throw new Error(errorMessage);
    }
    
    // For all other errors, use backend error message
    throw new Error(errorMessage);
  }
  
  const data = await response.json();
  
  // Log credits remaining to console (console only, not shown in UI)
  if (data.creditsRemaining !== undefined) {
    console.log(`EasyPrompt: Credits remaining: ${data.creditsRemaining}`);
  }
  
  // Return options array (MVP behavior)
  if (data.options && Array.isArray(data.options)) {
    return data.options;
  }
  
  // Fallback: if backend returns single output, wrap it in array
  if (data.output) {
    return [data.output];
  }
  
  throw new Error('No refinement options received from backend');
}

/**
 * Normalize and validate questions
 */
function normalizeQuestions(questions) {
  if (!Array.isArray(questions) || questions.length === 0) {
    throw new Error('Invalid questions array from API');
  }
  
  const validQuestions = questions.filter(q => {
    const hasId = q.id && (typeof q.id === 'string' || typeof q.id === 'number');
    const hasQuestion = q.question && typeof q.question === 'string' && q.question.trim().length > 0;
    const hasOptions = Array.isArray(q.options) && q.options.length > 0;
    const validOptions = hasOptions && q.options.every(opt => 
      opt && (opt.label || opt.text) && (opt.value !== undefined)
    );
    return hasId && hasQuestion && validOptions;
  });
  
  if (validQuestions.length === 0) {
    throw new Error('No valid questions found');
  }
  
  return validQuestions.map(q => ({
    id: String(q.id),
    question: q.question.trim(),
    hint: q.hint || 'You can select multiple options',
    options: q.options.map(opt => ({
      label: opt.label || opt.text || String(opt.value),
      value: String(opt.value)
    }))
  }));
}

/**
 * Build refined prompt using backend API
 */
async function buildRefinedPromptWithAPI(originalPrompt, questions, answers, additionalText = '') {
  console.log('CALLING BACKEND: buildRefinedPromptWithAPI entered');
  try {
    // Get auth token from background.js
    const authToken = await getAuthTokenFromBackground();
    
    console.log('CALLING BACKEND: Auth token present:', !!authToken);
    if (authToken) {
      console.log('CALLING BACKEND: Auth token length:', authToken.length);
    } else {
      console.log('CALLING BACKEND: No auth token - proceeding with anonymous access');
    }
    
    // Format the context for the API - only include answered questions
    // answers[q.id] can now be an array (multiple answers) or string (single answer)
    const answeredQuestions = questions.filter(q => {
      const answer = answers[q.id];
      return answer && (Array.isArray(answer) ? answer.length > 0 : answer);
    });
    
    const answersText = answeredQuestions.length > 0 
      ? answeredQuestions.map(q => {
          const answer = answers[q.id];
          const answerText = Array.isArray(answer) ? answer.join(', ') : answer;
          return `- ${q.question}: ${answerText}`;
        }).join('\n')
      : 'No specific answers provided';
    
    // Build context with additional text if provided
    let previousPrompt = `User answers:\n${answersText}`;
    
    if (additionalText) {
      previousPrompt += `\n\nAdditional context/requirements:\n${additionalText}`;
    }
    
    const backendUrl = `${API_BASE_URL}/api/prompts/refine`;
    console.log('CALLING BACKEND: Backend URL:', backendUrl);
    console.log('CALLING BACKEND: Request payload:', { 
      token: authToken ? `[TOKEN:${authToken.length}chars]` : null,
      original_prompt: originalPrompt.substring(0, 50) + '...',
      previous_prompt: previousPrompt ? previousPrompt.substring(0, 50) + '...' : null
    });
    
    // Build headers - include Authorization header only if token exists
    const headers = {
      'Content-Type': 'application/json'
    };
    if (authToken) {
      headers['Authorization'] = `Bearer ${authToken}`;
    }
    
    // Build request body - ONLY include token if it exists (never null/undefined/empty)
    const requestBody = {
      original_prompt: originalPrompt,
      previous_prompt: previousPrompt
    };
    // Only add token to body if it's a valid non-empty string
    if (authToken && typeof authToken === 'string' && authToken.trim().length > 0) {
      requestBody.token = authToken;
    }
    
    const response = await loggedFetch(backendUrl, {
      method: 'POST',
      headers: headers,
      body: JSON.stringify(requestBody)
    });
    
    if (!response.ok) {
      // Always get backend error message first
      let errorMessage = `API error: ${response.status}`;
      try {
        const errorData = await response.json();
        errorMessage = errorData.error || errorMessage;
      } catch (e) {
        // If response is not JSON, use status text
        errorMessage = response.statusText || errorMessage;
      }
      
      // Handle 401/403 - invalid or expired token
      // For Improve/Refine, always show backend error message, don't override
      if (response.status === 401 || response.status === 403) {
        // Token invalid - backend will handle this, just show error
        throw new Error(errorMessage);
      }
      
      // Handle 402 (Payment Required) - no credits remaining
      if (response.status === 402) {
        // Always use backend error message
        throw new Error(errorMessage);
      }
      
      // For all other errors, use backend error message
      throw new Error(errorMessage);
    }
    
    const data = await response.json();
    
    // Log credits remaining to console (console only, not shown in UI)
    if (data.creditsRemaining !== undefined) {
      console.log(`EasyPrompt: Credits remaining: ${data.creditsRemaining}`);
    }
    
    let refined = data.output || '';
    
    // Strip surrounding quotes if present
    let cleanedRefined = refined.trim();
    if ((cleanedRefined.startsWith('"') && cleanedRefined.endsWith('"')) ||
        (cleanedRefined.startsWith("'") && cleanedRefined.endsWith("'"))) {
      cleanedRefined = cleanedRefined.slice(1, -1);
    }
    
    return cleanedRefined;
  } catch (error) {
    console.error('EasyPrompt: API error building refined prompt', error);
    // If error is about credits (402), re-throw to stop processing (alert already shown)
    if (error.message && error.message.includes('No credits remaining')) {
      throw error;
    }
    // Fallback to rule-based building for other errors
    return buildRefinedPrompt(originalPrompt, questions, answers);
  }
}

/**
 * Extract previous messages from ChatGPT DOM
 */
function extractPreviousMessages() {
  let lastUserMessage = null;
  let lastAssistantMessage = null;
  
  // Method 1: Try data-message-author-role attribute (common in ChatGPT)
  const messagesWithRole = Array.from(document.querySelectorAll('[data-message-author-role]'));
  
  // Get the last assistant message
  for (let i = messagesWithRole.length - 1; i >= 0; i--) {
    const msg = messagesWithRole[i];
    const role = msg.getAttribute('data-message-author-role');
    
    if (role === 'assistant' && !lastAssistantMessage) {
      // Find the text content within the message
      const textElement = msg.querySelector('[class*="markdown"], [class*="text"], [class*="content"]') || msg;
      const text = textElement.innerText || textElement.textContent || '';
      if (text.trim() && text.length > 10) {
        lastAssistantMessage = text.trim();
      }
    }
    
    if (role === 'user' && !lastUserMessage) {
      const textElement = msg.querySelector('[class*="text"], [class*="content"]') || msg;
      const text = textElement.innerText || textElement.textContent || '';
      if (text.trim() && text.length > 5) {
        lastUserMessage = text.trim();
      }
    }
    
    if (lastUserMessage && lastAssistantMessage) {
      break;
    }
  }
  
  // Method 2: Try role attribute directly
  if (!lastAssistantMessage || !lastUserMessage) {
    const roleElements = Array.from(document.querySelectorAll('[role="user"], [role="assistant"]'));
    
    for (let i = roleElements.length - 1; i >= 0; i--) {
      const msg = roleElements[i];
      const role = msg.getAttribute('role');
      const text = msg.innerText || msg.textContent || '';
      
      if (role === 'assistant' && !lastAssistantMessage && text.trim() && text.length > 10) {
        lastAssistantMessage = text.trim();
      }
      
      if (role === 'user' && !lastUserMessage && text.trim() && text.length > 5) {
        lastUserMessage = text.trim();
      }
      
      if (lastUserMessage && lastAssistantMessage) {
        break;
      }
    }
  }
  
  // Method 3: Try finding by class patterns (fallback)
  if (!lastAssistantMessage) {
    // Look for assistant message patterns (usually has markdown or formatted content)
    const possibleAssistant = Array.from(document.querySelectorAll('div[class*="assistant"], div[class*="response"], div[class*="message"]'));
    
    for (let i = possibleAssistant.length - 1; i >= 0; i--) {
      const msg = possibleAssistant[i];
      const text = msg.innerText || msg.textContent || '';
      
      // Assistant messages are usually longer and may have formatting
      if (text.trim() && text.length > 50 && !msg.querySelector('textarea, input')) {
        // Make sure it's not the input box
        const isInput = msg.closest('form') || msg.querySelector('textarea');
        if (!isInput) {
          lastAssistantMessage = text.trim();
          break;
        }
      }
    }
  }
  
  return {
    userMessage: lastUserMessage,
    assistantMessage: lastAssistantMessage
  };
}

/**
 * Follow-up prompt using backend API
 * NEW BEHAVIOR: Attempts call with token if available, backend will return 401/403 if needed
 */
async function followUpPromptWithAPI(currentInput, previousUserMessage, previousAssistantMessage) {
  console.log('CALLING BACKEND: followUpPromptWithAPI entered');
  
  // Use proToken (from dashboard connection) for Follow-up
  const proToken = await getProToken();
  
  if (!proToken) {
    throw new Error('Pro token required for Follow-up');
  }
  
  console.log('CALLING BACKEND: Pro token present:', !!proToken);
  if (proToken) {
    console.log('CALLING BACKEND: Pro token length:', proToken.length);
  }
  
  // Build context from previous messages
  let previousPrompt = '';
  if (previousUserMessage && previousAssistantMessage) {
    previousPrompt = `Previous user message: "${previousUserMessage}"\n\nPrevious assistant response: "${previousAssistantMessage}"`;
  } else if (previousAssistantMessage) {
    previousPrompt = `Previous assistant response: "${previousAssistantMessage}"`;
  }
  
  const backendUrl = `${API_BASE_URL}/api/prompts/followup`;
  console.log('CALLING BACKEND: Backend URL:', backendUrl);
  console.log('CALLING BACKEND: Request payload:', { 
    token: proToken ? `[TOKEN:${proToken.length}chars]` : null,
    original_prompt: currentInput.substring(0, 50) + '...',
    previous_prompt: previousPrompt ? previousPrompt.substring(0, 50) + '...' : null
  });
  
  // Build headers - include Authorization header with Pro token
  const headers = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${proToken}`
  };
  
  // Build request body
  const requestBody = {
    original_prompt: currentInput,
    token: proToken
  };
  // Only include previous_prompt if it exists
  if (previousPrompt && previousPrompt.trim()) {
    requestBody.previous_prompt = previousPrompt;
  }
  
  const response = await loggedFetch(backendUrl, {
    method: 'POST',
    headers: headers,
    body: JSON.stringify(requestBody)
  });
  
  if (!response.ok) {
    // Always get backend error message first
    let errorMessage = `API error: ${response.status}`;
    try {
      const errorData = await response.json();
      errorMessage = errorData.error || errorMessage;
    } catch (e) {
      // If response is not JSON, use status text
      errorMessage = response.statusText || errorMessage;
    }
    
    // Handle 401 - invalid or expired token (redirect to website)
    if (response.status === 401) {
      // Throw error that will trigger website redirect
      throw new Error('Authentication required');
    }
    
    // Handle 403 - Pro-only feature (redirect to website)
    if (response.status === 403) {
      // Throw error that will trigger website redirect
      throw new Error('Pro feature required');
    }
    
    // Handle 402 (Payment Required) - no credits remaining
    if (response.status === 402) {
      // Use backend error message, don't use alert
      throw new Error(errorMessage);
    }
    
    // For all other errors, use backend error message
    throw new Error(errorMessage);
  }
  
  const data = await response.json();
  
  // Log credits remaining to console (console only, not shown in UI)
  if (data.creditsRemaining !== undefined) {
    console.log(`EasyPrompt: Credits remaining: ${data.creditsRemaining}`);
  }
  
  let followUp = data.output || '';
  
  // Strip surrounding quotes if present
  if ((followUp.startsWith('"') && followUp.endsWith('"')) ||
      (followUp.startsWith("'") && followUp.endsWith("'"))) {
    followUp = followUp.slice(1, -1);
  }
  
  return followUp;
}

/**
 * Show Pro gate modal for Follow-up feature
 */
function showProGateModal() {
  // Remove existing modal if any (idempotent)
  const existingModal = document.getElementById('easyprompt-pro-gate-modal');
  const existingBackdrop = document.getElementById('easyprompt-pro-gate-backdrop');
  if (existingModal) existingModal.remove();
  if (existingBackdrop) existingBackdrop.remove();

  // Create backdrop
  const backdrop = document.createElement('div');
  backdrop.id = 'easyprompt-pro-gate-backdrop';
  backdrop.className = 'easyprompt-pro-gate-backdrop';
  backdrop.style.cssText = `
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    background: rgba(0, 0, 0, 0.5);
    z-index: 100000;
  `;

  // Create modal
  const modal = document.createElement('div');
  modal.id = 'easyprompt-pro-gate-modal';
  modal.className = 'easyprompt-pro-gate-modal';
  modal.style.cssText = `
    position: fixed;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    background: white;
    border-radius: 12px;
    box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);
    z-index: 100001;
    max-width: 420px;
    width: 90%;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  `;

  modal.innerHTML = `
    <div style="padding: 24px;">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px;">
        <h2 style="margin: 0; font-size: 20px; font-weight: 600; color: #1f2937;">💬 Follow-up is a Pro feature</h2>
        <button type="button" id="easyprompt-pro-gate-close" style="background: none; border: none; font-size: 24px; cursor: pointer; color: #6b7280; padding: 0; width: 32px; height: 32px; display: flex; align-items: center; justify-content: center;">×</button>
      </div>
      <p style="margin: 0 0 24px 0; font-size: 14px; color: #6b7280; line-height: 1.5;">
        Pro token required for Follow-up. Login if you already have Pro, or upgrade to unlock follow-ups.
      </p>
      <div style="display: flex; gap: 12px;">
        <button 
          type="button" 
          id="easyprompt-pro-gate-login"
          style="flex: 1; padding: 10px 16px; background: #3b82f6; color: white; border: none; border-radius: 6px; font-size: 14px; font-weight: 500; cursor: pointer; transition: background 0.2s;"
          onmouseover="this.style.background='#2563eb'"
          onmouseout="this.style.background='#3b82f6'"
        >
          Login
        </button>
        <button 
          type="button" 
          id="easyprompt-pro-gate-upgrade"
          style="flex: 1; padding: 10px 16px; background: #10b981; color: white; border: none; border-radius: 6px; font-size: 14px; font-weight: 500; cursor: pointer; transition: background 0.2s;"
          onmouseover="this.style.background='#059669'"
          onmouseout="this.style.background='#10b981'"
        >
          Upgrade
        </button>
        <button 
          type="button" 
          id="easyprompt-pro-gate-cancel"
          style="flex: 1; padding: 10px 16px; background: white; color: #6b7280; border: 1px solid #d1d5db; border-radius: 6px; font-size: 14px; font-weight: 500; cursor: pointer; transition: background 0.2s;"
          onmouseover="this.style.background='#f9fafb'"
          onmouseout="this.style.background='white'"
        >
          Cancel
        </button>
      </div>
    </div>
  `;

  document.body.appendChild(backdrop);
  document.body.appendChild(modal);

  // Helper to remove modal
  const removeModal = () => {
    if (modal && modal.isConnected) modal.remove();
    if (backdrop && backdrop.isConnected) backdrop.remove();
  };

  // Close button
  const closeBtn = document.getElementById('easyprompt-pro-gate-close');
  if (closeBtn) {
    closeBtn.addEventListener('click', removeModal);
  }

  // Backdrop click
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) {
      removeModal();
    }
  });

  // STEP 3: Login button - opens dashboard login page
  const loginBtn = document.getElementById('easyprompt-pro-gate-login');
  if (loginBtn) {
    loginBtn.addEventListener('click', () => {
      window.open('https://easyprompt-backend-production.up.railway.app/', '_blank');
      removeModal();
    });
  }

  // STEP 3: Upgrade button - opens pricing/upgrade page
  const upgradeBtn = document.getElementById('easyprompt-pro-gate-upgrade');
  if (upgradeBtn) {
    upgradeBtn.addEventListener('click', () => {
      window.open('https://easyprompt-backend-production.up.railway.app/upgrade', '_blank');
      removeModal();
    });
  }

  // Cancel button
  const cancelBtn = document.getElementById('easyprompt-pro-gate-cancel');
  if (cancelBtn) {
    cancelBtn.addEventListener('click', removeModal);
  }
}

/**
 * Show login modal
 */
function showLoginModal() {
  // Remove existing modal if any
  const existingModal = document.getElementById('easyprompt-login-modal');
  const existingBackdrop = document.getElementById('easyprompt-login-backdrop');
  if (existingModal) existingModal.remove();
  if (existingBackdrop) existingBackdrop.remove();

  // Create backdrop
  const backdrop = document.createElement('div');
  backdrop.id = 'easyprompt-login-backdrop';
  backdrop.className = 'easyprompt-login-backdrop';
  backdrop.style.cssText = `
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    background: rgba(0, 0, 0, 0.5);
    z-index: 100000;
  `;

  // Create modal
  const modal = document.createElement('div');
  modal.id = 'easyprompt-login-modal';
  modal.className = 'easyprompt-login-modal';
  modal.style.cssText = `
    position: fixed;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    background: white;
    border-radius: 12px;
    box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);
    z-index: 100001;
    max-width: 400px;
    width: 90%;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  `;

  modal.innerHTML = `
    <div style="padding: 24px;">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px;">
        <h2 style="margin: 0; font-size: 20px; font-weight: 600; color: #1f2937;">🔐 Login to EasyPrompt</h2>
        <button type="button" id="easyprompt-login-close" style="background: none; border: none; font-size: 24px; cursor: pointer; color: #6b7280; padding: 0; width: 32px; height: 32px; display: flex; align-items: center; justify-content: center;">×</button>
      </div>
      <div id="easyprompt-login-error" style="display: none; padding: 12px; background: #fee2e2; color: #dc2626; border-radius: 6px; margin-bottom: 16px; font-size: 14px;"></div>
      <form id="easyprompt-login-form">
        <div style="margin-bottom: 16px;">
          <label style="display: block; margin-bottom: 6px; font-size: 14px; font-weight: 500; color: #374151;">Email</label>
          <input 
            type="email" 
            id="easyprompt-login-email" 
            required
            style="width: 100%; padding: 10px 12px; border: 1px solid #d1d5db; border-radius: 6px; font-size: 14px; box-sizing: border-box;"
            placeholder="your@email.com"
          />
        </div>
        <div style="margin-bottom: 20px;">
          <label style="display: block; margin-bottom: 6px; font-size: 14px; font-weight: 500; color: #374151;">Password</label>
          <input 
            type="password" 
            id="easyprompt-login-password" 
            required
            style="width: 100%; padding: 10px 12px; border: 1px solid #d1d5db; border-radius: 6px; font-size: 14px; box-sizing: border-box;"
            placeholder="••••••••"
          />
        </div>
        <div style="display: flex; gap: 12px;">
          <button 
            type="submit" 
            id="easyprompt-login-submit"
            style="flex: 1; padding: 10px 16px; background: #3b82f6; color: white; border: none; border-radius: 6px; font-size: 14px; font-weight: 500; cursor: pointer;"
          >
            Login
          </button>
          <button 
            type="button" 
            id="easyprompt-signup-toggle"
            style="flex: 1; padding: 10px 16px; background: white; color: #3b82f6; border: 1px solid #3b82f6; border-radius: 6px; font-size: 14px; font-weight: 500; cursor: pointer;"
          >
            Sign Up
          </button>
        </div>
      </form>
    </div>
  `;

  document.body.appendChild(backdrop);
  document.body.appendChild(modal);

  // Helper to remove modal
  const removeModal = () => {
    if (modal && modal.isConnected) modal.remove();
    if (backdrop && backdrop.isConnected) backdrop.remove();
  };

  // Close button
  const closeBtn = document.getElementById('easyprompt-login-close');
  if (closeBtn) {
    closeBtn.addEventListener('click', removeModal);
  }

  // Backdrop click
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) {
      removeModal();
    }
  });

  // Form submit
  const form = document.getElementById('easyprompt-login-form');
  const errorDiv = document.getElementById('easyprompt-login-error');
  const submitBtn = document.getElementById('easyprompt-login-submit');
  const emailInput = document.getElementById('easyprompt-login-email');
  const passwordInput = document.getElementById('easyprompt-login-password');

  let isSignUp = false;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorDiv.style.display = 'none';
    submitBtn.disabled = true;
    submitBtn.textContent = isSignUp ? 'Signing up...' : 'Logging in...';

    const email = emailInput.value.trim();
    const password = passwordInput.value;

    try {
      // Login/signup is handled on the website, not in the extension
      // Redirect to website for authentication
      window.open('https://easyprompt-backend-production.up.railway.app/auth', '_blank');
      removeModal();
      closeDropdown();
      showInlineMessage('Please login on the website to use authenticated features');
        
      // Refresh dropdown to show logout option
      setTimeout(async () => {
        const existingDropdown = document.getElementById('easyprompt-dropdown');
        if (existingDropdown) {
          existingDropdown.remove();
        }
      }, 100);
    } catch (error) {
      console.error('EasyPrompt: Login error', error);
      errorDiv.textContent = error.message || 'An error occurred';
      errorDiv.style.display = 'block';
      submitBtn.disabled = false;
      submitBtn.textContent = isSignUp ? 'Sign Up' : 'Login';
    }
  });

  // Toggle sign up
  const signUpToggle = document.getElementById('easyprompt-signup-toggle');
  if (signUpToggle) {
    signUpToggle.addEventListener('click', () => {
      isSignUp = !isSignUp;
      submitBtn.textContent = isSignUp ? 'Sign Up' : 'Login';
      signUpToggle.textContent = isSignUp ? 'Login' : 'Sign Up';
      errorDiv.style.display = 'none';
    });
  }
}

/**
 * Handle logout
 */
async function handleLogout() {
  try {
    // Logout is handled on the website, not in the extension
    // Clear local state and redirect to website
    closeDropdown();
    showInlineMessage('Please logout on the website');
      
    // Refresh dropdown to show login option
    setTimeout(async () => {
      const existingDropdown = document.getElementById('easyprompt-dropdown');
      if (existingDropdown) {
        existingDropdown.remove();
      }
    }, 100);
  } catch (error) {
    console.error('EasyPrompt: Logout error', error);
    showErrorMessage('Failed to logout');
  }
}

/**
 * Show inline message for Pro features
 */
function showInlineMessage(message) {
  // Remove existing message if any
  const existing = document.querySelector('.easyprompt-inline-message');
  if (existing) {
    existing.remove();
  }
  
  const messageDiv = document.createElement('div');
  messageDiv.className = 'easyprompt-inline-message';
  messageDiv.textContent = message;
  messageDiv.style.cssText = `
    position: fixed;
    top: 80px;
    left: 50%;
    transform: translateX(-50%);
    background: #fef3c7;
    color: #92400e;
    padding: 12px 20px;
    border-radius: 8px;
    box-shadow: 0 2px 8px rgba(0,0,0,0.1);
    z-index: 100000;
    font-size: 13px;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    max-width: 400px;
    text-align: center;
  `;
  
  document.body.appendChild(messageDiv);
  
  setTimeout(() => {
    messageDiv.remove();
  }, 3000);
}

// Removed: checkFollowUpPermission() - no longer needed
// Token check is sufficient, backend will validate Pro status

/**
 * Follow-up prompt handler
 * PART 3: Check for extension token, show popup if missing, proceed if present
 */
async function onFollowUpPrompt(input) {
  console.log('EASYPROMPT CLICKED: onFollowUpPrompt entered');
  
  // Check for proToken - if missing, show popup and STOP
  const hasToken = await hasProToken();
  if (!hasToken) {
    console.log('EasyPrompt: Pro token required for Follow-up, showing Pro gate modal');
    showProGateModal();
    return; // STOP - no loading, no prompt modification
  }
  
  // Only proceed if proToken exists
  console.log('EasyPrompt: Pro token found, proceeding with follow-up');
  
  // Get current input text - use same improved extraction logic
  let raw = '';
  
  // Method 1: For textarea, use value property
  if (input.tagName === 'TEXTAREA') {
    raw = input.value || input.textContent || input.innerText || '';
  }
  // Method 2: For contenteditable divs
  else if (input.contentEditable === 'true' || input.getAttribute('contenteditable') === 'true') {
    raw = input.innerText || input.textContent || '';
    if (!raw || raw.trim().length === 0) {
      const walker = document.createTreeWalker(
        input,
        NodeFilter.SHOW_TEXT,
        null
      );
      const textNodes = [];
      let node;
      while (node = walker.nextNode()) {
        const text = node.textContent.trim();
        if (text) textNodes.push(text);
      }
      raw = textNodes.join(' ');
    }
  }
  // Method 3: Standard properties
  else {
    raw = input.value || input.innerText || input.textContent || '';
  }
  
  raw = raw.trim();
  
  console.log('EasyPrompt: Extracted text length for followup:', raw.length);
  
  if (!raw) {
    showErrorMessage('Please enter some text for the follow-up');
    return;
  }
  
  // Extract previous messages
  const { userMessage, assistantMessage } = extractPreviousMessages();
  
  if (!assistantMessage) {
    showErrorMessage('No previous conversation found. Follow-up requires at least one assistant response.');
    return;
  }
  
  // NOW show loading state (only after permission confirmed)
  showLoadingState(input, '💬 Creating context-aware follow-up...');
  
  try {
    console.log('CALLING BACKEND: About to call followUpPromptWithAPI');
    const followUp = await followUpPromptWithAPI(raw, userMessage, assistantMessage);
    setInputText(input, followUp);
    hideLoadingState(input);
  } catch (error) {
    console.error('EasyPrompt: Error creating follow-up', error);
    hideLoadingState(input);
    
    // NEW BEHAVIOR: Check for auth/Pro errors and show Pro gate modal
    const errorMessage = error.message || '';
    const isAuthError = errorMessage.includes('Authentication required') || 
                       errorMessage.includes('log in') ||
                       errorMessage.includes('401') ||
                       errorMessage.includes('403') ||
                       errorMessage.includes('PRO_REQUIRED') ||
                       errorMessage.includes('NOT_PRO') ||
                       errorMessage.includes('Pro feature');
    
    if (isAuthError) {
      // Show Pro gate modal instead of auto-redirecting
      console.log('EasyPrompt: Follow-up requires Pro, showing Pro gate modal');
      showProGateModal();
      return;
    }
    
    // For other errors, show error message
    showErrorMessage(errorMessage || 'Failed to create follow-up. Please try again.');
  }
}

/**
 * Find the main ChatGPT message composer
 * Returns the main chat input field using multiple strategies
 */
function findChatGPTInput() {
  console.log('EasyPrompt: Searching for ChatGPT input...');
  
  // Helper function to check if element has text
  const hasText = (el) => {
    if (el.tagName === 'TEXTAREA') {
      return (el.value || '').trim().length > 0;
    } else {
      return (el.innerText || el.textContent || '').trim().length > 0;
    }
  };
  
  // Strategy 1: Look for contenteditable divs FIRST (ChatGPT often uses these for actual input)
  const contentEditables = Array.from(document.querySelectorAll('div[contenteditable="true"]'));
  console.log('EasyPrompt: Found', contentEditables.length, 'contenteditable divs');
  
  if (contentEditables.length > 0) {
    // Filter out search bars (top 30% of screen) and find ones with text
    const mainInputs = contentEditables.filter(input => {
      const rect = input.getBoundingClientRect();
      const viewportHeight = window.innerHeight;
      const isInBottomHalf = rect.top > viewportHeight * 0.3;
      const isVisible = rect.height > 20 && rect.width > 50;
      return isInBottomHalf && isVisible;
    });
    
    if (mainInputs.length > 0) {
      // Prioritize ones with text
      const withText = mainInputs.filter(hasText);
      if (withText.length > 0) {
        const selected = withText[withText.length - 1];
        console.log('EasyPrompt: Selected contenteditable input with text');
        return selected;
      }
      // If none have text, return the last one (user might type into it)
      const selected = mainInputs[mainInputs.length - 1];
      console.log('EasyPrompt: Selected contenteditable input (no text yet)');
      return selected;
    }
    
    // Fallback to last contenteditable
    const last = contentEditables[contentEditables.length - 1];
    if (last) {
      console.log('EasyPrompt: Using last contenteditable as fallback');
      return last;
    }
  }
  
  // Strategy 2: Look for textarea elements (newer ChatGPT UI)
  const textareas = Array.from(document.querySelectorAll('textarea'));
  console.log('EasyPrompt: Found', textareas.length, 'textarea elements');
  
  if (textareas.length > 0) {
    // Filter to find the main input (usually in bottom portion of screen)
    const mainTextareas = textareas.filter(ta => {
      const rect = ta.getBoundingClientRect();
      const viewportHeight = window.innerHeight;
      const viewportWidth = window.innerWidth;
      // Main input is usually in the bottom 50% of viewport, visible, and reasonably sized
      const isInBottomHalf = rect.top > viewportHeight * 0.3;
      const isVisible = rect.height > 5 && rect.width > 50;
      const isInViewport = rect.bottom <= viewportHeight + 100 && rect.right <= viewportWidth + 100;
      const isLargeEnough = rect.width > 100 || (rect.width > 50 && rect.height > 20);
      
      return isInBottomHalf && isVisible && isInViewport && isLargeEnough;
    });
    
    if (mainTextareas.length > 0) {
      // Prioritize textareas with text
      const withText = mainTextareas.filter(hasText);
      if (withText.length > 0) {
        const selected = withText[0];
        console.log('EasyPrompt: Selected textarea input with text');
        return selected;
      }
      
      // Sort by position (bottom-most first) and size
      const sorted = mainTextareas.sort((a, b) => {
        const aRect = a.getBoundingClientRect();
        const bRect = b.getBoundingClientRect();
        const viewportHeight = window.innerHeight;
        // Prefer inputs closer to bottom
        const aDist = Math.abs(aRect.bottom - viewportHeight);
        const bDist = Math.abs(bRect.bottom - viewportHeight);
        if (Math.abs(aDist - bDist) > 50) {
          return aDist - bDist; // Closer to bottom is better
        }
        // Then by size (larger is better)
        return (bRect.width * bRect.height) - (aRect.width * aRect.height);
      });
      
      const selected = sorted[0];
      console.log('EasyPrompt: Selected textarea input at', selected.getBoundingClientRect());
      
      // CRITICAL: If textarea is empty, check for nearby contenteditable with text
      if (!hasText(selected)) {
        console.log('EasyPrompt: Textarea is empty, checking for nearby contenteditable...');
        const nearbyContentEditable = Array.from(document.querySelectorAll('div[contenteditable="true"]'))
          .find(ce => {
            const ceRect = ce.getBoundingClientRect();
            const taRect = selected.getBoundingClientRect();
            // Check if they're in the same container (siblings or close)
            const sameParent = ce.parentElement === selected.parentElement || 
                             ce.closest('form') === selected.closest('form');
            const closeVertically = Math.abs(ceRect.top - taRect.top) < 50;
            return sameParent && closeVertically && hasText(ce);
          });
        
        if (nearbyContentEditable) {
          console.log('EasyPrompt: Found nearby contenteditable with text, using that instead');
          return nearbyContentEditable;
        }
      }
      
      return selected;
    }
    
    // Fallback: use the last/largest textarea that's visible
    const visibleTextareas = textareas.filter(ta => {
      const rect = ta.getBoundingClientRect();
      return rect.width > 50 && rect.height > 5;
    });
    
    if (visibleTextareas.length > 0) {
      // Prioritize ones with text
      const withText = visibleTextareas.filter(hasText);
      if (withText.length > 0) {
        console.log('EasyPrompt: Using visible textarea with text as fallback');
        return withText[0];
      }
      
      const largest = visibleTextareas.sort((a, b) => {
        const aRect = a.getBoundingClientRect();
        const bRect = b.getBoundingClientRect();
        return (bRect.width * bRect.height) - (aRect.width * aRect.height);
      })[0];
      console.log('EasyPrompt: Using largest visible textarea as fallback');
      return largest;
    }
    
    // Last resort: any textarea
    console.log('EasyPrompt: Using any textarea as last resort');
    return textareas[textareas.length - 1];
  }
  
  // Strategy 3: Look for role="textbox"
  const textbox = document.querySelector('[role="textbox"]');
  if (textbox) {
    const rect = textbox.getBoundingClientRect();
    if (rect.width > 50 && rect.height > 5) {
      console.log('EasyPrompt: Found input by role="textbox"');
      return textbox;
    }
  }
  
  // Strategy 4: Look for input with specific ChatGPT data attributes
  const chatInput = document.querySelector('[data-id="root"][contenteditable="true"], [data-testid*="input"], [placeholder*="Ask"], [placeholder*="Message"]');
  if (chatInput) {
    const rect = chatInput.getBoundingClientRect();
    if (rect.width > 50 && rect.height > 5) {
      console.log('EasyPrompt: Found input by data attributes');
      return chatInput;
    }
  }
  
  console.warn('EasyPrompt: No input found with any strategy');
  return null;
}

/**
 * Find the input container that holds the input and toolbar buttons
 * This is the container we need to insert our button into
 */
function findInputContainer(input) {
  if (!input) return null;
  
  console.log('EasyPrompt: Finding container for input', input.tagName);
  
  // Look for the parent container that typically holds the input and buttons
  // ChatGPT usually has a flex container with the input and action buttons
  let container = input.parentElement;
  
  // Walk up the DOM to find the toolbar/container (limit to 10 levels to avoid infinite loops)
  let levels = 0;
  while (container && container !== document.body && levels < 10) {
    levels++;
    const style = window.getComputedStyle(container);
    const hasFlex = style.display === 'flex' || style.display === 'inline-flex';
    const hasRelative = style.position === 'relative' || style.position === 'absolute';
    
    // Look for containers that likely hold the input toolbar
    if (hasFlex || container.querySelector('button') || container.querySelector('[role="button"]')) {
      // Check if this container has the input and other buttons
      const hasInput = container.contains(input);
      const hasButtons = container.querySelectorAll('button, [role="button"]').length > 0;
      
      if (hasInput && (hasButtons || hasFlex)) {
        console.log('EasyPrompt: Found container at level', levels, container.tagName, container.className);
        return container;
      }
    }
    
    container = container.parentElement;
  }
  
  // Fallback: find form or closest flex container
  container = input.closest('form');
  if (!container) {
    // Try to find any parent div that might be the container
    container = input.closest('div[class*="flex"]') || 
                input.closest('div[class*="container"]') ||
                input.closest('div[class*="input"]') ||
                input.parentElement;
  }
  
  console.log('EasyPrompt: Using fallback container', container ? container.tagName : 'null');
  return container;
}

/**
 * Create the Improve Prompt button (styled as inline element, not floating)
 */
function createButton() {
  const button = document.createElement('button');
  button.id = 'easyprompt-button';
  button.className = 'easyprompt-button';
  button.type = 'button';
  button.setAttribute('aria-label', 'Improve Prompt');
  button.setAttribute('data-easyprompt-button', 'true'); // Unique identifier
  button.innerHTML = `
    <span class="easyprompt-button-text">✨ Improve Prompt</span>
    <span class="easyprompt-caret">▼</span>
  `;
  
  button.addEventListener('click', (e) => {
    console.log('EASYPROMPT CLICKED: Main button clicked');
    e.stopPropagation();
    e.preventDefault();
    toggleDropdown(button);
  });
  
  return button;
}

/**
 * Create the dropdown menu
 */
async function createDropdown() {
  const dropdown = document.createElement('div');
  dropdown.id = 'easyprompt-dropdown';
  dropdown.className = 'easyprompt-dropdown';
  dropdown.style.display = 'none';
  
  // Pro status is determined by background.js via CHECK_AUTH_STATUS
  // No local Pro status check needed
  const hasPro = false; // Pro status determined by backend, not locally
  
  // Build dropdown HTML
  let dropdownHTML = `
    <div class="easyprompt-dropdown-item" data-action="improve">
      <span class="easyprompt-icon">✨</span>
      <span>Improve Prompt</span>
    </div>
    <div class="easyprompt-dropdown-item" data-action="refine">
      <span class="easyprompt-icon">🚀</span>
      <span>Refine</span>
    </div>
    <div class="easyprompt-dropdown-item" data-action="followup">
      <span class="easyprompt-icon">💬</span>
      <span>Follow-up</span>
      <span class="easyprompt-pro-badge">Pro</span>
    </div>
  `;
  
  // Only show Prompt History if Pro
  if (hasPro) {
    dropdownHTML += `
      <div class="easyprompt-dropdown-item" data-action="history">
        <span class="easyprompt-icon">↻</span>
        <span>Prompt History</span>
        <span class="easyprompt-pro-badge">Pro</span>
      </div>
    `;
  }
  
  // REMOVED: Login/Logout options from dropdown
  // Users should authenticate on the website, not in ChatGPT extension
  
  // Always show Upgrade button
    dropdownHTML += `
      <div class="easyprompt-dropdown-divider"></div>
      <div class="easyprompt-dropdown-item" data-action="upgrade">
        <span class="easyprompt-icon">⭐</span>
      <span>Upgrade</span>
      </div>
    `;
  
  dropdown.innerHTML = dropdownHTML;
  
  // Add click handlers with proper error handling
  dropdown.querySelectorAll('.easyprompt-dropdown-item').forEach(item => {
    item.addEventListener('click', (e) => {
      console.log('EASYPROMPT CLICKED: Dropdown item clicked:', item.dataset.action);
      e.stopPropagation();
      e.preventDefault();
      const action = item.dataset.action;
      console.log('EasyPrompt: Dropdown item clicked:', action);
      if (typeof handleDropdownAction === 'function') {
        console.log('EasyPrompt: Calling handleDropdownAction with action:', action);
      handleDropdownAction(action);
      } else {
        console.error('EasyPrompt: handleDropdownAction is not a function!', typeof handleDropdownAction);
      }
      closeDropdown();
    });
    console.log('EasyPrompt: Click handler attached to:', item.dataset.action);
  });
  
  return dropdown;
}

/**
 * Toggle dropdown visibility
 */
async function toggleDropdown(button) {
  // Recreate dropdown to refresh auth status
  const existingDropdown = document.getElementById('easyprompt-dropdown');
  if (existingDropdown) {
    existingDropdown.remove();
  }
  
  const dropdown = await createDropdown();
  document.body.appendChild(dropdown);
  
  dropdownOpen = !dropdownOpen;
  
  if (dropdownOpen) {
    dropdown.style.display = 'block';
    button.classList.add('easyprompt-button-active');
    
    // Position dropdown below button (using fixed positioning)
    const buttonRect = button.getBoundingClientRect();
    dropdown.style.left = `${buttonRect.left}px`;
    dropdown.style.top = `${buttonRect.bottom + 4}px`;
    
    // Ensure dropdown doesn't go off-screen
    setTimeout(() => {
      const dropdownRect = dropdown.getBoundingClientRect();
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;
      
      // Adjust if dropdown goes off right edge
      if (dropdownRect.right > viewportWidth) {
        dropdown.style.left = `${viewportWidth - dropdownRect.width - 12}px`;
      }
      
      // Adjust if dropdown goes off bottom edge
      if (dropdownRect.bottom > viewportHeight) {
        dropdown.style.top = `${buttonRect.top - dropdownRect.height - 4}px`;
      }
    }, 0);
    
    // Close on outside click
    setTimeout(() => {
      document.addEventListener('click', closeDropdownOnOutsideClick, true);
    }, 0);
  } else {
    closeDropdown();
  }
}

/**
 * Close dropdown
 */
function closeDropdown() {
  const dropdown = document.getElementById('easyprompt-dropdown');
  const button = document.getElementById('easyprompt-button');
  
  if (dropdown) {
    dropdown.style.display = 'none';
  }
  
  if (button) {
    button.classList.remove('easyprompt-button-active');
  }
  
  dropdownOpen = false;
  document.removeEventListener('click', closeDropdownOnOutsideClick, true);
}

/**
 * Close dropdown when clicking outside
 */
function closeDropdownOnOutsideClick(e) {
  const button = document.getElementById('easyprompt-button');
  const dropdown = document.getElementById('easyprompt-dropdown');
  
  if (!button || !dropdown) {
    closeDropdown();
    return;
  }
  
  if (!button.contains(e.target) && !dropdown.contains(e.target)) {
    closeDropdown();
  }
}

/**
 * Handle dropdown actions
 */
async function handleDropdownAction(action) {
  console.log('EASYPROMPT CLICKED: handleDropdownAction entered with action:', action);
  const input = findChatGPTInput();
  if (!input) {
    console.warn('EasyPrompt: Could not find input');
    return;
  }
  console.log('EasyPrompt: Input found, proceeding with action:', action);

  switch (action) {
    case 'improve':
      console.log('EASYPROMPT CLICKED: Calling onImprovePrompt');
      onImprovePrompt(input);
      break;
    case 'refine':
      console.log('EASYPROMPT CLICKED: Calling onRefinePrompt');
      onRefinePrompt(input);
      break;
    case 'followup':
      console.log('EASYPROMPT CLICKED: Calling onFollowUpPrompt');
      onFollowUpPrompt(input);
      break;
    case 'history':
      // Only reachable if authed (item is hidden otherwise)
      console.log('Prompt History - placeholder');
      break;
    case 'login':
      // REMOVED: Login modal - redirect to website instead
      window.open('https://easyprompt.ai/upgrade?source=chatgpt_extension', '_blank');
      break;
    case 'logout':
      // REMOVED: Logout from extension - handled on website
      await handleLogout();
      break;
    case 'upgrade':
      // Open upgrade page in new tab
      window.open('https://YOUR_FANBASIS_LINK_HERE', '_blank');
      break;
  }
}

/**
 * Analyze if a prompt is incomplete or needs improvement
 */
function analyzePrompt(text) {
  const trimmed = text.trim();
  const wordCount = trimmed.split(/\s+/).length;
  const hasQuestionMark = trimmed.includes('?');
  const hasActionVerb = /\b(create|make|write|build|design|develop|analyze|explain|help|show|give|provide|find|get|do)\b/i.test(trimmed);
  const hasDetails = trimmed.length > 50;
  const hasStructure = /(plan|list|steps|guide|tutorial|example|include|should|must|need)/i.test(trimmed);
  
  return {
    isIncomplete: wordCount < 5 || (!hasQuestionMark && !hasActionVerb && wordCount < 10),
    needsClarity: !hasDetails && wordCount < 15,
    needsStructure: !hasStructure && wordCount < 20,
    wordCount,
    topic: extractTopic(trimmed)
  };
}

/**
 * Extract the main topic from a prompt
 */
function extractTopic(text) {
  // Remove common stop words and extract key phrases
  const words = text.toLowerCase().split(/\s+/).filter(w => 
    w.length > 3 && !['the', 'and', 'for', 'with', 'from', 'that', 'this'].includes(w)
  );
  return words.slice(0, 3).join(' ') || text.toLowerCase().split(/\s+/).slice(0, 2).join(' ');
}

/**
 * Intelligently improve a prompt based on analysis
 */
function improvePromptIntelligently(raw) {
  const analysis = analyzePrompt(raw);
  const topic = analysis.topic;
  
  // If it's very incomplete (1-3 words), create a comprehensive prompt
  if (analysis.isIncomplete && analysis.wordCount <= 3) {
    // Detect the type of request
    const lowerRaw = raw.toLowerCase();
    
    if (/training|workout|exercise|fitness|marathon|running|gym/i.test(raw)) {
      return `Create a structured ${raw} plan for a beginner, including:
- Weekly schedule and progression
- Key milestones and goals
- Recovery and rest days
- Nutrition and hydration guidelines
- Injury prevention strategies
- Equipment and resources needed
- Timeline and expected results`;
    }
    
    if (/business|startup|company|marketing|sales|strategy/i.test(raw)) {
      return `Develop a comprehensive ${raw} strategy that includes:
- Clear objectives and target metrics
- Target audience and market analysis
- Implementation steps and timeline
- Required resources and budget
- Success criteria and KPIs
- Risk mitigation strategies`;
    }
    
    if (/plan|guide|tutorial|how to|learn/i.test(raw)) {
      return `Create a detailed ${raw} guide that covers:
- Step-by-step instructions
- Prerequisites and requirements
- Common challenges and solutions
- Best practices and tips
- Examples and use cases
- Next steps and resources`;
    }
    
    if (/recipe|food|cooking|meal|diet/i.test(raw)) {
      return `Provide a complete ${raw} recipe that includes:
- Detailed ingredient list with measurements
- Step-by-step cooking instructions
- Preparation and cooking time
- Serving size and nutritional information
- Variations and substitutions
- Tips for best results`;
    }
    
    // Generic improvement for any topic
    return `Create a comprehensive ${raw} plan that includes:
- Clear objectives and goals
- Step-by-step approach
- Key considerations and requirements
- Timeline and milestones
- Resources and tools needed
- Success metrics and evaluation criteria`;
  }
  
  // If it's a short phrase or incomplete sentence, expand it
  if (analysis.needsClarity) {
    return `Create a detailed ${raw} that includes:
- Clear objectives and specific goals
- Step-by-step implementation approach
- Key requirements and constraints
- Expected outcomes and success metrics
- Resources and tools needed
- Timeline and milestones`;
  }
  
  // If it needs more structure, add structure
  if (analysis.needsStructure) {
    return `${raw}

Please provide:
- A clear, structured approach
- Specific steps and actionable items
- Key considerations and best practices
- Expected outcomes and success criteria`;
  }
  
  // For longer prompts, enhance with structure
  return `${raw}

Please ensure your response includes:
- Clear structure and organization
- Specific, actionable steps
- Relevant examples and use cases
- Key considerations and best practices
- Expected outcomes and success metrics`;
}

/**
 * Show loading state in input
 */
function showLoadingState(input, message = 'Improving prompt...') {
  if (!input || !input.isConnected) return;
  
  const originalText = input.innerText || input.textContent || '';
  input.dataset.originalText = originalText;
  input.textContent = message;
  input.style.opacity = '0.6';
  input.style.pointerEvents = 'none';
}

/**
 * Hide loading state
 */
function hideLoadingState(input) {
  if (!input || !input.isConnected) return;
  
  input.style.opacity = '1';
  input.style.pointerEvents = 'auto';
}

/**
 * Show error or success message
 */
function showErrorMessage(message, type = 'error') {
  // Remove existing messages
  const existing = document.querySelector('.easyprompt-notification');
  if (existing) existing.remove();
  
  // Create a temporary notification
  const notificationDiv = document.createElement('div');
  notificationDiv.className = 'easyprompt-notification';
  notificationDiv.textContent = message;
  const bgColor = type === 'success' ? '#10b981' : '#ef4444';
  notificationDiv.style.cssText = `
    position: fixed;
    top: 20px;
    right: 20px;
    background: ${bgColor};
    color: white;
    padding: 12px 16px;
    border-radius: 8px;
    box-shadow: 0 4px 12px rgba(0,0,0,0.15);
    z-index: 100000;
    font-size: 13px;
    max-width: 300px;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  `;
  
  document.body.appendChild(notificationDiv);
  
    setTimeout(() => {
    notificationDiv.remove();
  }, 5000);
}

/**
 * Improve the current prompt using backend API
 */
async function onImprovePrompt(input) {
  console.log('EASYPROMPT CLICKED: onImprovePrompt entered');
  console.log('EasyPrompt: Improve was clicked');
  console.log('EasyPrompt: Input element:', input.tagName, input.className);
  console.log('EasyPrompt: Input type:', input.tagName === 'TEXTAREA' ? 'textarea' : input.contentEditable ? 'contenteditable' : 'other');
  
  // Get text from the input element - try multiple methods
  let raw = '';
  
  // Method 1: For textarea, use value property
  if (input.tagName === 'TEXTAREA') {
    raw = input.value || input.textContent || input.innerText || '';
    console.log('EasyPrompt: Extracted from textarea.value:', raw.length);
    
    // CRITICAL FIX: If textarea is empty, check for nearby contenteditable div with text
    // ChatGPT often uses a hidden/fallback textarea but the actual input is a contenteditable div
    if (!raw || raw.trim().length === 0) {
      console.log('EasyPrompt: Textarea is empty, searching for nearby contenteditable div...');
      
      // Look for contenteditable divs in the same container
      const parent = input.parentElement;
      if (parent) {
        const contentEditables = Array.from(parent.querySelectorAll('div[contenteditable="true"]'));
        for (const ce of contentEditables) {
          const ceText = (ce.innerText || ce.textContent || '').trim();
          if (ceText.length > 0) {
            console.log('EasyPrompt: Found contenteditable with text:', ceText.substring(0, 50));
            raw = ceText;
            break;
          }
        }
      }
      
      // If still empty, search more broadly in the form/container
      if (!raw || raw.trim().length === 0) {
        const form = input.closest('form');
        if (form) {
          const contentEditables = Array.from(form.querySelectorAll('div[contenteditable="true"]'));
          for (const ce of contentEditables) {
            const ceText = (ce.innerText || ce.textContent || '').trim();
            if (ceText.length > 0) {
              console.log('EasyPrompt: Found contenteditable in form with text:', ceText.substring(0, 50));
              raw = ceText;
              break;
            }
          }
        }
      }
    }
  }
  // Method 2: For contenteditable divs, try multiple approaches
  else if (input.contentEditable === 'true' || input.getAttribute('contenteditable') === 'true') {
    // Try innerText first (handles nested elements better)
    raw = input.innerText || '';
    if (!raw || raw.trim().length === 0) {
      // Fallback to textContent
      raw = input.textContent || '';
    }
    if (!raw || raw.trim().length === 0) {
      // Try getting text from all child text nodes
      const walker = document.createTreeWalker(
        input,
        NodeFilter.SHOW_TEXT,
        null
      );
      const textNodes = [];
      let node;
      while (node = walker.nextNode()) {
        const text = node.textContent.trim();
        if (text) textNodes.push(text);
      }
      raw = textNodes.join(' ');
    }
    console.log('EasyPrompt: Extracted from contenteditable:', raw.length);
  }
  // Method 3: Try standard properties
  else {
    raw = input.value || input.innerText || input.textContent || '';
    console.log('EasyPrompt: Extracted from standard properties:', raw.length);
  }
  
  // Clean up the text
  raw = raw.trim();
  
  // Log detailed extraction info
  console.log('EasyPrompt: Extracted text length:', raw.length);
  console.log('EasyPrompt: Extracted text preview:', raw.substring(0, 50));
  console.log('EasyPrompt: Input innerHTML length:', input.innerHTML ? input.innerHTML.length : 0);
  
  if (!raw) {
    console.log('EasyPrompt: No text to improve');
    console.log('EasyPrompt: Debug - input.value:', input.value);
    console.log('EasyPrompt: Debug - input.innerText:', input.innerText);
    console.log('EasyPrompt: Debug - input.textContent:', input.textContent);
    showErrorMessage('Please enter some text to improve');
    return;
  }

  // CRITICAL: Check authentication FIRST - this determines credit system
  // Uses background.js as single source of truth to avoid "Extension context invalidated" errors
  const isAuthenticated = await isUserAuthenticated();
  
  // ONLY check anonymous credits if user is NOT authenticated
  // Authenticated users (Free or Pro) use backend credits exclusively
  if (!isAuthenticated) {
    // Anonymous user: use anonymous credit system (3 credits per day)
    console.log('[IMPROVE] Anonymous user, checking anon credits');
    const anonCredits = await getAnonCredits();
    console.log(`[IMPROVE] Current anonymous credits: ${anonCredits}`);
    
    if (anonCredits <= 0) {
      console.log('[IMPROVE] Anonymous credits exhausted. Blocking Improve action.');
      showErrorMessage('You\'ve used your 3 free prompts today.\nSign up to get 10 bonus credits or go Pro for unlimited access.');
      return;
    }
    
    // Decrement anonymous credits before proceeding
    try {
      const remainingCredits = await decrementAnonCredits();
      console.log(`[IMPROVE] Anonymous credits decremented. Remaining: ${remainingCredits}`);
    } catch (error) {
      console.error('[IMPROVE] Failed to decrement anonymous credits', error);
      showErrorMessage('You\'ve used your 3 free prompts today.\nSign up to get 10 bonus credits or go Pro for unlimited access.');
      return;
    }
  } else {
    // Authenticated user: skip anonymous credits entirely, backend handles credits
    console.log('[IMPROVE] Authenticated user, skipping anonymous credits');
  }

  // Show loading state
  showLoadingState(input, '✨ Improving prompt with AI...');
  
  try {
    console.log('CALLING BACKEND: About to call improvePromptWithAPI');
    // Call backend API
    const improved = await improvePromptWithAPI(raw);
    
    // Log to verify API response isn't duplicated
    console.log('EasyPrompt: Improved prompt received:', improved);
    console.log('EasyPrompt: Improved prompt length:', improved.length);
    
    // Set the improved text (only once)
    setInputText(input, improved);
    hideLoadingState(input);
    
    // Save to history (fire-and-forget, don't block UI)
    (async () => {
      try {
        await savePromptHistory({ prompt: improved, action: 'improve' });
      } catch (error) {
        // Silently fail - don't block UI
      }
    })();
  } catch (error) {
    console.error('EasyPrompt: Error improving prompt', error);
    
    const errorMessage = error.message || 'Failed to improve prompt. Please try again.';
    const isCreditError = errorMessage.includes('No credits remaining') || errorMessage.includes('credits');
    
    // For 402 (credit errors): Show toast ONLY, do NOT touch DOM nodes
    if (isCreditError) {
      showErrorMessage(errorMessage);
      return; // Exit early, don't manipulate DOM
    }
    
    // For other errors: Safely hide loading state and restore text
    // UI SAFETY: Always check if element exists before manipulating
    try {
      if (input && input.isConnected && typeof hideLoadingState === 'function') {
        hideLoadingState(input);
      }
    } catch (e) {
      console.warn('EasyPrompt: Error hiding loading state', e);
    }
    
    // Restore original text only if input still exists
    try {
      if (input && input.isConnected && typeof setInputText === 'function') {
        const originalText = input.dataset?.originalText || raw;
        if (originalText) {
          setInputText(input, originalText);
        }
      }
    } catch (e) {
      console.warn('EasyPrompt: Error restoring original text', e);
    }
    
    // Show error message
    showErrorMessage(errorMessage);
    
    // If it's an auth error, provide more helpful message
    if (errorMessage.includes('Authentication required') || errorMessage.includes('log in')) {
      console.log('EasyPrompt: Authentication required - user needs to log in');
    }
  }
}

/**
 * Refine mode - Show multiple refinement options for user to choose from (MVP behavior)
 */
async function onRefinePrompt(input) {
  console.log('EASYPROMPT CLICKED: onRefinePrompt entered');
  
  // Extract text using same logic as Improve
  let raw = '';
  
  // Method 1: For textarea, use value property
  if (input.tagName === 'TEXTAREA') {
    raw = input.value || input.textContent || input.innerText || '';
  }
  // Method 2: For contenteditable divs
  else if (input.contentEditable === 'true' || input.getAttribute('contenteditable') === 'true') {
    raw = input.innerText || input.textContent || '';
    if (!raw || raw.trim().length === 0) {
      // Fallback to textContent
      raw = input.textContent || '';
    }
    if (!raw || raw.trim().length === 0) {
      // Try getting text from all child text nodes
      const walker = document.createTreeWalker(
        input,
        NodeFilter.SHOW_TEXT,
        null
      );
      const textNodes = [];
      let node;
      while (node = walker.nextNode()) {
        const text = node.textContent.trim();
        if (text) textNodes.push(text);
      }
      raw = textNodes.join(' ');
    }
    console.log('EasyPrompt: Extracted from contenteditable:', raw.length);
  }
  // Method 3: Try standard properties
  else {
    raw = input.value || input.innerText || input.textContent || '';
    console.log('EasyPrompt: Extracted from standard properties:', raw.length);
  }
  
  // Clean up the text
  raw = raw.trim();
  
  // Log detailed extraction info
  console.log('EasyPrompt: Extracted text length:', raw.length);
  console.log('EasyPrompt: Extracted text preview:', raw.substring(0, 50));
  
  if (!raw) {
    console.log('EasyPrompt: No text to refine');
    showErrorMessage('Please enter some text to refine');
    return;
  }

  // CRITICAL: Check authentication FIRST - this determines credit system
  // Uses background.js as single source of truth to avoid "Extension context invalidated" errors
  const isAuthenticated = await isUserAuthenticated();
  
  // ONLY check anonymous credits if user is NOT authenticated
  // Authenticated users (Free or Pro) use backend credits exclusively
  if (!isAuthenticated) {
    // Anonymous user: use anonymous credit system (3 credits per day)
    console.log('[REFINE] Anonymous user, checking anon credits');
    const anonCredits = await getAnonCredits();
    console.log(`[REFINE] Current anonymous credits: ${anonCredits}`);
    
    if (anonCredits <= 0) {
      console.log('[REFINE] Anonymous credits exhausted. Blocking Refine action.');
      showErrorMessage('You\'ve used your 3 free prompts today.\nSign up to get 10 bonus credits or go Pro for unlimited access.');
      return;
    }
    
    // Decrement anonymous credits before proceeding
    try {
      const remainingCredits = await decrementAnonCredits();
      console.log(`[REFINE] Anonymous credits decremented. Remaining: ${remainingCredits}`);
    } catch (error) {
      console.error('[REFINE] Failed to decrement anonymous credits', error);
      showErrorMessage('You\'ve used your 3 free prompts today.\nSign up to get 10 bonus credits or go Pro for unlimited access.');
      return;
    }
  } else {
    // Authenticated user: skip anonymous credits entirely, backend handles credits
    console.log('[REFINE] Authenticated user, skipping anonymous credits');
  }

  // Remove existing refine panel if it exists
  // UI SAFETY: Always check if element exists before manipulating
  const existingPanel = document.getElementById('easyprompt-refine-panel');
  const existingBackdrop = document.getElementById('easyprompt-refine-backdrop');
  if (existingPanel && existingPanel.isConnected) {
    existingPanel.remove();
  }
  if (existingBackdrop && existingBackdrop.isConnected) {
    existingBackdrop.remove();
  }

  // Create backdrop
  const backdrop = document.createElement('div');
  backdrop.className = 'easyprompt-refine-panel-backdrop';
  backdrop.id = 'easyprompt-refine-backdrop';
  
  // Create refine panel
  const panel = document.createElement('div');
  panel.id = 'easyprompt-refine-panel';
  panel.className = 'easyprompt-refine-panel';
  
  // Show initial loading state with structure ready (using CSS classes like MVP)
  panel.innerHTML = `
    <div class="easyprompt-refine-header">
      <div class="easyprompt-refine-title">🚀 Refine Your Prompt</div>
      <button type="button" class="easyprompt-refine-close" id="easyprompt-refine-close">×</button>
    </div>
    <div class="easyprompt-refine-content">
      <div class="easyprompt-refine-original">
        <strong>Original:</strong> "${raw || '(empty)'}"
      </div>
      <div id="easyprompt-refine-options-container">
        <div class="easyprompt-refine-loading">✨ Generating refinement options...</div>
      </div>
    </div>
  `;

  // Append to body (not container) to avoid scrolling issues
  document.body.appendChild(backdrop);
  document.body.appendChild(panel);
  
  // Scroll panel into view (MVP pattern)
  setTimeout(() => {
    panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, 100);

  // Helper function to remove panel and backdrop (MVP pattern)
  const removePanel = () => {
    if (panel && panel.isConnected) panel.remove();
    if (backdrop && backdrop.isConnected) backdrop.remove();
  };

  // Add close/cancel listeners (only once, using data attributes like MVP)
  const closeButton = document.getElementById('easyprompt-refine-close');
  if (closeButton && !closeButton.hasAttribute('data-listener-attached')) {
    closeButton.setAttribute('data-listener-attached', 'true');
    closeButton.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      removePanel();
      return false;
    });
  }

  // Close on backdrop click (only once, using data attributes like MVP)
  if (backdrop && !backdrop.hasAttribute('data-listener-attached')) {
    backdrop.setAttribute('data-listener-attached', 'true');
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) {
        removePanel();
      }
    });
  }
  
  try {
    console.log('CALLING BACKEND: About to call refinePromptWithAPI');
    // Call backend API - returns array of options
    const options = await refinePromptWithAPI(raw);
    
    console.log('EasyPrompt: Refinement options received:', options);
    console.log('EasyPrompt: Number of options:', options.length);
    
    if (!options || !Array.isArray(options) || options.length === 0) {
      throw new Error('No refinement options received');
    }
    
    // Render options in UI
    const optionsContainer = document.getElementById('easyprompt-refine-options-container');
    if (!optionsContainer || !optionsContainer.isConnected) {
      removePanel();
      return;
    }
    
    // Remove loading message if it exists
    const loadingMsg = optionsContainer.querySelector('.easyprompt-refine-loading');
    if (loadingMsg) {
      loadingMsg.remove();
    }
    
    // Build options HTML (using CSS classes, minimal inline styles)
    let optionsHTML = '';
    options.forEach((option, index) => {
      const optionText = typeof option === 'string' ? option : (option.text || option.content || String(option));
      optionsHTML += `
        <button 
          type="button" 
          class="easyprompt-refine-option" 
          data-option-index="${index}"
        >
          <div style="font-weight: 500; margin-bottom: 4px; color: #1f2937;">Option ${index + 1}</div>
          <div style="color: #6b7280; line-height: 1.5;">${optionText}</div>
        </button>
      `;
    });
    
    optionsContainer.innerHTML = optionsHTML;
    
    // Add click handlers for each option (MVP pattern - prevent duplicate listeners)
    optionsContainer.querySelectorAll('.easyprompt-refine-option').forEach((optionButton, index) => {
      // Check if listener already attached (prevent duplicates)
      if (optionButton.hasAttribute('data-listener-attached')) {
        return;
      }
      optionButton.setAttribute('data-listener-attached', 'true');
      
      optionButton.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        
        const selectedOption = options[index];
        const selectedText = typeof selectedOption === 'string' ? selectedOption : (selectedOption.text || selectedOption.content || String(selectedOption));
        
        console.log('EasyPrompt: User selected option', index + 1);
        
        // Apply selected option to input
        setInputText(input, selectedText);
        
        // Remove panel
        removePanel();
        
        // Save to history (fire-and-forget, don't block UI)
        (async () => {
          try {
            await savePromptHistory({ prompt: selectedText, action: 'refine' });
          } catch (error) {
            // Silently fail - don't block UI
          }
        })();
        
        return false;
      });
    });
    
  } catch (error) {
    console.error('EasyPrompt: Error refining prompt', error);
    console.error('EasyPrompt: Error message:', error.message);
    console.error('EasyPrompt: Error stack:', error.stack);
    
    const errorMessage = error.message || 'Unknown error occurred';
    const isCreditError = errorMessage.includes('No credits remaining') || errorMessage.includes('credits');
    
    // For 402 (credit errors): Show toast ONLY, do NOT touch DOM nodes
    if (isCreditError) {
      showErrorMessage(errorMessage);
      // UI SAFETY: Remove panel safely if it exists
      try {
        const existingPanel = document.getElementById('easyprompt-refine-panel');
        const existingBackdrop = document.getElementById('easyprompt-refine-backdrop');
        if (existingPanel && existingPanel.isConnected) {
          existingPanel.remove();
        }
        if (existingBackdrop && existingBackdrop.isConnected) {
          existingBackdrop.remove();
        }
      } catch (e) {
        console.warn('EasyPrompt: Error removing refine panel', e);
      }
      return; // Exit early, don't manipulate other DOM nodes
    }
    
    // For other errors: Show error in panel
    // UI SAFETY: Always check if element exists before manipulating
    const optionsContainer = document.getElementById('easyprompt-refine-options-container');
    if (optionsContainer && optionsContainer.isConnected) {
      optionsContainer.innerHTML = `
        <div style="padding: 20px; text-align: center; color: #ef4444;">
          <div style="font-size: 16px; font-weight: 500; margin-bottom: 8px;">Error</div>
          <div style="font-size: 14px;">${errorMsg}</div>
          <button 
            type="button" 
            id="easyprompt-refine-error-close"
            style="
              margin-top: 16px;
              padding: 8px 16px;
              background: #ef4444;
              color: white;
              border: none;
              border-radius: 6px;
              cursor: pointer;
              font-size: 14px;
            "
          >
            Close
          </button>
        </div>
      `;
      
      // Add close button listener for error state
      const errorCloseButton = document.getElementById('easyprompt-refine-error-close');
      if (errorCloseButton) {
        errorCloseButton.addEventListener('click', () => {
          removePanel();
        });
      }
    } else {
      // If panel is gone, show error message and remove panel
      showErrorMessage(`Failed to refine prompt: ${errorMsg}. Check console (F12) for details.`);
      removePanel();
    }
  }
}
  

/**
 * Generate relevant follow-up questions based on the prompt
 */
function generateRefineQuestions(raw) {
  const lowerRaw = raw.toLowerCase();
  const questions = [];
  
  // Question 1: Who is this for?
  questions.push({
    id: 'audience',
    question: 'Who is this for?',
    hint: 'Understanding the target audience helps tailor the response',
    options: [
      { label: '👤 Beginner / Individual', value: 'beginner' },
      { label: '💼 Professional / Business', value: 'professional' },
      { label: '👨‍👩‍👧‍👦 Group / Team', value: 'group' },
      { label: '🎓 Student / Academic', value: 'student' },
      { label: '🏢 Organization / Enterprise', value: 'organization' }
    ]
  });
  
  // Question 2: What's the goal?
  if (/training|workout|exercise|fitness|marathon|running/i.test(raw)) {
    questions.push({
      id: 'goal',
      question: 'What is the primary goal?',
      hint: 'Define what you want to achieve',
      options: [
        { label: '🏃 Build Endurance', value: 'endurance' },
        { label: '💪 Build Strength', value: 'strength' },
        { label: '⚖️ Weight Loss', value: 'weight-loss' },
        { label: '🏆 Competition Prep', value: 'competition' },
        { label: '💚 General Health', value: 'health' }
      ]
    });
  } else if (/business|startup|company|marketing|sales/i.test(raw)) {
    questions.push({
      id: 'goal',
      question: 'What is the primary goal?',
      hint: 'Define what you want to achieve',
      options: [
        { label: '📈 Increase Revenue', value: 'revenue' },
        { label: '👥 Grow Audience', value: 'audience' },
        { label: '🎯 Brand Awareness', value: 'awareness' },
        { label: '🔄 Improve Process', value: 'process' },
        { label: '💡 Launch Product', value: 'launch' }
      ]
    });
  } else {
    questions.push({
      id: 'goal',
      question: 'What is the primary goal?',
      hint: 'Define what you want to achieve',
      options: [
        { label: '📚 Learn / Understand', value: 'learn' },
        { label: '🛠️ Build / Create', value: 'build' },
        { label: '🔍 Research / Analyze', value: 'research' },
        { label: '✍️ Write / Document', value: 'write' },
        { label: '🎯 Solve Problem', value: 'solve' }
      ]
    });
  }
  
  // Question 3: Timeline
  questions.push({
    id: 'timeline',
    question: 'What is the timeline?',
    hint: 'Understanding urgency helps prioritize',
    options: [
      { label: '⚡ Immediate / Urgent', value: 'immediate' },
      { label: '📅 This Week', value: 'week' },
      { label: '📆 This Month', value: 'month' },
      { label: '🗓️ 3-6 Months', value: 'quarter' },
      { label: '📊 Long-term / Ongoing', value: 'long-term' }
    ]
  });
  
  // Question 4: Constraints
  questions.push({
    id: 'constraints',
    question: 'Any specific constraints?',
    hint: 'Budget, resources, or limitations',
    options: [
      { label: '💰 Budget Limited', value: 'budget' },
      { label: '⏰ Time Limited', value: 'time' },
      { label: '👥 Resource Limited', value: 'resources' },
      { label: '🌱 Must be Sustainable', value: 'sustainable' },
      { label: '🚫 No Constraints', value: 'none' }
    ]
  });
  
  return questions;
}

/**
 * Build the final refined prompt from answers
 */
function buildRefinedPrompt(original, questions, answers) {
  const parts = [];
  
  // Start with context
  parts.push(`Create a comprehensive ${original} plan`);
  
  // Add audience context
  if (answers.audience) {
    const audienceMap = {
      'beginner': 'for a beginner',
      'professional': 'for a professional',
      'group': 'for a team or group',
      'student': 'for a student',
      'organization': 'for an organization'
    };
    parts.push(audienceMap[answers.audience] || '');
  }
  
  // Add goal context
  if (answers.goal) {
    const goalMap = {
      'endurance': 'focused on building endurance',
      'strength': 'focused on building strength',
      'weight-loss': 'focused on weight loss',
      'competition': 'for competition preparation',
      'health': 'for general health improvement',
      'revenue': 'focused on increasing revenue',
      'audience': 'focused on growing audience',
      'awareness': 'focused on brand awareness',
      'process': 'focused on improving processes',
      'launch': 'for product launch',
      'learn': 'focused on learning and understanding',
      'build': 'focused on building and creating',
      'research': 'focused on research and analysis',
      'write': 'focused on writing and documentation',
      'solve': 'focused on problem-solving'
    };
    if (goalMap[answers.goal]) {
      parts.push(goalMap[answers.goal]);
    }
  }
  
  // Add timeline
  if (answers.timeline) {
    const timelineMap = {
      'immediate': 'with immediate implementation',
      'week': 'for this week',
      'month': 'for this month',
      'quarter': 'for the next 3-6 months',
      'long-term': 'as a long-term strategy'
    };
    if (timelineMap[answers.timeline]) {
      parts.push(timelineMap[answers.timeline]);
    }
  }
  
  // Add constraints
  if (answers.constraints && answers.constraints !== 'none') {
    const constraintMap = {
      'budget': 'with budget constraints in mind',
      'time': 'with time constraints in mind',
      'resources': 'with limited resources',
      'sustainable': 'with sustainability as a priority'
    };
    if (constraintMap[answers.constraints]) {
      parts.push(constraintMap[answers.constraints]);
    }
  }
  
  // Build the prompt
  let prompt = parts.filter(p => p).join(' ') + '.';
  
  // Add structure requirements
  prompt += `\n\nPlease provide:\n- Clear objectives and specific goals\n- Step-by-step implementation approach\n- Key requirements and considerations`;
  
  if (answers.timeline === 'immediate' || answers.timeline === 'week') {
    prompt += '\n- Prioritized action items for immediate execution';
  }
  
  if (answers.constraints === 'budget') {
    prompt += '\n- Budget-friendly alternatives and cost-saving strategies';
  }
  
  prompt += '\n- Expected outcomes and success metrics\n- Resources and tools needed';
  
  return prompt;
}

/**
 * Set text in input and trigger React events
 */
function setInputText(input, text) {
  if (!input || !input.isConnected) {
    console.warn('EasyPrompt: Cannot set input text - input is null or not connected');
    return;
  }
  
  // Focus the input first (safely)
  try {
  input.focus();
  } catch (e) {
    console.warn('EasyPrompt: Could not focus input', e);
  }
  
  // Aggressively clear all content first
  try {
    // Remove all child nodes (safely)
    while (input && input.isConnected && input.firstChild) {
      try {
      input.removeChild(input.firstChild);
      } catch (e) {
        console.warn('EasyPrompt: Error removing child node', e);
        break; // Stop if we can't remove children
      }
    }
    
    // Clear all text properties (safely)
    if (input && input.isConnected) {
      try {
    input.innerHTML = '';
      } catch (e) {
        // Some inputs don't allow innerHTML manipulation
      }
      try {
    input.innerText = '';
      } catch (e) {
        // Some inputs don't allow innerText manipulation
      }
      try {
    input.textContent = '';
      } catch (e) {
        console.warn('EasyPrompt: Could not clear textContent', e);
      }
    
    // Set the text using textContent (most reliable)
      try {
    input.textContent = text;
      } catch (e) {
        console.warn('EasyPrompt: Could not set textContent', e);
        // Try alternative methods
        try {
          if (input.tagName === 'TEXTAREA') {
            input.value = text;
          } else {
            input.innerText = text;
          }
        } catch (e2) {
          console.error('EasyPrompt: All text setting methods failed', e2);
        }
      }
    }
    
    // Verify it was set correctly
    if (input.textContent !== text && input.innerText !== text) {
      // If still not set, try creating a text node
      const textNode = document.createTextNode(text);
      input.appendChild(textNode);
    }
  } catch (e) {
    console.warn('EasyPrompt: Error setting content', e);
    // Last resort: try direct assignment
    try {
      input.textContent = text;
    } catch (e2) {
      console.error('EasyPrompt: Failed to set text', e2);
    }
  }
  
  // Wait a bit before triggering events to ensure text is set
  setTimeout(() => {
    if (!input || !input.isConnected) return;
    
    // Verify the text is correct before triggering events
    const currentText = input.textContent || input.innerText || '';
    
    // Check if text was duplicated (happens when React appends)
    if (currentText === text + text) {
      console.warn('EasyPrompt: Text was duplicated by React, fixing...');
      // Clear and reset
      input.textContent = '';
      input.textContent = text;
    } else if (currentText !== text) {
      console.warn('EasyPrompt: Text mismatch after setting. Expected length:', text.length, 'Got length:', currentText.length);
      // Try to fix it
      input.textContent = '';
      input.textContent = text;
    }
    
    // Trigger minimal events to notify React (but prevent default to avoid duplication)
    try {
      if (!input || !input.isConnected) return;
      // Only trigger input event once, and mark it so React knows it's programmatic
      const inputEvent = new Event('input', { 
        bubbles: true, 
        cancelable: true 
      });
      // Mark as programmatic to help React distinguish
      inputEvent.isTrusted = false;
      input.dispatchEvent(inputEvent);
    } catch (e) {
      // Event might not be supported
    }
    
    // Double-check after event dispatch
    setTimeout(() => {
      if (!input || !input.isConnected) return;
      
      const finalText = input.textContent || input.innerText || '';
      if (finalText === text + text) {
        console.warn('EasyPrompt: Text duplicated after event, fixing again...');
        input.textContent = '';
        input.textContent = text;
      }
      
      // Move cursor to end
      try {
        if (!input || !input.isConnected) return;
        const range = document.createRange();
        const selection = window.getSelection();
        if (input.childNodes.length > 0) {
          range.setStart(input, input.childNodes.length);
          range.setEnd(input, input.childNodes.length);
        } else {
          range.selectNodeContents(input);
          range.collapse(false);
        }
        selection.removeAllRanges();
        selection.addRange(range);
      } catch (e) {
        // Fallback cursor positioning
      }
    }, 10);
  }, 10);
}

/**
 * Hide button temporarily
 */
function hideButton(duration) {
  const button = document.getElementById('easyprompt-button');
  if (button) {
    button.style.display = 'none';
    setTimeout(() => {
      if (button) {
        button.style.display = '';
      }
    }, duration);
  }
}

/**
 * Check if EasyPrompt UI already exists in the DOM
 * Uses multiple checks for robustness
 * @returns {boolean} True if UI exists, false otherwise
 */
function isUIAlreadyInjected() {
  // Check for button by ID
  const button = document.getElementById('easyprompt-button');
  if (button && button.isConnected) {
    return true;
  }
  
  // Check for container by ID
  const container = document.getElementById('easyprompt-container');
  if (container && container.isConnected) {
    return true;
  }
  
  // Check for button by data attribute (additional safety)
  const buttonByAttr = document.querySelector('[data-easyprompt-button="true"]');
  if (buttonByAttr && buttonByAttr.isConnected) {
    return true;
  }
  
  return false;
}

/**
 * Inject the button UI INSIDE the input container
 * Idempotent: safe to call multiple times, will only inject once
 */
async function injectUI(input) {
  // CRITICAL: Check if UI already exists - prevent duplicates
  if (isUIAlreadyInjected()) {
    console.log('EasyPrompt: UI already exists, skipping injection');
    return;
  }
  
  if (!input) {
    console.warn('EasyPrompt: Input is null');
    return;
  }

  if (!input.isConnected) {
    console.warn('EasyPrompt: Input not connected to DOM');
    return;
  }
  
  const container = findInputContainer(input);
  if (!container) {
    console.warn('EasyPrompt: Could not find container');
    return;
  }
  
  // Double-check after getting container (race condition protection)
  if (isUIAlreadyInjected()) {
    console.log('EasyPrompt: UI appeared during injection, aborting');
    return;
  }

  // Create button and dropdown
  const button = createButton(); // Button already has data-easyprompt-button attribute
  const dropdown = await createDropdown();
  
  // Wrap button in a flex container for alignment (MVP uses direct button, but we keep wrapper for consistency)
  const easypromptWrapper = document.createElement('div');
  easypromptWrapper.id = 'easyprompt-container';
  easypromptWrapper.setAttribute('data-easyprompt-container', 'true');
  easypromptWrapper.style.cssText = 'display: flex; align-items: center; margin-right: 6px;';
  easypromptWrapper.appendChild(button);
  
  // Final check before insertion (prevent race conditions)
  if (isUIAlreadyInjected()) {
    console.log('EasyPrompt: UI appeared just before insertion, aborting');
    return;
  }
  
  // Try multiple strategies to insert the button in the right place
  // Strategy 1: Look for the input's sibling elements (buttons, icons)
  let inserted = false;
  
  // Find buttons or action elements near the input
  const siblings = Array.from(container.children);
  const inputIndex = siblings.indexOf(input);
  
  if (inputIndex !== -1 && inputIndex < siblings.length - 1) {
    // Insert after input, before other buttons
    const nextSibling = siblings[inputIndex + 1];
    if (nextSibling) {
      container.insertBefore(easypromptWrapper, nextSibling);
      inserted = true;
    }
  }
  
  // Strategy 2: Look for existing buttons and insert before the last one (send button)
  if (!inserted) {
    const existingButtons = Array.from(container.querySelectorAll('button, [role="button"]'))
      .filter(btn => btn.id !== 'easyprompt-button' && !btn.closest('#easyprompt-button'));
    
    if (existingButtons.length > 0) {
      // Insert before the last button (usually the send button)
      const lastButton = existingButtons[existingButtons.length - 1];
      container.insertBefore(easypromptWrapper, lastButton);
      inserted = true;
    }
  }
  
  // Strategy 3: Append to container if nothing else worked
  if (!inserted) {
    container.appendChild(easypromptWrapper);
  }
  
  // Append dropdown to body for fixed positioning
  // CRITICAL: Always remove old dropdown and append new one to ensure handlers are attached
  const existingDropdown = document.getElementById('easyprompt-dropdown');
  if (existingDropdown) {
    console.log('EasyPrompt: Removing existing dropdown to reattach handlers');
    existingDropdown.remove();
  }
  document.body.appendChild(dropdown);
  console.log('EasyPrompt: Dropdown appended with fresh handlers');
  
  // Verify handlers are attached
  const dropdownItems = dropdown.querySelectorAll('.easyprompt-dropdown-item');
  console.log('EasyPrompt: Verified', dropdownItems.length, 'dropdown items with handlers attached');
  
  buttonInstance = button;
}

/**
 * Remove existing UI
 * Safe to call multiple times
 */
function removeUI() {
  // Remove button by ID
  const button = document.getElementById('easyprompt-button');
  if (button && button.isConnected) {
    button.remove();
  }
  
  // Remove container by ID
  const container = document.getElementById('easyprompt-container');
  if (container && container.isConnected) {
    container.remove();
  }
  
  // Remove by data attribute (catch any missed instances)
  const buttonsByAttr = document.querySelectorAll('[data-easyprompt-button="true"]');
  buttonsByAttr.forEach(btn => {
    if (btn.isConnected) btn.remove();
  });
  
  const containersByAttr = document.querySelectorAll('[data-easyprompt-container="true"]');
  containersByAttr.forEach(cont => {
    if (cont.isConnected) cont.remove();
  });
  
  // Remove dropdown
  const dropdown = document.getElementById('easyprompt-dropdown');
  if (dropdown && dropdown.isConnected) {
    dropdown.remove();
  }
  
  buttonInstance = null;
  closeDropdown();
}

/**
 * Attempt to inject the button UI
 * Idempotent: checks if UI exists before injecting
 */
async function tryInject() {
  // Check if UI already exists before attempting injection
  if (isUIAlreadyInjected()) {
    return true; // UI exists, consider it successful
  }
  
  const input = findChatGPTInput();
  if (input) {
    try {
      await injectUI(input);
      // Verify injection succeeded
      if (isUIAlreadyInjected()) {
        console.log("EasyPrompt: ✅ Button injected successfully!");
        return true;
      }
    } catch (error) {
      console.error("EasyPrompt: ❌ Injection error:", error);
    }
  }
  return false;
}

/**
 * Initialize and watch for DOM changes
 * Consolidated single init function
 */
let initInProgress = false;
async function init() {
  // Prevent concurrent initialization
  if (initInProgress) {
    console.log("EasyPrompt: Init already in progress, skipping");
    return;
  }
  
  // Check if UI already exists
  if (isUIAlreadyInjected()) {
    console.log("EasyPrompt: UI already exists, skipping init");
    return;
  }
  
  initInProgress = true;
  console.log("EasyPrompt: Initializing on", window.location.href);
  
  try {
    // Try immediate injection
    await tryInject();
    
    // Watch for DOM changes (React re-renders)
    if (observer) {
      observer.disconnect();
    }
    
    // Continuous monitoring for button presence
    let lastCheck = 0;
    observer = new MutationObserver(() => {
      // Throttle checks to once per 500ms
      const now = Date.now();
      if (now - lastCheck < 500) return;
      lastCheck = now;
      
      // Only re-inject if UI doesn't exist
      if (!isUIAlreadyInjected()) {
        const input = findChatGPTInput();
        if (input) {
          console.log("EasyPrompt: Button missing, re-injecting...");
          tryInject();
        }
      }
    });
    
    // Observe the document body for changes
    if (document.body) {
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: false
      });
    }
    
    // Retry mechanism if input not found initially
    let retryCount = 0;
    const maxRetries = 50;
    const retryInterval = setInterval(async () => {
      retryCount++;
      
      // Check if UI now exists
      if (isUIAlreadyInjected()) {
        console.log("EasyPrompt: ✅ Button found, stopping retries");
        clearInterval(retryInterval);
        initInProgress = false;
        return;
      }
      
      if (retryCount <= maxRetries) {
        console.log(`EasyPrompt: Retry ${retryCount}/${maxRetries} - attempting injection...`);
        const injected = await tryInject();
        if (injected) {
          clearInterval(retryInterval);
          initInProgress = false;
        }
      } else {
        console.error("EasyPrompt: ❌ Max retries reached - button still not visible");
        clearInterval(retryInterval);
        initInProgress = false;
      }
    }, 500);
  } catch (error) {
    console.error("EasyPrompt: Init error", error);
    initInProgress = false;
  }
}

// Re-initialize on navigation (SPA)
let lastUrl = location.href;
const navigationObserver = new MutationObserver(() => {
  const url = location.href;
  if (url !== lastUrl) {
    lastUrl = url;
    console.log("EasyPrompt: Navigation detected, cleaning up and re-initializing");
    setTimeout(() => {
      removeUI();
      initInProgress = false; // Reset flag for new page
      init();
    }, 500);
  }
});
navigationObserver.observe(document, { subtree: true, childList: true });

// Expose functions to window for debugging (only in development)
// Do this immediately so it's available even if script errors occur later
(function() {
  if (typeof window !== 'undefined') {
    window.EasyPromptDebug = {
      findChatGPTInput: function() {
        return findChatGPTInput();
      },
      injectUI: async function(input) {
        if (!input) {
          input = findChatGPTInput();
        }
        if (input) {
          return await injectUI(input);
        } else {
          console.error('EasyPrompt: No input found');
          return null;
        }
      },
      init: function() {
        return init();
      },
      findInputContainer: function(input) {
        if (!input) {
          input = findChatGPTInput();
        }
        return findInputContainer(input);
      },
      createButton: function() {
        return createButton();
      },
      tryInject: async function() {
        return await tryInject();
      },
      // Helper to test everything
      test: async function() {
        console.log('EasyPrompt: Running test...');
        const input = findChatGPTInput();
        if (!input) {
          console.error('EasyPrompt: ❌ No input found');
          return false;
        }
        console.log('EasyPrompt: ✅ Input found:', input);
        const container = findInputContainer(input);
        console.log('EasyPrompt: Container:', container);
        const result = await injectUI(input);
        const button = document.getElementById('easyprompt-button');
        if (button) {
          console.log('EasyPrompt: ✅ Button exists in DOM');
          const rect = button.getBoundingClientRect();
          console.log('EasyPrompt: Button rect:', rect);
          return true;
        } else {
          console.error('EasyPrompt: ❌ Button not found');
          return false;
        }
      }
    };
    console.log("EasyPrompt: Debug functions exposed to window.EasyPromptDebug");
    console.log("EasyPrompt: Try window.EasyPromptDebug.test() to run a full test");
  }
})();

// Initialize when DOM is ready - use multiple strategies
function startInit() {
  console.log("EasyPrompt: Starting initialization, readyState:", document.readyState);
  
  // Check if UI already exists before starting
  if (isUIAlreadyInjected()) {
    console.log("EasyPrompt: UI already exists, skipping startInit");
    return;
  }
  
  // Strategy 1: If DOM is ready, init immediately
  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    console.log("EasyPrompt: DOM ready, initializing immediately");
    init();
  } else {
    // Strategy 2: Wait for DOMContentLoaded
    document.addEventListener('DOMContentLoaded', () => {
      console.log("EasyPrompt: DOMContentLoaded event fired");
      if (!isUIAlreadyInjected()) {
        init();
      }
    });
    
    // Strategy 3: Also try after a timeout (fallback)
    setTimeout(() => {
      if (!isUIAlreadyInjected()) {
        console.log("EasyPrompt: Timeout fallback (1s) - attempting init");
        init();
      }
    }, 1000);
    
    // Strategy 4: Try again after 3 seconds
    setTimeout(() => {
      if (!isUIAlreadyInjected()) {
        console.log("EasyPrompt: Timeout fallback (3s) - attempting init");
        init();
      }
    }, 3000);
  }
}

// Start initialization
startInit();

// REMOVED: Supabase initialization from content.js
// Auth is handled on the website, extension only uses existing tokens

// Also try on window load as final fallback
window.addEventListener('load', () => {
  if (!isUIAlreadyInjected()) {
    console.log("EasyPrompt: Window load event - attempting init");
    init();
  }
});

// Final aggressive retry - check every 2 seconds for first 10 seconds
let aggressiveRetryCount = 0;
const aggressiveRetryInterval = setInterval(() => {
  aggressiveRetryCount++;
  if (aggressiveRetryCount > 5) {
    clearInterval(aggressiveRetryInterval);
    return;
  }
  
  // Only retry if UI doesn't exist
  if (!isUIAlreadyInjected()) {
    console.log(`EasyPrompt: Aggressive retry ${aggressiveRetryCount}/5 - attempting init`);
    const input = findChatGPTInput();
    if (input) {
      injectUI(input).catch(err => console.error('EasyPrompt: Aggressive retry failed', err));
    }
  } else {
    console.log("EasyPrompt: UI found during aggressive retry, stopping");
    clearInterval(aggressiveRetryInterval);
  }
}, 2000);
