/**
 * Configuration constants for EasyPrompt extension
 */
console.log("EASYPROMPT_CONFIG_LOADED");

// API Base URL - set directly on window to avoid declaration conflicts
// Don't declare a variable, just set it on window
const API_URL = 'https://easyprompt-backend-production.up.railway.app';

// Supabase Configuration
const SUPABASE_URL = 'https://crqaugwmmoafvbjhrrsw.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNycWF1Z3dtbW9hZnZiamhycnN3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjYyOTYwNjQsImV4cCI6MjA4MTg3MjA2NH0.-drXBQ22Nyhwh5Qs1LNaplHlztSPXDe0XtEEutv-rlE';

// Export for module systems
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { 
    API_BASE_URL: API_URL,
    SUPABASE_URL: SUPABASE_URL,
    SUPABASE_ANON_KEY: SUPABASE_ANON_KEY
  };
}

// Also make available on window for direct access in content scripts
if (typeof window !== 'undefined') {
  window.API_BASE_URL = API_URL;
  window.SUPABASE_URL = SUPABASE_URL;
  window.SUPABASE_ANON_KEY = SUPABASE_ANON_KEY;
  console.log("EASYPROMPT_CONFIG_SET", window.API_BASE_URL);
}

