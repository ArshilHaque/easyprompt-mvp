/**
 * EasyPrompt Background Service Worker
 * Enables debugging via chrome://extensions → Inspect views
 */

console.log("EasyPrompt background worker loaded");

// Keep service worker alive
chrome.runtime.onInstalled.addListener(() => {
  console.log("EasyPrompt extension installed/updated");
});

// PART 3: Listen for extension-connect-success page
// This handles the redirect from the website when user clicks "Connect Chrome Extension"
// Extension monitors tabs for the success page and extracts token from URL
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' && tab.url && tab.url.includes('extension-connect-success')) {
    // Extract token from URL
    try {
      const url = new URL(tab.url);
      const token = url.searchParams.get('token');
      
      if (token) {
        console.log("Background: Received token from extension-connect-success page");
        
        // Save token to chrome.storage.local
        chrome.storage.local.set({ extension_pro_token: token }, () => {
          if (chrome.runtime.lastError) {
            console.error("Background: Error saving token:", chrome.runtime.lastError);
          } else {
            console.log("Background: Extension token saved successfully");
          }
        });
      }
    } catch (error) {
      console.error("Background: Error parsing extension-connect-success URL:", error);
    }
  }
});

// Listen for messages from extension-connect page and dashboard
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  console.log("Background: Received message:", message);
  
  // Handle CHECK_AUTH_STATUS message from content scripts
  if (message.action === 'CHECK_AUTH_STATUS') {
    console.log("[AUTH] Background: Checking authentication status");
    
    // Read authToken and proToken from chrome.storage.local
    chrome.storage.local.get(['authToken', 'proToken'], (result) => {
      if (chrome.runtime.lastError) {
        console.error("[AUTH] Background: Error reading auth tokens:", chrome.runtime.lastError);
        sendResponse({ authenticated: false, isPro: false });
        return;
      }
      
      const authToken = result.authToken || null;
      const proToken = result.proToken || null;
      
      // Determine authentication status
      const authenticated = !!(authToken || proToken);
      const isPro = !!proToken;
      
      console.log(`[AUTH] Background auth check → authenticated: ${authenticated}, isPro: ${isPro}`);
      
      sendResponse({ authenticated, isPro });
    });
    
    return true; // Keep channel open for async response
  }
  
  // Handle GET_AUTH_TOKEN message from content scripts
  if (message.action === 'GET_AUTH_TOKEN') {
    console.log("[AUTH] Background: Getting auth token");
    
    // Read authToken and proToken from chrome.storage.local
    // Prefer proToken if available, otherwise use authToken
    chrome.storage.local.get(['authToken', 'proToken'], (result) => {
      if (chrome.runtime.lastError) {
        console.error("[AUTH] Background: Error reading auth tokens:", chrome.runtime.lastError);
        sendResponse({ token: null });
        return;
      }
      
      // Prefer proToken if available, otherwise use authToken
      const token = result.proToken || result.authToken || null;
      
      console.log(`[AUTH] Background: Token retrieved - present: ${!!token}`);
      
      sendResponse({ token });
    });
    
    return true; // Keep channel open for async response
  }
  
  // Handle EASYPROMPT_SET_TOKEN message from dashboard (MANDATORY for authentication)
  if (message.action === 'EASYPROMPT_SET_TOKEN' && message.token) {
    console.log("[EXTENSION] EASYPROMPT_SET_TOKEN received from dashboard");
    console.log("[EXTENSION] Auth token saved from website");
    
    // Save auth token to chrome.storage.local
    chrome.storage.local.set({ authToken: message.token }, () => {
      if (chrome.runtime.lastError) {
        console.error("[EXTENSION] Error saving auth token:", chrome.runtime.lastError);
        sendResponse({ success: false, error: chrome.runtime.lastError.message });
      } else {
        console.log("[EXTENSION] Auth token saved successfully from website");
        sendResponse({ success: true });
      }
    });
    
    return true; // Keep channel open for async response
  }
  
  // Handle EASYPROMPT_CONNECT message from dashboard
  if (message.type === 'EASYPROMPT_CONNECT') {
    console.log("Background: EASYPROMPT_CONNECT message received");
    console.log("Background: proToken provided:", !!message.proToken);
    
    // Always store connected: true
    // If message.proToken exists, also store it
    const storageData = {
      connected: true,
      proToken: message.proToken || null
    };
    
    // Also store as extension_pro_token for backward compatibility with Follow-up API
    if (message.proToken) {
      storageData.extension_pro_token = message.proToken;
    }
    
    // Save connection flag and proToken in chrome.storage.local
    chrome.storage.local.set(storageData, () => {
      if (chrome.runtime.lastError) {
        console.error("Background: Error saving connection data:", chrome.runtime.lastError);
        sendResponse({ success: false, error: chrome.runtime.lastError.message });
      } else {
        console.log("Background: Connection flag saved successfully - extension is connected");
        if (message.proToken) {
          console.log("Background: Pro token saved successfully");
        } else {
          console.log("Background: No Pro token provided (user is Free)");
        }
        sendResponse({ success: true });
        
        // Sync Pro status to ChatGPT content scripts
        // Query all tabs with ChatGPT URLs
        chrome.tabs.query({ url: ["*://chatgpt.com/*", "*://www.chatgpt.com/*", "*://chat.openai.com/*"] }, (tabs) => {
          if (chrome.runtime.lastError) {
            console.error("Background: Error querying ChatGPT tabs:", chrome.runtime.lastError);
            return;
          }
          
          if (!tabs || tabs.length === 0) {
            console.log("Background: No ChatGPT tabs found to sync Pro status");
            return;
          }
          
          console.log(`Background: Syncing Pro status to ${tabs.length} ChatGPT tab(s)`);
          
          // Send EASYPROMPT_PRO_UPDATED message to each ChatGPT tab
          tabs.forEach((tab) => {
            const syncMessage = {
              type: "EASYPROMPT_PRO_UPDATED",
              proToken: message.proToken || null
            };
            
            chrome.tabs.sendMessage(tab.id, syncMessage, (response) => {
              if (chrome.runtime.lastError) {
                // Silently catch errors (tab might not have content script loaded yet)
                console.log(`Background: Could not send Pro update to tab ${tab.id} (content script may not be ready):`, chrome.runtime.lastError.message);
              } else {
                console.log(`Background: Pro status synced to ChatGPT tab ${tab.id}`);
              }
            });
          });
        });
      }
    });
    
    return true; // Keep channel open for async response
  }
  
  if (message.type === 'SAVE_EXTENSION_TOKEN') {
    const token = message.token;
    
    if (!token) {
      console.error("Background: No token provided");
      sendResponse({ success: false, error: 'No token provided' });
      return true;
    }
    
    // Save token to chrome.storage.local
    chrome.storage.local.set({ extension_pro_token: token }, () => {
      if (chrome.runtime.lastError) {
        console.error("Background: Error saving token:", chrome.runtime.lastError);
        sendResponse({ success: false, error: chrome.runtime.lastError.message });
      } else {
        console.log("Background: Token saved successfully");
        sendResponse({ success: true });
      }
    });
    
    return true; // Keep channel open for async response
  }
  
  return false;
});

// Also listen for messages from web pages (extension-connect.html and dashboard)
// This allows the dashboard to detect the extension and establish connection
chrome.runtime.onMessageExternal.addListener((message, sender, sendResponse) => {
  console.log("Background: Received external message:", message, "from:", sender.url);
  console.log("Background: Message type:", message?.type);
  
  // Only accept messages from our backend domain
  if (!sender.url || !sender.url.includes('easyprompt-backend-production.up.railway.app')) {
    console.warn("Background: Rejected message from unauthorized domain:", sender.url);
    sendResponse({ success: false, error: 'Unauthorized domain' });
    return false;
  }
  
  console.log("Background: Message accepted from authorized domain");
  
  // Handle EASYPROMPT_SET_TOKEN message from dashboard (MANDATORY for authentication)
  if (message.action === 'EASYPROMPT_SET_TOKEN' && message.token) {
    console.log("[EXTENSION] EASYPROMPT_SET_TOKEN received from dashboard (external)");
    console.log("[EXTENSION] Auth token saved from website");
    
    // Save auth token to chrome.storage.local
    chrome.storage.local.set({ authToken: message.token }, () => {
      if (chrome.runtime.lastError) {
        console.error("[EXTENSION] Error saving auth token:", chrome.runtime.lastError);
        sendResponse({ success: false, error: chrome.runtime.lastError.message });
      } else {
        console.log("[EXTENSION] Auth token saved successfully from website");
        sendResponse({ success: true });
      }
    });
    
    return true; // Keep channel open for async response
  }
  
  // Handle EASYPROMPT_CONNECT message from dashboard
  if (message.type === 'EASYPROMPT_CONNECT') {
    console.log("Background: EASYPROMPT_CONNECT message received from dashboard");
    console.log("Background: Processing connection request...");
    console.log("Background: proToken provided:", !!message.proToken);
    
    // Always store connected: true
    // If message.proToken exists, also store it
    const storageData = {
      connected: true,
      proToken: message.proToken || null
    };
    
    // Also store as extension_pro_token for backward compatibility with Follow-up API
    if (message.proToken) {
      storageData.extension_pro_token = message.proToken;
    }
    
    // Save connection flag and proToken in chrome.storage.local
    chrome.storage.local.set(storageData, () => {
      if (chrome.runtime.lastError) {
        console.error("Background: Error saving connection data:", chrome.runtime.lastError);
        console.error("Background: Failed to save connection data - error details:", chrome.runtime.lastError.message);
        sendResponse({ success: false, error: chrome.runtime.lastError.message });
      } else {
        console.log("Background: Connection flag saved successfully - extension is connected");
        if (message.proToken) {
          console.log("Background: Pro token saved successfully");
        } else {
          console.log("Background: No Pro token provided (user is Free)");
        }
        console.log("Background: Sending success response to dashboard");
        sendResponse({ success: true });
        
        // Sync Pro status to ChatGPT content scripts
        // Query all tabs with ChatGPT URLs
        chrome.tabs.query({ url: ["*://chatgpt.com/*", "*://www.chatgpt.com/*", "*://chat.openai.com/*"] }, (tabs) => {
          if (chrome.runtime.lastError) {
            console.error("Background: Error querying ChatGPT tabs:", chrome.runtime.lastError);
            return;
          }
          
          if (!tabs || tabs.length === 0) {
            console.log("Background: No ChatGPT tabs found to sync Pro status");
            return;
          }
          
          console.log(`Background: Syncing Pro status to ${tabs.length} ChatGPT tab(s)`);
          
          // Send EASYPROMPT_PRO_UPDATED message to each ChatGPT tab
          tabs.forEach((tab) => {
            const syncMessage = {
              type: "EASYPROMPT_PRO_UPDATED",
              proToken: message.proToken || null
            };
            
            chrome.tabs.sendMessage(tab.id, syncMessage, (response) => {
              if (chrome.runtime.lastError) {
                // Silently catch errors (tab might not have content script loaded yet)
                console.log(`Background: Could not send Pro update to tab ${tab.id} (content script may not be ready):`, chrome.runtime.lastError.message);
              } else {
                console.log(`Background: Pro status synced to ChatGPT tab ${tab.id}`);
              }
            });
          });
        });
      }
    });
    
    return true; // Keep channel open for async response
  }
  
  if (message.type === 'SAVE_EXTENSION_TOKEN') {
    const token = message.token;
    
    if (!token) {
      console.error("Background: No token provided");
      sendResponse({ success: false, error: 'No token provided' });
      return true;
    }
    
    // Save token to chrome.storage.local
    chrome.storage.local.set({ extension_pro_token: token }, () => {
      if (chrome.runtime.lastError) {
        console.error("Background: Error saving token:", chrome.runtime.lastError);
        sendResponse({ success: false, error: chrome.runtime.lastError.message });
      } else {
        console.log("Background: Token saved successfully from external source");
        sendResponse({ success: true });
      }
    });
    
    return true; // Keep channel open for async response
  }
  
  return false;
});

// Also listen for extension-connect page via tabs API (fallback)
// This injects a script to read token from URL and send it
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' && tab.url && tab.url.includes('extension-connect')) {
    // Inject a script to read token from URL and send it
    chrome.scripting.executeScript({
      target: { tabId: tabId },
      func: () => {
        const urlParams = new URLSearchParams(window.location.search);
        const token = urlParams.get('token');
        if (token) {
          // Send message to background script
          chrome.runtime.sendMessage({
            type: 'SAVE_EXTENSION_TOKEN',
            token: token
          }, (response) => {
            if (response && response.success) {
              console.log('Token saved via injected script');
            }
          });
        }
      }
    }).catch(err => {
      console.log("Could not inject script:", err);
    });
  }
});

